import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import {
  type Task,
  type TaskArtifactUpdateEvent,
  type TaskPushNotificationConfig,
  TaskPushNotificationConfigSchema,
  type TaskStatusUpdateEvent,
} from '@reaatech/a2a-reference-core';
import { defaultLogger, type Logger } from '@reaatech/a2a-reference-observability';
import { Agent, fetch } from 'undici';

const DEFAULT_USER_AGENT = 'a2a-reference-push-notification/0.1.0';
const INVALID_HEADER_NAME_PATTERN = /[^!#$%&'*+\-.^_`|~\w]/;
const BLOCKED_API_KEY_HEADERS = new Set([
  'connection',
  'content-length',
  'content-type',
  'expect',
  'forwarded',
  'host',
  'keep-alive',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'user-agent',
  'via',
]);
const WEBHOOK_URL_SCHEMA = TaskPushNotificationConfigSchema.shape.url;

function parseDeliveryUrl(value: string, allowPrivateNetwork: boolean): URL {
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Push notification URL must use HTTP(S)');
  }
  if (url.username || url.password) {
    throw new Error('Push notification URL must not contain credentials');
  }
  if (!allowPrivateNetwork && !WEBHOOK_URL_SCHEMA.safeParse(value).success) {
    throw new Error('Push notification URL is not public');
  }
  return url;
}

function sanitizeEndpoint(value: string): string {
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return '<invalid-url>';
  }
}

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  const hostname = family === 6 ? `[${address}]` : address;
  return WEBHOOK_URL_SCHEMA.safeParse(`http://${hostname}/`).success;
}

type ValidatedAddress = {
  address: string;
  family: 4 | 6;
};

function createPinnedDispatcher(url: URL, address: ValidatedAddress): Agent {
  const hostname = url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname;
  return new Agent({
    connect: {
      ...(url.protocol === 'https:' && isIP(hostname) === 0 ? { servername: hostname } : {}),
      lookup: (requestedHostname, options, callback) => {
        if (requestedHostname !== hostname) {
          callback(new Error('Unexpected push notification connection hostname'), '', 0);
          return;
        }
        if (options.all) {
          callback(null, [{ address: address.address, family: address.family }]);
        } else {
          callback(null, address.address, address.family);
        }
      },
    },
  });
}

function isValidApiKeyHeaderName(headerName: string): boolean {
  const normalized = headerName.toLowerCase();
  return (
    headerName.length > 0 &&
    !INVALID_HEADER_NAME_PATTERN.test(headerName) &&
    !BLOCKED_API_KEY_HEADERS.has(normalized) &&
    !normalized.startsWith('proxy-') &&
    normalized !== 'x-forwarded' &&
    !normalized.startsWith('x-forwarded-')
  );
}

type PushNotificationLogger = Pick<Logger, 'info' | 'warn' | 'error'>;

export interface PushNotificationManagerOptions {
  logger?: PushNotificationLogger;
  maxRetries?: number;
  retryDelayMs?: number;
  maxDedupEntries?: number;
  userAgent?: string;
  allowPrivateNetwork?: boolean;
}

const DEFAULT_MAX_DEDUP_ENTRIES = 10_000;

export class PushNotificationManager {
  private configs = new Map<string, TaskPushNotificationConfig>();
  private sentNotifications = new Map<string, number>();
  private logger: PushNotificationLogger;
  private maxRetries: number;
  private retryDelayMs: number;
  private maxDedupEntries: number;
  private userAgent: string;
  private allowPrivateNetwork: boolean;

  constructor(options?: PushNotificationManagerOptions) {
    this.logger = options?.logger ?? defaultLogger;
    this.maxRetries = options?.maxRetries ?? 3;
    this.retryDelayMs = options?.retryDelayMs ?? 1000;
    this.maxDedupEntries = options?.maxDedupEntries ?? DEFAULT_MAX_DEDUP_ENTRIES;
    this.userAgent = options?.userAgent ?? DEFAULT_USER_AGENT;
    this.allowPrivateNetwork = options?.allowPrivateNetwork ?? false;
  }

  register(config: TaskPushNotificationConfig): void {
    if (!config.taskId) {
      // Message wording maps to a JSON-RPC -32602 (invalid params) in JsonRpcRouter.
      throw new Error('invalid push notification config: taskId is required');
    }
    this.configs.set(config.taskId, config);
    this.logger.info({ taskId: config.taskId }, 'push notification config registered');
  }

  unregister(taskId: string): void {
    this.configs.delete(taskId);
  }

  getConfig(taskId: string): TaskPushNotificationConfig | undefined {
    return this.configs.get(taskId);
  }

  listConfigs(taskId?: string): TaskPushNotificationConfig[] {
    if (taskId) {
      const config = this.configs.get(taskId);
      return config ? [config] : [];
    }
    return Array.from(this.configs.values());
  }

  unregisterAll(taskId?: string): void {
    if (taskId) {
      this.configs.delete(taskId);
    } else {
      this.configs.clear();
    }
  }

  async notifyStatusUpdate(task: Task, event: TaskStatusUpdateEvent): Promise<boolean> {
    const config = this.configs.get(task.id);
    if (!config) return false;

    const dedupKey = `${task.id}:status:${event.status.state}:${event.status.timestamp ?? Date.now()}`;
    if (this.sentNotifications.has(dedupKey)) return true;
    this.evictDedupIfNeeded();
    this.sentNotifications.set(dedupKey, Date.now());

    return this.deliver(config, {
      kind: 'status',
      taskId: task.id,
      status: event.status,
      final: event.final,
    });
  }

  async notifyArtifactUpdate(task: Task, event: TaskArtifactUpdateEvent): Promise<boolean> {
    const config = this.configs.get(task.id);
    if (!config) return false;

    return this.deliver(config, {
      kind: 'artifact',
      taskId: task.id,
      artifact: event.artifact,
      append: event.append,
      lastChunk: event.lastChunk,
    });
  }

  private evictDedupIfNeeded(): void {
    if (this.sentNotifications.size < this.maxDedupEntries) return;
    const sorted = Array.from(this.sentNotifications.entries()).sort(([, a], [, b]) => a - b);
    const toDelete = sorted.slice(0, Math.floor(this.maxDedupEntries * 0.5));
    for (const [key] of toDelete) {
      this.sentNotifications.delete(key);
    }
  }

  private getAuthHeader(config: TaskPushNotificationConfig): [string, string] | null {
    if (config.token) {
      return ['Authorization', `Bearer ${config.token}`];
    }

    if (
      config.authentication &&
      typeof config.authentication === 'object' &&
      !Array.isArray(config.authentication)
    ) {
      const auth = config.authentication as Record<string, unknown>;
      if (auth.scheme === 'apiKey' && typeof auth.credentials === 'string') {
        const headerName = typeof auth.headerName === 'string' ? auth.headerName : 'x-api-key';
        if (!isValidApiKeyHeaderName(headerName)) {
          throw new Error('Invalid API-key header name');
        }
        return [headerName, auth.credentials];
      }
    }

    return null;
  }

  private async deliver(config: TaskPushNotificationConfig, payload: unknown): Promise<boolean> {
    const endpoint = sanitizeEndpoint(config.url);
    let url: URL;
    let headers: Record<string, string>;

    try {
      url = parseDeliveryUrl(config.url, this.allowPrivateNetwork);
      headers = {
        'Content-Type': 'application/json',
        'User-Agent': this.userAgent,
      };
      const authHeader = this.getAuthHeader(config);
      if (authHeader) {
        headers[authHeader[0]] = authHeader[1];
      }
    } catch {
      this.logger.error({ url: endpoint }, 'push notification delivery blocked');
      return false;
    }

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const hostname = url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname;
        const addresses = await lookup(hostname, { all: true, verbatim: true });
        if (addresses.length === 0) {
          throw new Error('Push notification hostname did not resolve');
        }
        if (
          !this.allowPrivateNetwork &&
          addresses.some(({ address }) => !isPublicAddress(address))
        ) {
          throw new Error('Push notification hostname resolved to a non-public address');
        }

        const selectedAddress = addresses[0];
        const family = isIP(selectedAddress.address);
        if (family !== 4 && family !== 6) {
          throw new Error('Push notification DNS returned an invalid address');
        }
        const dispatcher = createPinnedDispatcher(url, {
          address: selectedAddress.address,
          family,
        });
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10_000);

        try {
          const response = await fetch(config.url, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
            signal: controller.signal,
            redirect: 'error',
            dispatcher,
          });

          if (response.ok) {
            return true;
          }

          this.logger.warn(
            { url: endpoint, status: response.status },
            'push notification delivery failed',
          );
        } finally {
          clearTimeout(timeoutId);
          await dispatcher.destroy().catch(() => undefined);
        }
      } catch {
        this.logger.error({ url: endpoint }, 'push notification delivery error');
      }

      if (attempt < this.maxRetries - 1) {
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * 2 ** attempt));
      }
    }

    return false;
  }
}
