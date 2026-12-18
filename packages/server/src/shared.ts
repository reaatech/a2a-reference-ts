import type { AuthResult } from '@reaatech/a2a-reference-auth';
import type { TaskPushNotificationConfig } from '@reaatech/a2a-reference-core';

import { defaultLogger } from '@reaatech/a2a-reference-observability';
import type { TaskStore } from '@reaatech/a2a-reference-persistence';
import type { ExecutionEventBus } from './executor.js';
import type { PushNotificationManager } from './push-notifications.js';

export const VALID_STATE_TRANSITIONS: Record<string, string[]> = {
  submitted: [
    'working',
    'input-required',
    'completed',
    'failed',
    'canceled',
    'rejected',
    'auth-required',
  ],
  working: ['input-required', 'completed', 'failed', 'canceled', 'auth-required'],
  'input-required': ['working', 'completed', 'failed', 'canceled', 'auth-required'],
  'auth-required': ['working', 'completed', 'failed', 'canceled'],
  completed: [],
  failed: [],
  canceled: [],
  rejected: [],
};

export function canTransition(from: string, to: string): boolean {
  return VALID_STATE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function generateTaskId(): string {
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export type BroadcastFn = (taskId: string, data: unknown) => void;

export function createEventBus(
  taskId: string,
  taskStore: TaskStore,
  broadcast: BroadcastFn,
  pushNotificationManager?: PushNotificationManager,
): ExecutionEventBus {
  return {
    emitStatusUpdate: async (event) => {
      const task = await taskStore.get(taskId);
      if (!task) return;
      const currentState = task.status.state;
      const newState = event.status.state;
      if (currentState !== newState && !canTransition(currentState, newState)) {
        // Task may have been canceled or moved to terminal state externally; ignore silently
        return;
      }
      await taskStore.updateStatus(taskId, event.status);
      broadcast(taskId, { kind: 'status', status: event.status, final: event.final });
      if (pushNotificationManager) {
        // Fire-and-forget: webhook delivery (with retries) must not block execution.
        void pushNotificationManager
          .notifyStatusUpdate(task, event)
          .catch((err) => defaultLogger.error({ err, taskId }, 'push status notification failed'));
      }
    },
    emitArtifactUpdate: async (event) => {
      await taskStore.addArtifact(taskId, event.artifact);
      broadcast(taskId, { kind: 'artifact', artifact: event.artifact });
      if (pushNotificationManager) {
        const task = await taskStore.get(taskId);
        if (task) {
          void pushNotificationManager
            .notifyArtifactUpdate(task, event)
            .catch((err) =>
              defaultLogger.error({ err, taskId }, 'push artifact notification failed'),
            );
        }
      }
    },
  };
}

export function enforcePrincipal<T extends { principal?: string }>(
  item: T | undefined,
  auth: AuthResult | undefined,
): T | undefined {
  if (!item) return undefined;
  if (auth?.principal && item.principal !== auth.principal) {
    return undefined;
  }
  return item;
}

export function filterByPrincipal<T extends { principal?: string }>(
  items: T[],
  auth: AuthResult | undefined,
): T[] {
  if (!auth?.principal) return items;
  return items.filter((item) => item.principal === auth.principal);
}

export function requireAuthenticatedPrincipal(auth: AuthResult | undefined): string {
  if (!auth?.authenticated || !auth.principal) {
    throw new Error('Authentication required');
  }
  return auth.principal;
}

export function publicPushNotificationConfig(
  config: TaskPushNotificationConfig,
): Pick<TaskPushNotificationConfig, 'id' | 'taskId' | 'url'> {
  return {
    ...(config.id === undefined ? {} : { id: config.id }),
    ...(config.taskId === undefined ? {} : { taskId: config.taskId }),
    url: config.url,
  };
}

export const DEFAULT_ALLOWED_HOSTS = ['localhost', '127.0.0.1', '[::1]'] as const;

function normalizeHost(value: string): string | undefined {
  if (!value || value.trim() !== value || /[\s\\/@,#?]/.test(value)) return undefined;
  try {
    const url = new URL(`http://${value}`);
    if (
      !url.hostname ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return undefined;
    }
    const hostname = url.hostname.toLowerCase();
    const normalizedHostname = hostname.endsWith('.') ? hostname.slice(0, -1) : hostname;
    if (!normalizedHostname || normalizedHostname.endsWith('.')) return undefined;
    return `${normalizedHostname}${url.port ? `:${url.port}` : ''}`;
  } catch {
    return undefined;
  }
}

export function isHostAllowed(
  host: string | string[] | undefined,
  allowedHosts: readonly string[] = DEFAULT_ALLOWED_HOSTS,
): boolean {
  if (typeof host !== 'string') return false;
  const normalizedHost = normalizeHost(host);
  if (!normalizedHost) return false;
  return allowedHosts.some((allowedHost) => {
    const normalizedAllowedHost = normalizeHost(allowedHost);
    if (!normalizedAllowedHost) return false;
    if (normalizedAllowedHost === normalizedHost) return true;
    const hasPort = normalizedAllowedHost.startsWith('[')
      ? normalizedAllowedHost.includes(']:')
      : normalizedAllowedHost.includes(':');
    return !hasPort && normalizedHost.startsWith(`${normalizedAllowedHost}:`);
  });
}

function normalizeOrigin(value: string): string | undefined {
  if (!value || value.trim() !== value) return undefined;
  try {
    const url = new URL(value);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return undefined;
    }
    return url.origin;
  } catch {
    return undefined;
  }
}

export function isOriginAllowed(
  origin: string | string[] | undefined,
  allowedOrigins: readonly string[] = [],
): boolean {
  if (origin === undefined) return true;
  if (typeof origin !== 'string') return false;
  const normalizedOrigin = normalizeOrigin(origin);
  if (!normalizedOrigin) return false;
  return allowedOrigins.some(
    (allowedOrigin) => normalizeOrigin(allowedOrigin) === normalizedOrigin,
  );
}
