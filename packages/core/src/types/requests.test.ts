import { describe, expect, it } from 'vitest';
import {
  CancelTaskRequestSchema,
  GetExtendedAgentCardRequestSchema,
  GetTaskRequestSchema,
  ListTasksRequestSchema,
  ListTasksResponseSchema,
  SendMessageRequestSchema,
  SubscribeToTaskRequestSchema,
  TaskPushNotificationConfigSchema,
} from './requests.js';

const validMessage = {
  messageId: 'msg-1',
  role: 'user' as const,
  parts: [{ kind: 'text' as const, text: 'hello' }],
};

describe('SendMessageRequestSchema', () => {
  it('validates a valid send message request', () => {
    const result = SendMessageRequestSchema.safeParse({
      message: validMessage,
    });
    expect(result.success).toBe(true);
  });

  it('validates with optional fields', () => {
    const result = SendMessageRequestSchema.safeParse({
      message: validMessage,
      contextId: 'ctx-1',
      historyLength: 10,
      taskId: 'task-1',
    });
    expect(result.success).toBe(true);
  });

  it('rejects missing message', () => {
    const result = SendMessageRequestSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('rejects invalid message', () => {
    const result = SendMessageRequestSchema.safeParse({
      message: { messageId: 'msg-1' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects non-integer historyLength', () => {
    const result = SendMessageRequestSchema.safeParse({
      message: validMessage,
      historyLength: 1.5,
    });
    expect(result.success).toBe(false);
  });
});

describe('GetTaskRequestSchema', () => {
  it('validates with just id', () => {
    const result = GetTaskRequestSchema.safeParse({ id: 'task-1' });
    expect(result.success).toBe(true);
  });

  it('validates with optional historyLength', () => {
    const result = GetTaskRequestSchema.safeParse({
      id: 'task-1',
      historyLength: 5,
    });
    expect(result.success).toBe(true);
  });

  it('rejects missing id', () => {
    const result = GetTaskRequestSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('ListTasksRequestSchema', () => {
  it('validates an empty request', () => {
    const result = ListTasksRequestSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('validates with all optional fields', () => {
    const result = ListTasksRequestSchema.safeParse({
      contextId: 'ctx-1',
      status: 'completed',
      pageSize: 20,
      pageToken: 'token-abc',
      historyLength: 3,
    });
    expect(result.success).toBe(true);
  });

  it('rejects non-integer pageSize', () => {
    const result = ListTasksRequestSchema.safeParse({ pageSize: 1.5 });
    expect(result.success).toBe(false);
  });
});

describe('ListTasksResponseSchema', () => {
  it('validates a valid response', () => {
    const result = ListTasksResponseSchema.safeParse({
      tasks: [{ id: 'task-1', status: { state: 'completed' } }],
      nextPageToken: '',
      totalSize: 1,
    });
    expect(result.success).toBe(true);
  });
});

describe('CancelTaskRequestSchema', () => {
  it('validates with id', () => {
    const result = CancelTaskRequestSchema.safeParse({ id: 'task-1' });
    expect(result.success).toBe(true);
  });

  it('rejects missing id', () => {
    const result = CancelTaskRequestSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('SubscribeToTaskRequestSchema', () => {
  it('validates with just id', () => {
    const result = SubscribeToTaskRequestSchema.safeParse({ id: 'task-1' });
    expect(result.success).toBe(true);
  });

  it('validates with optional historyLength', () => {
    const result = SubscribeToTaskRequestSchema.safeParse({
      id: 'task-1',
      historyLength: 10,
    });
    expect(result.success).toBe(true);
  });

  it('rejects missing id', () => {
    const result = SubscribeToTaskRequestSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('TaskPushNotificationConfigSchema', () => {
  it('validates with just url', () => {
    const result = TaskPushNotificationConfigSchema.safeParse({
      url: 'https://example.com/callback',
    });
    expect(result.success).toBe(true);
  });

  it('validates with all optional fields', () => {
    const result = TaskPushNotificationConfigSchema.safeParse({
      id: 'notif-1',
      taskId: 'task-1',
      url: 'https://example.com/callback',
      token: 'secret-token',
      authentication: { type: 'bearer' },
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid url', () => {
    const result = TaskPushNotificationConfigSchema.safeParse({
      url: 'not-a-url',
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing url', () => {
    const result = TaskPushNotificationConfigSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it.each(['ftp://example.com/callback', 'file:///tmp/callback', 'javascript:alert(1)'])(
    'rejects non-HTTP webhook URL %s',
    (url) => {
      const result = TaskPushNotificationConfigSchema.safeParse({ url });
      expect(result.success).toBe(false);
    },
  );

  it.each([
    'https://user:password@example.com/callback',
    'https://user@example.com/callback',
    'https://:password@example.com/callback',
  ])('rejects webhook URL credentials in %s', (url) => {
    const result = TaskPushNotificationConfigSchema.safeParse({ url });
    expect(result.success).toBe(false);
  });

  it.each([
    'http://127.0.0.1/callback',
    'http://10.1.2.3/callback',
    'http://172.16.0.1/callback',
    'http://192.168.1.1/callback',
    'http://169.254.169.254/latest/meta-data',
    'http://100.64.0.1/callback',
    'http://192.0.2.1/callback',
    'http://198.51.100.1/callback',
    'http://203.0.113.1/callback',
    'http://224.0.0.1/callback',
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
    'http://[2001:db8::1]/callback',
  ])('rejects non-public literal webhook URL %s', (url) => {
    const result = TaskPushNotificationConfigSchema.safeParse({ url });
    expect(result.success).toBe(false);
  });

  it.each(['https://93.184.216.34/callback', 'https://[2606:4700:4700::1111]/callback'])(
    'accepts public literal webhook URL %s',
    (url) => {
      const result = TaskPushNotificationConfigSchema.safeParse({ url });
      expect(result.success).toBe(true);
    },
  );
});

describe('GetExtendedAgentCardRequestSchema', () => {
  it('validates an empty request', () => {
    const result = GetExtendedAgentCardRequestSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('validates with tenant', () => {
    const result = GetExtendedAgentCardRequestSchema.safeParse({
      tenant: 'acme-corp',
    });
    expect(result.success).toBe(true);
  });
});
