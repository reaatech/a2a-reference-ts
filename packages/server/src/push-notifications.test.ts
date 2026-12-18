import type { Task, TaskPushNotificationConfig } from '@reaatech/a2a-reference-core';
import type { Agent } from 'undici';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PushNotificationManager } from './push-notifications.js';

const { lookupMock, fetchMock, agentMock, agentDestroyMock } = vi.hoisted(() => ({
  lookupMock: vi.fn(),
  fetchMock: vi.fn(),
  agentMock: vi.fn(),
  agentDestroyMock: vi.fn(),
}));

vi.mock('node:dns/promises', () => ({ lookup: lookupMock }));
vi.mock('undici', () => ({
  Agent: class {
    constructor(options: unknown) {
      agentMock(options);
    }

    destroy = agentDestroyMock;
  },
  fetch: fetchMock,
}));

type ConnectionLookup = (
  hostname: string,
  options: { all?: boolean },
  callback: (error: NodeJS.ErrnoException | null, address: unknown, family?: number) => void,
) => void;

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    status: { state: 'submitted', timestamp: new Date().toISOString() },
    ...overrides,
  };
}

function makeConfig(
  overrides: Partial<TaskPushNotificationConfig> = {},
): TaskPushNotificationConfig {
  return {
    url: 'https://example.com/webhook',
    taskId: 'task-1',
    ...overrides,
  };
}

function makeStatusEvent(status: Task['status']['state'] = 'completed', final = true) {
  return {
    kind: 'status' as const,
    taskId: 'task-1',
    status: { state: status, timestamp: new Date().toISOString() },
    final,
  } as const;
}

function makeArtifactEvent() {
  return {
    kind: 'artifact' as const,
    taskId: 'task-1',
    artifact: { parts: [{ kind: 'text' as const, text: 'result' }] },
    append: false,
    lastChunk: true,
  };
}

describe('PushNotificationManager', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    lookupMock.mockReset();
    lookupMock.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    agentDestroyMock.mockReset();
    agentDestroyMock.mockResolvedValue(undefined);
    agentMock.mockReset();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, text: vi.fn().mockResolvedValue('') });
    fetchSpy = fetchMock;
  });

  describe('register / unregister', () => {
    it('registers a push notification config', () => {
      const mgr = new PushNotificationManager();
      const config = makeConfig();

      mgr.register(config);

      expect(mgr.getConfig('task-1')).toBe(config);
    });

    it('unregisters a push notification config', () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig());
      mgr.unregister('task-1');

      expect(mgr.getConfig('task-1')).toBeUndefined();
    });

    it('listConfigs returns all configs when no taskId given', () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig({ taskId: 't1', url: 'https://a.com' }));
      mgr.register(makeConfig({ taskId: 't2', url: 'https://b.com' }));

      const list = mgr.listConfigs();
      expect(list).toHaveLength(2);
    });

    it('listConfigs returns config for a specific taskId', () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig({ taskId: 't1', url: 'https://a.com' }));
      mgr.register(makeConfig({ taskId: 't2', url: 'https://b.com' }));

      const list = mgr.listConfigs('t1');
      expect(list).toHaveLength(1);
      expect(list[0].url).toBe('https://a.com');
    });

    it('listConfigs returns empty array for unknown taskId', () => {
      const mgr = new PushNotificationManager();
      const list = mgr.listConfigs('unknown');
      expect(list).toEqual([]);
    });

    it('unregisterAll clears everything when no taskId given', () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig({ taskId: 't1' }));
      mgr.register(makeConfig({ taskId: 't2' }));
      mgr.unregisterAll();

      expect(mgr.listConfigs()).toHaveLength(0);
    });

    it('unregisterAll removes only the specified taskId', () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig({ taskId: 't1' }));
      mgr.register(makeConfig({ taskId: 't2' }));
      mgr.unregisterAll('t1');

      expect(mgr.listConfigs()).toHaveLength(1);
      expect(mgr.listConfigs()[0].taskId).toBe('t2');
    });
  });

  describe('notifyStatusUpdate', () => {
    it('sends a POST to the webhook URL', async () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(true);
      expect(fetchSpy).toHaveBeenCalledOnce();
      const [url, opts] = fetchSpy.mock.calls[0];
      expect(url).toBe('https://example.com/webhook');
      expect(opts.method).toBe('POST');
    });

    it('returns false when no config is registered for the task', async () => {
      const mgr = new PushNotificationManager();
      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());
      expect(result).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('sends status payload as JSON body', async () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig());

      const event = makeStatusEvent('working', false);
      await mgr.notifyStatusUpdate(makeTask({ id: 'task-1' }), event);

      const [, opts] = fetchSpy.mock.calls[0];
      const body = JSON.parse(opts.body as string);
      expect(body).toEqual({
        kind: 'status',
        taskId: 'task-1',
        status: event.status,
        final: false,
      });
      expect(opts.headers['Content-Type']).toBe('application/json');
    });

    it('deduplicates identical status notifications', async () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig());

      const task = makeTask({ id: 'task-1' });
      const event = makeStatusEvent('completed', true);

      await mgr.notifyStatusUpdate(task, event);
      await mgr.notifyStatusUpdate(task, event);

      // Second call is deduplicated — only one fetch call is made
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('notifyArtifactUpdate', () => {
    it('sends a POST to the webhook URL', async () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig());

      const result = await mgr.notifyArtifactUpdate(makeTask(), makeArtifactEvent());

      expect(result).toBe(true);
      expect(fetchSpy).toHaveBeenCalledOnce();
      const [url] = fetchSpy.mock.calls[0];
      expect(url).toBe('https://example.com/webhook');
    });

    it('returns false when no config is registered', async () => {
      const mgr = new PushNotificationManager();
      const result = await mgr.notifyArtifactUpdate(makeTask(), makeArtifactEvent());
      expect(result).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('sends artifact payload as JSON body', async () => {
      const mgr = new PushNotificationManager();
      mgr.register(makeConfig());

      const event = makeArtifactEvent();
      await mgr.notifyArtifactUpdate(makeTask({ id: 'task-1' }), event);

      const [, opts] = fetchSpy.mock.calls[0];
      const body = JSON.parse(opts.body as string);
      expect(body).toEqual({
        kind: 'artifact',
        taskId: 'task-1',
        artifact: event.artifact,
        append: false,
        lastChunk: true,
      });
    });
  });

  describe('retry on failure', () => {
    it('retries on non-ok response', async () => {
      fetchSpy
        .mockResolvedValueOnce({ ok: false, status: 500, text: vi.fn().mockResolvedValue('err') })
        .mockResolvedValueOnce({ ok: true, text: vi.fn().mockResolvedValue('') });

      const mgr = new PushNotificationManager({ maxRetries: 3, retryDelayMs: 5 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('returns false after exhausting retries', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 500,
        text: vi.fn().mockResolvedValue('err'),
      });

      const mgr = new PushNotificationManager({ maxRetries: 2, retryDelayMs: 5 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('retries on fetch error (network failure)', async () => {
      fetchSpy
        .mockRejectedValueOnce(new Error('network error'))
        .mockResolvedValueOnce({ ok: true, text: vi.fn().mockResolvedValue('') });

      const mgr = new PushNotificationManager({ maxRetries: 3, retryDelayMs: 5 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('uses exponential backoff delay', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 500,
        text: vi.fn().mockResolvedValue('err'),
      });

      const mgr = new PushNotificationManager({ maxRetries: 4, retryDelayMs: 10 });
      mgr.register(makeConfig());

      const start = Date.now();
      await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());
      const elapsed = Date.now() - start;

      // Expected delays: 10 + 20 + 40 = 70ms minimum
      expect(elapsed).toBeGreaterThanOrEqual(60);
    });
  });

  describe('dedup entries bounded', () => {
    it('evicts old entries when maxDedupEntries is exceeded', async () => {
      const mgr = new PushNotificationManager({
        maxDedupEntries: 3,
        maxRetries: 1,
        retryDelayMs: 5,
      });
      mgr.register(makeConfig());

      // Send 3 different statuses to fill the dedup map
      for (let i = 0; i < 3; i++) {
        await mgr.notifyStatusUpdate(makeTask({ id: 'task-1' }), {
          kind: 'status',
          status: { state: 'working', timestamp: `2025-01-01T00:00:0${i}Z` },
        });
      }

      // The dedup map should now be at capacity (3)
      // The 4th call triggers eviction of 50% (floor(1.5) = 1 entry)
      await mgr.notifyStatusUpdate(makeTask({ id: 'task-1' }), {
        kind: 'status',
        status: { state: 'working', timestamp: '2025-01-01T00:00:03Z' },
      });

      // Each call should result in a fetch (different dedup keys due to Math.random)
      expect(fetchSpy).toHaveBeenCalledTimes(4);
    });

    it('does not evict below maxDedupEntries threshold', async () => {
      // Use a low max to see eviction behavior
      const mgr = new PushNotificationManager({
        maxDedupEntries: 100,
        maxRetries: 1,
        retryDelayMs: 5,
      });
      mgr.register(makeConfig());

      for (let i = 0; i < 50; i++) {
        await mgr.notifyStatusUpdate(makeTask({ id: 'task-1' }), {
          kind: 'status',
          status: { state: 'working', timestamp: `2025-01-01T00:00:0${i}Z` },
        });
      }

      expect(fetchSpy).toHaveBeenCalledTimes(50);
    });
  });

  describe('missing taskId throws', () => {
    it('throws when config has no taskId', () => {
      const mgr = new PushNotificationManager();
      const config = makeConfig({ taskId: '' });

      expect(() => mgr.register(config)).toThrow('taskId is required');
    });
  });

  describe('auth header generation', () => {
    it('generates Bearer token header when token is present', async () => {
      const mgr = new PushNotificationManager({ maxRetries: 1, retryDelayMs: 5 });
      mgr.register(makeConfig({ token: 'secret-token' }));

      await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      const [, opts] = fetchSpy.mock.calls[0];
      expect(opts.headers.Authorization).toBe('Bearer secret-token');
    });

    it('generates apiKey header when authentication scheme is apiKey', async () => {
      const mgr = new PushNotificationManager({ maxRetries: 1, retryDelayMs: 5 });
      mgr.register(
        makeConfig({
          authentication: { scheme: 'apiKey', credentials: 'my-key' },
        }),
      );

      await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      const [, opts] = fetchSpy.mock.calls[0];
      expect(opts.headers['x-api-key']).toBe('my-key');
    });

    it('uses custom headerName for apiKey auth when provided', async () => {
      const mgr = new PushNotificationManager({ maxRetries: 1, retryDelayMs: 5 });
      mgr.register(
        makeConfig({
          authentication: { scheme: 'apiKey', credentials: 'my-key', headerName: 'X-Custom-Auth' },
        }),
      );

      await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      const [, opts] = fetchSpy.mock.calls[0];
      expect(opts.headers['X-Custom-Auth']).toBe('my-key');
    });

    it('prefers token over authentication object', async () => {
      const mgr = new PushNotificationManager({ maxRetries: 1, retryDelayMs: 5 });
      mgr.register(
        makeConfig({
          token: 'token-wins',
          authentication: { scheme: 'apiKey', credentials: 'key-loses' },
        }),
      );

      await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      const [, opts] = fetchSpy.mock.calls[0];
      expect(opts.headers.Authorization).toBe('Bearer token-wins');
      expect(opts.headers['x-api-key']).toBeUndefined();
    });

    it('sends no auth header when neither token nor authentication is configured', async () => {
      const mgr = new PushNotificationManager({ maxRetries: 1, retryDelayMs: 5 });
      mgr.register(makeConfig({ token: undefined }));

      await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      const [, opts] = fetchSpy.mock.calls[0];
      expect(opts.headers.Authorization).toBeUndefined();
      expect(opts.headers['x-api-key']).toBeUndefined();
    });
  });

  describe('delivery security', () => {
    it.each([
      'http://127.0.0.1/callback',
      'http://10.1.2.3/callback',
      'http://169.254.169.254/latest/meta-data',
      'http://0.0.0.0/callback',
      'http://2130706433/callback',
      'http://0x7f000001/callback',
      'http://0177.0.0.1/callback',
      'http://%31%32%37.0.0.1/callback',
      'http://[::1]/callback',
      'http://[::]/callback',
      'http://[::ffff:127.0.0.1]/callback',
      'http://[fc00::1]/callback',
      'http://[fe80::1]/callback',
      'http://[ff02::1]/callback',
    ])('blocks non-public literal webhook URL %s before DNS and fetch', async (url) => {
      const mgr = new PushNotificationManager({ maxRetries: 1 });
      mgr.register(makeConfig({ url }));

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(lookupMock).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it.each([
      'not a URL',
      'file:///tmp/callback',
      'ftp://example.com/callback',
      'https://user:password@example.com/callback',
    ])('rejects malformed, non-HTTP, or credentialed webhook URL %s', async (url) => {
      const logSpies = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const mgr = new PushNotificationManager({
        maxRetries: 1,
        logger: logSpies,
      });
      mgr.register(makeConfig({ url, token: 'bearer-secret' }));

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
      const logs = JSON.stringify([
        logSpies.info.mock.calls,
        logSpies.warn.mock.calls,
        logSpies.error.mock.calls,
      ]);
      expect(logs).not.toContain('user:password');
      expect(logs).not.toContain('bearer-secret');
    });

    it('resolves the hostname before a safe public delivery', async () => {
      const mgr = new PushNotificationManager({ maxRetries: 1 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(true);
      expect(lookupMock).toHaveBeenCalledWith('example.com', { all: true, verbatim: true });
      expect(lookupMock.mock.invocationCallOrder[0]).toBeLessThan(
        fetchSpy.mock.invocationCallOrder[0],
      );
      expect(fetchSpy.mock.calls[0][1].redirect).toBe('error');
    });

    it('pins the connection when DNS rebinds after validation', async () => {
      lookupMock.mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }]);
      fetchSpy.mockImplementation(async () => {
        lookupMock.mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
        return { ok: true };
      });
      const mgr = new PushNotificationManager({ maxRetries: 1 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(true);
      const agentOptions = agentMock.mock.calls[0][0] as Agent.Options;
      const connect = agentOptions.connect as { lookup: ConnectionLookup };
      const connection = await new Promise<unknown>((resolve, reject) => {
        connect.lookup('example.com', { all: true }, (error, address) => {
          if (error) {
            reject(error);
          } else {
            resolve(address);
          }
        });
      });
      expect(connection).toEqual([{ address: '93.184.216.34', family: 4 }]);
      const unexpectedHostnameError = await new Promise<Error | null>((resolve) => {
        connect.lookup('other.example', {}, (error) => resolve(error));
      });
      expect(unexpectedHostnameError).toBeInstanceOf(Error);
      expect(lookupMock).toHaveBeenCalledTimes(1);
      expect(agentDestroyMock).toHaveBeenCalledOnce();
    });

    it('preserves the original Host authority and TLS SNI with a pinned IP', async () => {
      const url = 'https://example.com:8443/webhook';
      const mgr = new PushNotificationManager({ maxRetries: 1 });
      mgr.register(makeConfig({ url }));

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(true);
      const [requestUrl, requestOptions] = fetchSpy.mock.calls[0];
      expect(requestUrl).toBe(url);
      expect(requestOptions.headers.Host).toBeUndefined();
      expect(requestOptions.dispatcher.destroy).toBe(agentDestroyMock);
      const agentOptions = agentMock.mock.calls[0][0] as Agent.Options;
      const connect = agentOptions.connect as {
        servername?: string;
        lookup: ConnectionLookup;
      };
      expect(connect.servername).toBe('example.com');
      const connection = await new Promise<unknown>((resolve, reject) => {
        connect.lookup('example.com', {}, (error, address, family) => {
          if (error) {
            reject(error);
          } else {
            resolve({ address, family });
          }
        });
      });
      expect(connection).toEqual({ address: '93.184.216.34', family: 4 });
    });

    it('rejects a hostname when any DNS result is non-public', async () => {
      lookupMock.mockResolvedValue([
        { address: '93.184.216.34', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]);
      const mgr = new PushNotificationManager({ maxRetries: 1 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it.each([
      '0.0.0.0',
      '10.0.0.1',
      '169.254.169.254',
      '::',
      '::1',
      '::ffff:127.0.0.1',
      'fc00::1',
      'fe80::1',
      'ff02::1',
      '2001:db8::1',
    ])('rejects non-public DNS answer %s', async (address) => {
      lookupMock.mockResolvedValue([{ address, family: address.includes(':') ? 6 : 4 }]);
      const mgr = new PushNotificationManager({ maxRetries: 1 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('allows a delivery when every DNS answer is public', async () => {
      lookupMock.mockResolvedValue([
        { address: '93.184.216.34', family: 4 },
        { address: '2606:4700:4700::1111', family: 6 },
      ]);
      const mgr = new PushNotificationManager({ maxRetries: 1 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(true);
      expect(fetchSpy).toHaveBeenCalledOnce();
    });

    it('rejects redirects without forwarding credentials', async () => {
      fetchSpy.mockRejectedValue(new TypeError('Redirect blocked'));
      const logSpies = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const mgr = new PushNotificationManager({
        maxRetries: 1,
        logger: logSpies,
      });
      mgr.register(makeConfig({ token: 'redirect-secret' }));

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(fetchSpy).toHaveBeenCalledOnce();
      expect(fetchSpy.mock.calls[0][1].redirect).toBe('error');
      expect(
        JSON.stringify([
          logSpies.info.mock.calls,
          logSpies.warn.mock.calls,
          logSpies.error.mock.calls,
        ]),
      ).not.toContain('redirect-secret');
    });

    it('re-resolves before every retry and blocks a later private answer', async () => {
      lookupMock
        .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }])
        .mockResolvedValueOnce([{ address: '10.0.0.8', family: 4 }]);
      fetchSpy.mockResolvedValue({ ok: false, status: 500, text: vi.fn() });
      const mgr = new PushNotificationManager({ maxRetries: 2, retryDelayMs: 1 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(lookupMock).toHaveBeenCalledTimes(2);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('rejects empty DNS results without fetching', async () => {
      lookupMock.mockResolvedValue([]);
      const mgr = new PushNotificationManager({ maxRetries: 1 });
      mgr.register(makeConfig());

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('allows private-network delivery only with explicit opt-in', async () => {
      lookupMock.mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
      const mgr = new PushNotificationManager({ maxRetries: 1, allowPrivateNetwork: true });
      mgr.register(makeConfig({ url: 'http://127.0.0.1/callback' }));

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(true);
      expect(fetchSpy).toHaveBeenCalledOnce();
    });

    it('does not read or log failure response bodies or sensitive URL data', async () => {
      const text = vi.fn().mockResolvedValue('response-body-secret');
      fetchSpy.mockResolvedValue({ ok: false, status: 500, text });
      const logSpies = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const mgr = new PushNotificationManager({
        maxRetries: 1,
        logger: logSpies,
      });
      mgr.register(
        makeConfig({
          url: 'https://example.com/webhook?access_token=query-secret',
          token: 'bearer-secret',
        }),
      );

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(text).not.toHaveBeenCalled();
      const logs = JSON.stringify([
        logSpies.info.mock.calls,
        logSpies.warn.mock.calls,
        logSpies.error.mock.calls,
      ]);
      expect(logs).not.toContain('response-body-secret');
      expect(logs).not.toContain('query-secret');
      expect(logs).not.toContain('bearer-secret');
      expect(logSpies.warn).toHaveBeenCalledWith(
        { url: 'https://example.com/webhook', status: 500 },
        'push notification delivery failed',
      );
    });

    it('does not log credentials contained in fetch errors', async () => {
      fetchSpy.mockRejectedValue(
        new Error(
          'failed with bearer-secret and https://user:password@example.com/?token=query-secret',
        ),
      );
      const logSpies = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const mgr = new PushNotificationManager({
        maxRetries: 1,
        logger: logSpies,
      });
      mgr.register(
        makeConfig({
          url: 'https://example.com/webhook?access_token=query-secret',
          token: 'bearer-secret',
        }),
      );

      await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      const logs = JSON.stringify([
        logSpies.info.mock.calls,
        logSpies.warn.mock.calls,
        logSpies.error.mock.calls,
      ]);
      expect(logs).not.toContain('bearer-secret');
      expect(logs).not.toContain('user:password');
      expect(logs).not.toContain('query-secret');
    });

    it.each([
      'Host',
      'Content-Length',
      'Connection',
      'Proxy-Connection',
      'Proxy-Authorization',
      'Forwarded',
      'X-Forwarded-Host',
      'Transfer-Encoding',
      'TE',
      'Trailer',
      'Upgrade',
      'Expect',
      'Keep-Alive',
      'Via',
      'Content-Type',
      'User-Agent',
      'X-Forwarded',
      '',
      'Bad Header',
      'X-Api-Key\n',
      'X-Api-Key\r\nHost: internal',
    ])('rejects unsafe custom API-key header name %s', async (headerName) => {
      const logSpies = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const mgr = new PushNotificationManager({
        maxRetries: 1,
        logger: logSpies,
      });
      mgr.register(
        makeConfig({
          authentication: { scheme: 'apiKey', credentials: 'header-secret', headerName },
        }),
      );

      const result = await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      expect(result).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(
        JSON.stringify([
          logSpies.info.mock.calls,
          logSpies.warn.mock.calls,
          logSpies.error.mock.calls,
        ]),
      ).not.toContain('header-secret');
    });
  });

  describe('User-Agent header', () => {
    it('sends a2a User-Agent header', async () => {
      const mgr = new PushNotificationManager({ maxRetries: 1, retryDelayMs: 5 });
      mgr.register(makeConfig());

      await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      const [, opts] = fetchSpy.mock.calls[0];
      expect(opts.headers['User-Agent']).toBe('a2a-reference-push-notification/0.1.0');
    });
  });

  describe('config defaults', () => {
    it('uses default logger when none provided', () => {
      const mgr = new PushNotificationManager();
      expect(mgr).toBeDefined();
    });

    it('uses default maxRetries when not provided', async () => {
      fetchSpy.mockRejectedValue(new Error('fail'));
      const mgr = new PushNotificationManager({ retryDelayMs: 5 });
      mgr.register(makeConfig());

      await mgr.notifyStatusUpdate(makeTask(), makeStatusEvent());

      // Default maxRetries = 3, fetch should be called 3 times (attempt 0, 1, 2)
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });
  });
});
