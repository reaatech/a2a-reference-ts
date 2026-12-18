import { isIP } from 'node:net';
import type {
  AgentExecutor,
  ExecutionContext,
  ExecutionEventBus,
} from '@reaatech/a2a-reference-server';
import { createA2AExpressApp } from '@reaatech/a2a-reference-server';

const agentCard = {
  name: 'Hello Agent',
  description: 'A friendly agent that echoes your message back',
  url: 'http://localhost:3000',
  version: '1.0.0',
  protocolVersion: '0.3.0',
  capabilities: {
    streaming: false,
    pushNotifications: false,
    stateTransitionHistory: false,
  },
  defaultInputModes: ['text/plain'],
  defaultOutputModes: ['text/plain'],
  skills: [
    {
      id: 'echo',
      name: 'Echo',
      description: 'Echo a message back to the user',
      tags: ['echo', 'hello'],
      examples: ['Hello!', 'How are you?', 'Echo this back'],
    },
  ],
  supportedInterfaces: [
    {
      url: 'http://localhost:3000',
      protocolBinding: 'a2a',
      protocolVersion: '0.3.0',
    },
  ],
};

const executor: AgentExecutor = {
  async execute(context: ExecutionContext, eventBus: ExecutionEventBus) {
    const text = context.message.parts
      .filter((p) => p.kind === 'text')
      .map((p) => p.text)
      .join(' ');

    eventBus.emitStatusUpdate({
      kind: 'status',
      status: { state: 'working' },
    });

    eventBus.emitArtifactUpdate({
      kind: 'artifact',
      artifact: {
        name: 'response',
        parts: [{ kind: 'text', text: `Hello! You said: "${text}"` }],
      },
    });

    eventBus.emitStatusUpdate({
      kind: 'status',
      status: { state: 'completed' },
    });
  },
};

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const ALLOW_REMOTE_ACCESS = process.env.ALLOW_REMOTE_ACCESS === 'true';

function isLoopbackHost(host: string): boolean {
  const normalized = host.toLowerCase().replace(/\.$/, '');
  if (normalized === 'localhost') return true;
  if (isIP(normalized) === 4) return normalized.startsWith('127.');
  if (isIP(normalized) === 6) {
    return new URL(`http://[${normalized}]`).hostname === '[::1]';
  }
  return false;
}

function parseList(value: string | undefined): string[] | undefined {
  return value
    ?.split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

if (!isLoopbackHost(HOST) && !ALLOW_REMOTE_ACCESS) {
  throw new Error('ALLOW_REMOTE_ACCESS=true is required for non-loopback HOST values');
}

const allowedHosts = parseList(process.env.ALLOWED_HOSTS);
if ((HOST === '0.0.0.0' || HOST === '::') && (!allowedHosts || allowedHosts.length === 0)) {
  throw new Error('ALLOWED_HOSTS must be explicitly configured for wildcard HOST values');
}

const app = createA2AExpressApp({
  agentCard,
  executor,
  allowedHosts,
  allowedOrigins: parseList(process.env.ALLOWED_ORIGINS),
});

app.listen(PORT, HOST, () => {
  const displayHost = HOST.includes(':') ? `[${HOST}]` : HOST;
  console.log(`Hello Agent running at http://${displayHost}:${PORT}`);
  console.log(`Agent Card: http://${displayHost}:${PORT}/.well-known/agent.json`);
});
