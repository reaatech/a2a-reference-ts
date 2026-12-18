import { randomUUID } from 'node:crypto';
import type { Artifact, Task } from '@reaatech/a2a-reference-core';
import { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RedisTaskStore } from './redis.js';

const redisUrl = process.env.TEST_REDIS_URL;

function createRedis(): Redis {
  return new Redis(redisUrl ?? '', { connectTimeout: 5000, maxRetriesPerRequest: 1 });
}

function createTask(id: string, principal: string): Task {
  return {
    id,
    contextId: 'integration-context',
    status: { state: 'submitted', timestamp: '2026-01-01T00:00:00.000Z' },
    principal,
    tenantId: 'integration-tenant',
    metadata: { source: 'redis-integration' },
  };
}

describe.skipIf(!redisUrl)('RedisTaskStore integration', () => {
  let keyPrefix: string;
  let store: RedisTaskStore;

  beforeEach(() => {
    keyPrefix = `a2a:integration:${randomUUID()}`;
    store = new RedisTaskStore({ redis: createRedis(), keyPrefix });
  });

  afterEach(async () => {
    try {
      await store.close();
    } finally {
      const cleanup = createRedis();
      try {
        let cursor = '0';
        do {
          const [nextCursor, keys] = await cleanup.scan(
            cursor,
            'MATCH',
            `${keyPrefix}:*`,
            'COUNT',
            100,
          );
          if (keys.length > 0) await cleanup.del(...keys);
          cursor = nextCursor;
        } while (cursor !== '0');
      } finally {
        await cleanup.quit();
      }
    }
  });

  it("creates, gets, and lists only the requested principal's tasks", async () => {
    const aliceTask = createTask('alice-task', 'alice');
    const bobTask = createTask('bob-task', 'bob');

    await store.create(aliceTask);
    await store.create(bobTask);

    expect(await store.get(aliceTask.id)).toEqual(aliceTask);
    expect(await store.get('missing-task')).toBeUndefined();

    const allTasks = await store.list({ contextId: 'integration-context' });
    expect(allTasks.totalSize).toBe(2);
    expect(allTasks.tasks.map((task) => task.id).sort()).toEqual([aliceTask.id, bobTask.id].sort());

    const aliceTasks = await store.list({ principal: 'alice' });
    expect(aliceTasks.totalSize).toBe(1);
    expect(aliceTasks.nextPageToken).toBe('');
    expect(aliceTasks.tasks).toEqual([aliceTask]);
  });

  it('persists status, history, artifacts, and updates', async () => {
    const task: Task = {
      ...createTask('mutable-task', 'alice'),
      history: [{ messageId: 'message-1', role: 'user', parts: [{ kind: 'text', text: 'one' }] }],
      historyLength: 2,
    };
    const artifact: Artifact = {
      artifactId: 'artifact-1',
      name: 'result',
      description: 'integration result',
      parts: [{ kind: 'text', text: 'output' }],
      metadata: { version: 1 },
    };
    await store.create(task);

    await store.addHistory(task.id, {
      messageId: 'message-2',
      role: 'agent',
      parts: [{ kind: 'text', text: 'two' }],
    });
    await store.addHistory(task.id, {
      messageId: 'message-3',
      role: 'user',
      parts: [{ kind: 'text', text: 'three' }],
    });
    await store.addArtifact(task.id, artifact);
    await store.updateStatus(task.id, {
      state: 'working',
      timestamp: '2026-01-01T00:01:00.000Z',
      message: {
        messageId: 'status-message',
        role: 'agent',
        parts: [{ kind: 'text', text: 'processing' }],
      },
    });
    const updated = await store.update(task.id, (current) => ({
      ...current,
      metadata: { ...current.metadata, revision: 2 },
    }));

    expect(updated?.metadata).toEqual({ source: 'redis-integration', revision: 2 });
    const persisted = await store.get(task.id);
    expect(persisted?.status).toEqual({
      state: 'working',
      timestamp: '2026-01-01T00:01:00.000Z',
      message: {
        messageId: 'status-message',
        role: 'agent',
        parts: [{ kind: 'text', text: 'processing' }],
      },
    });
    expect(persisted?.history?.map((message) => message.messageId)).toEqual([
      'message-2',
      'message-3',
    ]);
    expect(persisted?.artifacts).toEqual([artifact]);
    expect(persisted?.metadata).toEqual({ source: 'redis-integration', revision: 2 });

    const truncated = await store.get(task.id, { historyLength: 1 });
    expect(truncated?.history?.map((message) => message.messageId)).toEqual(['message-3']);
  });

  it('retains tasks and updates across client reconnects', async () => {
    const task = createTask('durable-task', 'alice');
    await store.create(task);
    await store.close();

    store = new RedisTaskStore({ redis: createRedis(), keyPrefix });
    expect(await store.get(task.id)).toEqual(task);

    const updated = await store.update(task.id, {
      status: { state: 'completed', timestamp: '2026-01-01T00:02:00.000Z' },
    });
    expect(updated?.status.state).toBe('completed');
    expect((await store.get(task.id))?.status.state).toBe('completed');
  });
});
