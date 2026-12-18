import type { AuthStrategy } from '@reaatech/a2a-reference-auth';
import { InMemoryTaskStore } from '@reaatech/a2a-reference-persistence';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { AgentExecutor } from './executor.js';
import { type A2AServerOptions, createA2AExpressApp } from './express.js';
import { type A2AHonoOptions, createA2AHonoApp } from './hono.js';

const pushAgentCard = {
  name: 'Secure Push Agent',
  description: 'Security test agent',
  url: 'http://localhost:3000',
  version: '1.0.0',
  protocolVersion: '0.3.0',
  capabilities: {
    streaming: false,
    pushNotifications: true,
    stateTransitionHistory: false,
  },
  defaultInputModes: ['text/plain'],
  defaultOutputModes: ['text/plain'],
  skills: [],
  supportedInterfaces: [
    {
      url: 'http://localhost:3000',
      protocolBinding: 'a2a',
      protocolVersion: '0.3.0',
    },
  ],
};

const executor: AgentExecutor = {
  async execute() {},
};

const principalAuth: AuthStrategy = {
  async authenticate({ headers }) {
    const header = headers['x-test-principal'];
    const principal = Array.isArray(header) ? header[0] : header;
    return principal
      ? { authenticated: true, principal }
      : { authenticated: false, reason: 'missing test principal' };
  },
};

type AdapterOptions = A2AServerOptions & A2AHonoOptions;
type RequestOptions = {
  principal?: string;
  headers?: Record<string, string>;
};
type AdapterResponse = {
  status: number;
  body: {
    result?: {
      ok?: boolean;
      configs?: Array<Record<string, unknown>>;
      [key: string]: unknown;
    };
    error?: { message?: string };
    [key: string]: unknown;
  };
  text: string;
};
type AdapterHarness = {
  rpc(
    method: string,
    params: Record<string, unknown>,
    options?: RequestOptions,
  ): Promise<AdapterResponse>;
  get(path: string, headers?: Record<string, string>): Promise<AdapterResponse>;
  postRaw(body: string, headers?: Record<string, string>): Promise<AdapterResponse>;
};

function parseResponse(status: number, text: string): AdapterResponse {
  let body: AdapterResponse['body'] = {};
  try {
    body = JSON.parse(text) as AdapterResponse['body'];
  } catch {
    // The status and raw text still provide useful assertions for non-JSON errors.
  }
  return { status, body, text };
}

const adapters: Array<{
  name: string;
  create(options: AdapterOptions): AdapterHarness;
}> = [
  {
    name: 'Express',
    create(options) {
      const app = createA2AExpressApp(options);
      return {
        async rpc(method, params, requestOptions) {
          let call = request(app)
            .post('/')
            .set('Host', requestOptions?.headers?.Host ?? 'localhost')
            .set(requestOptions?.headers ?? {});
          if (requestOptions?.principal) {
            call = call.set('x-test-principal', requestOptions.principal);
          }
          const res = await call.send({ jsonrpc: '2.0', id: 1, method, params });
          return { status: res.status, body: res.body, text: res.text };
        },
        async get(path, headers = {}) {
          const res = await request(app)
            .get(path)
            .set('Host', headers.Host ?? 'localhost')
            .set(headers);
          return parseResponse(res.status, res.text);
        },
        async postRaw(body, headers = {}) {
          const res = await request(app)
            .post('/')
            .set('Host', headers.Host ?? 'localhost')
            .set('Content-Type', 'application/json')
            .set(headers)
            .send(body);
          return parseResponse(res.status, res.text);
        },
      };
    },
  },
  {
    name: 'Hono',
    create(options) {
      const app = createA2AHonoApp(options);
      const call = async (path: string, init: RequestInit): Promise<AdapterResponse> => {
        const res = await app.request(path, init);
        return parseResponse(res.status, await res.text());
      };
      return {
        rpc(method, params, requestOptions) {
          return call('/', {
            method: 'POST',
            headers: {
              Host: 'localhost',
              'Content-Type': 'application/json',
              ...requestOptions?.headers,
              ...(requestOptions?.principal
                ? { 'x-test-principal': requestOptions.principal }
                : {}),
            },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          });
        },
        get(path, headers = {}) {
          return call(path, { headers: { Host: 'localhost', ...headers } });
        },
        postRaw(body, headers = {}) {
          return call('/', {
            method: 'POST',
            headers: { Host: 'localhost', 'Content-Type': 'application/json', ...headers },
            body,
          });
        },
      };
    },
  },
];

async function createSecuredHarness(adapter: (typeof adapters)[number]): Promise<AdapterHarness> {
  const taskStore = new InMemoryTaskStore();
  for (const [id, principal] of [
    ['task-a', 'alice'],
    ['task-b', 'bob'],
  ]) {
    await taskStore.create({
      id,
      status: { state: 'submitted', timestamp: new Date().toISOString() },
      history: [],
      metadata: {},
      principal,
    });
  }
  return adapter.create({
    agentCard: pushAgentCard,
    executor,
    taskStore,
    authStrategy: principalAuth,
  });
}

function expectNotFound(response: AdapterResponse): void {
  expect(response.status).toBe(200);
  expect(response.body.error?.message).toContain('not found');
  expect(response.body.result).toBeUndefined();
}

describe.each(adapters)('$name adapter security', (adapter) => {
  it('fails every push notification method closed without an auth strategy', async () => {
    const app = adapter.create({ agentCard: pushAgentCard, executor });
    const calls: Array<[string, Record<string, unknown>]> = [
      [
        'tasks/pushNotification/set',
        { id: 'cfg-a', taskId: 'task-a', url: 'https://example.com/a' },
      ],
      ['tasks/pushNotification/get', { taskId: 'task-a' }],
      ['tasks/pushNotification/list', {}],
      ['tasks/pushNotification/delete', { taskId: 'task-a' }],
    ];

    for (const [method, params] of calls) {
      const response = await app.rpc(method, params);
      expect(response.body.result).toBeUndefined();
      expect(response.body.error?.message).toContain('Authentication required');
    }
  });

  it('rejects authenticated requests that have no principal', async () => {
    const app = adapter.create({
      agentCard: pushAgentCard,
      executor,
      authStrategy: {
        async authenticate() {
          return { authenticated: true };
        },
      },
    });
    const response = await app.rpc('tasks/pushNotification/list', {});
    expect(response.body.result).toBeUndefined();
    expect(response.body.error?.message).toContain('Authentication required');
  });

  it('isolates push notification configs by principal and redacts secrets', async () => {
    const app = await createSecuredHarness(adapter);
    const secretConfig = {
      id: 'cfg-a',
      taskId: 'task-a',
      url: 'https://example.com/alice',
      token: 'alice-secret-token',
      authentication: {
        scheme: 'apiKey',
        headerName: 'x-callback-key',
        credentials: 'alice-secret-credentials',
      },
    };

    const set = await app.rpc('tasks/pushNotification/set', secretConfig, { principal: 'alice' });
    expect(set.body.result).toEqual({ ok: true, id: 'cfg-a' });

    expectNotFound(
      await app.rpc('tasks/pushNotification/get', { taskId: 'task-a' }, { principal: 'bob' }),
    );
    expectNotFound(
      await app.rpc(
        'tasks/pushNotification/set',
        { ...secretConfig, url: 'https://attacker.example/overwrite' },
        { principal: 'bob' },
      ),
    );
    expectNotFound(
      await app.rpc('tasks/pushNotification/delete', { taskId: 'task-a' }, { principal: 'bob' }),
    );

    const bobEmptyList = await app.rpc('tasks/pushNotification/list', {}, { principal: 'bob' });
    expect(bobEmptyList.body.result?.configs).toEqual([]);
    expect(bobEmptyList.text).not.toContain('alice-secret');

    const aliceGet = await app.rpc(
      'tasks/pushNotification/get',
      { taskId: 'task-a' },
      { principal: 'alice' },
    );
    expect(aliceGet.body.result).toEqual({
      id: 'cfg-a',
      taskId: 'task-a',
      url: 'https://example.com/alice',
    });
    expect(aliceGet.text).not.toContain('alice-secret');
    expect(aliceGet.text).not.toContain('credentials');
    expect(aliceGet.text).not.toContain('token');

    await app.rpc(
      'tasks/pushNotification/set',
      {
        id: 'cfg-b',
        taskId: 'task-b',
        url: 'https://example.com/bob',
        token: 'bob-secret-token',
      },
      { principal: 'bob' },
    );
    const bobList = await app.rpc('tasks/pushNotification/list', {}, { principal: 'bob' });
    expect(bobList.body.result?.configs).toEqual([
      { id: 'cfg-b', taskId: 'task-b', url: 'https://example.com/bob' },
    ]);
    expect(bobList.text).not.toContain('alice');
    expect(bobList.text).not.toContain('secret');
    expect(bobList.text).not.toContain('credentials');
    expect(bobList.text).not.toContain('token');

    expectNotFound(
      await app.rpc('tasks/pushNotification/get', { taskId: 'task-b' }, { principal: 'alice' }),
    );
    expectNotFound(
      await app.rpc(
        'tasks/pushNotification/set',
        { ...secretConfig, taskId: 'task-b', url: 'https://attacker.example/overwrite-bob' },
        { principal: 'alice' },
      ),
    );
    const aliceList = await app.rpc('tasks/pushNotification/list', {}, { principal: 'alice' });
    expect(aliceList.body.result?.configs).toEqual([
      { id: 'cfg-a', taskId: 'task-a', url: 'https://example.com/alice' },
    ]);
    expect(aliceList.text).not.toContain('bob');
    expect(aliceList.text).not.toContain('secret');

    const bobFilteredList = await app.rpc(
      'tasks/pushNotification/list',
      { taskId: 'task-a' },
      { principal: 'bob' },
    );
    expect(bobFilteredList.body.result?.configs).toEqual([]);

    expectNotFound(
      await app.rpc('tasks/pushNotification/delete', { taskId: 'task-b' }, { principal: 'alice' }),
    );
    const bobGet = await app.rpc(
      'tasks/pushNotification/get',
      { taskId: 'task-b' },
      { principal: 'bob' },
    );
    expect(bobGet.body.result?.url).toBe('https://example.com/bob');

    for (const method of [
      'tasks/pushNotification/set',
      'tasks/pushNotification/get',
      'tasks/pushNotification/delete',
    ]) {
      const params =
        method === 'tasks/pushNotification/set'
          ? { id: 'unknown', taskId: 'unknown-task', url: 'https://example.com/unknown' }
          : { taskId: 'unknown-task' };
      expectNotFound(await app.rpc(method, params, { principal: 'alice' }));
    }

    for (const method of [
      'tasks/pushNotification/set',
      'tasks/pushNotification/get',
      'tasks/pushNotification/delete',
    ]) {
      const params =
        method === 'tasks/pushNotification/set'
          ? { id: 'missing', url: 'https://example.com/missing' }
          : {};
      const response = await app.rpc(method, params, { principal: 'alice' });
      expect(response.body.error?.message).toMatch(/required|expected/i);
      expect(response.body.result).toBeUndefined();
    }
  });

  it('normalizes allowed local Host values', async () => {
    const app = adapter.create({ agentCard: pushAgentCard, executor });
    for (const host of ['LOCALHOST.:3000', '127.0.0.1:3000', '[::1]:3000']) {
      const response = await app.get('/.well-known/agent.json', { Host: host });
      expect(response.status).toBe(200);
    }
  });

  it('rejects disallowed, lookalike, and malformed Host values', async () => {
    const app = adapter.create({
      agentCard: pushAgentCard,
      executor,
      allowedHosts: ['agent.example.com:8443'],
    });
    const allowed = await app.get('/.well-known/agent.json', {
      Host: 'AGENT.EXAMPLE.COM.:8443',
    });
    expect(allowed.status).toBe(200);

    for (const host of [
      'localhost',
      'agent.example.com',
      'agent.example.com.evil.test',
      'evil.test@agent.example.com:8443',
      'agent.example.com:bad',
      'agent.example.com:8443,evil.test',
      'agent.example.com\\@evil.test',
      '[::1',
    ]) {
      const response = await app.get('/.well-known/agent.json', { Host: host });
      expect(response.status).toBe(403);
    }
  });

  it('denies Origins by default and permits only exact configured HTTP(S) origins', async () => {
    const denied = adapter.create({ agentCard: pushAgentCard, executor });
    expect(
      (await denied.get('/.well-known/agent.json', { Origin: 'https://app.example.com' })).status,
    ).toBe(403);
    expect((await denied.get('/.well-known/agent.json')).status).toBe(200);

    const app = adapter.create({
      agentCard: pushAgentCard,
      executor,
      allowedOrigins: ['https://app.example.com'],
    });
    expect(
      (await app.get('/.well-known/agent.json', { Origin: 'https://app.example.com' })).status,
    ).toBe(200);
    for (const origin of [
      'http://app.example.com',
      'https://app.example.com.evil.test',
      'https://app.example.com/path',
      'https://app.example.com https://evil.test',
      'null',
      'not-a-url',
    ]) {
      expect((await app.get('/.well-known/agent.json', { Origin: origin })).status).toBe(403);
    }
  });

  it('rejects request bodies over 1 MB', async () => {
    const app = adapter.create({ agentCard: pushAgentCard, executor });
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tasks/send',
      params: { padding: 'x'.repeat(1024 * 1024) },
    });
    const response = await app.postRaw(body);
    expect(response.status).toBe(413);
  });
});
