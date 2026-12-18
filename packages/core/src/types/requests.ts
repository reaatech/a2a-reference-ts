import { z } from 'zod';
import { MessageSchema } from './message.js';
import { TaskSchema } from './task.js';

export const SendMessageRequestSchema = z.object({
  message: MessageSchema,
  contextId: z.string().optional(),
  historyLength: z.number().int().optional(),
  taskId: z.string().optional(),
});
export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

export const SendMessageResponseSchema = TaskSchema;
export type SendMessageResponse = z.infer<typeof SendMessageResponseSchema>;

export const GetTaskRequestSchema = z.object({
  id: z.string(),
  historyLength: z.number().int().optional(),
});
export type GetTaskRequest = z.infer<typeof GetTaskRequestSchema>;

export const GetTaskResponseSchema = TaskSchema;
export type GetTaskResponse = z.infer<typeof GetTaskResponseSchema>;

export const ListTasksRequestSchema = z.object({
  contextId: z.string().optional(),
  status: z.string().optional(),
  pageSize: z.number().int().optional(),
  pageToken: z.string().optional(),
  historyLength: z.number().int().optional(),
});
export type ListTasksRequest = z.infer<typeof ListTasksRequestSchema>;

export const ListTasksResponseSchema = z.object({
  tasks: z.array(TaskSchema),
  nextPageToken: z.string(),
  totalSize: z.number().int(),
});
export type ListTasksResponse = z.infer<typeof ListTasksResponseSchema>;

export const CancelTaskRequestSchema = z.object({
  id: z.string(),
});
export type CancelTaskRequest = z.infer<typeof CancelTaskRequestSchema>;

export const CancelTaskResponseSchema = TaskSchema;
export type CancelTaskResponse = z.infer<typeof CancelTaskResponseSchema>;

export const SubscribeToTaskRequestSchema = z.object({
  id: z.string(),
  historyLength: z.number().int().optional(),
});
export type SubscribeToTaskRequest = z.infer<typeof SubscribeToTaskRequestSchema>;

function parseIpv4(address: string): number[] | null {
  if (!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(address)) return null;
  const octets = address.split('.').map(Number);
  return octets.every((octet) => octet <= 255) ? octets : null;
}

function isPublicIpv4(address: string): boolean {
  const octets = parseIpv4(address);
  if (!octets) return false;

  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

function parseIpv6(address: string): number[] | null {
  if (address.includes('%')) return null;

  let normalized = address;
  if (normalized.includes('.')) {
    const lastColon = normalized.lastIndexOf(':');
    if (lastColon < 0) return null;
    const octets = parseIpv4(normalized.slice(lastColon + 1));
    if (!octets) return null;
    const high = (octets[0] << 8) | octets[1];
    const low = (octets[2] << 8) | octets[3];
    normalized = `${normalized.slice(0, lastColon)}:${high.toString(16)}:${low.toString(16)}`;
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;

  const parseGroups = (value: string): number[] | null => {
    if (!value) return [];
    const groups = value.split(':');
    if (groups.some((group) => !/^[\da-f]{1,4}$/i.test(group))) return null;
    return groups.map((group) => Number.parseInt(group, 16));
  };

  const left = parseGroups(halves[0]);
  const right = parseGroups(halves[1] ?? '');
  if (!left || !right) return null;

  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  return missing >= 1 ? [...left, ...Array(missing).fill(0), ...right] : null;
}

function isPublicIpv6(address: string): boolean {
  const groups = parseIpv6(address);
  if (!groups) return false;

  const [first, second] = groups;
  if (first < 0x2000 || first > 0x3fff) return false;
  if (first === 0x2001 && (second <= 0x01ff || second === 0x0db8)) return false;
  if (first === 0x2002) return false;
  if (first === 0x3fff && second <= 0x0fff) return false;
  return true;
}

function isNonPublicIpLiteral(hostname: string): boolean {
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    return !isPublicIpv6(hostname.slice(1, -1));
  }
  return parseIpv4(hostname) !== null && !isPublicIpv4(hostname);
}

const PushNotificationUrlSchema = z
  .string()
  .url()
  .superRefine((value, context) => {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Webhook URL must use HTTP(S)' });
      return;
    }
    if (url.username || url.password) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Webhook URL must not contain credentials',
      });
      return;
    }
    if (isNonPublicIpLiteral(url.hostname)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Webhook URL must not contain a non-public IP address',
      });
    }
  });

export const TaskPushNotificationConfigSchema = z.object({
  id: z.string().optional(),
  taskId: z.string().optional(),
  url: PushNotificationUrlSchema,
  token: z.string().optional(),
  authentication: z.unknown().optional(),
});
export type TaskPushNotificationConfig = z.infer<typeof TaskPushNotificationConfigSchema>;

export const GetExtendedAgentCardRequestSchema = z.object({
  tenant: z.string().optional(),
});
export type GetExtendedAgentCardRequest = z.infer<typeof GetExtendedAgentCardRequestSchema>;
