import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main, scaffold } from './index.js';

type Manifest = {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

describe('a2a CLI', () => {
  let tempDir: string;
  let stdout: string;
  let stderr: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'a2a-cli-'));
    stdout = '';
    stderr = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      stdout += String(chunk);
      return true;
    });
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderr += String(chunk);
      return true;
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(tempDir, { recursive: true, force: true });
  });

  it('prints help with commands, framework options, and examples', async () => {
    await main(['--help']);

    expect(stdout).toContain('a2a - A2A Agent Scaffolding CLI');
    expect(stdout).toContain('a2a init <name> [options]');
    expect(stdout).toContain('--hono');
    expect(stdout).toContain('a2a init my-agent --jwt --mcp');
    expect(stderr).toBe('');
  });

  it.each([{ args: [] }, { args: ['unknown'] }])(
    'prints concise usage for arguments $args',
    async ({ args }) => {
      await main(args);

      expect(stdout).toBe(
        'Usage: a2a init <name> [options]\nRun a2a --help for more information\n',
      );
    },
  );

  it('scaffolds an Express agent with current dependencies and a loopback listener', async () => {
    const dir = join(tempDir, 'express-agent');

    await scaffold({ name: 'express-agent', framework: 'express', auth: 'none', mcp: false, dir });

    const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as Manifest;
    expect(manifest.dependencies).toEqual({
      '@reaatech/a2a-reference-core': '^0.3.0',
      '@reaatech/a2a-reference-server': '^0.3.0',
    });
    expect(manifest.devDependencies).toEqual({
      typescript: '^6.0.3',
      tsx: '^4.23.16',
      '@types/node': '^26.6.12',
    });

    const server = await readFile(join(dir, 'src', 'index.ts'), 'utf8');
    expect(server).toContain('createA2AExpressApp({');
    expect(server).toContain("const PORT = Number(process.env.PORT ?? '3001');");
    expect(server).toContain('!Number.isInteger(PORT) || PORT < 1 || PORT > 65535');
    expect(server).toContain("const HOST = process.env.HOST ?? '127.0.0.1';");
    expect(server).toContain('app.listen(PORT, HOST, () => {');
    expect(server).not.toContain('allowedHosts');
    expect(server).not.toContain('allowedOrigins');

    expect(stdout).toContain('pnpm install');
    expect(stdout).toContain('pnpm dev');
    expect(stdout).toContain('http://127.0.0.1:3001');
    expect(stdout).not.toMatch(/(^|\s)npm\s/);
  });

  it('scaffolds Hono with API key authentication and the same listener protections', async () => {
    const dir = join(tempDir, 'hono-agent');

    await scaffold({ name: 'hono-agent', framework: 'hono', auth: 'api-key', mcp: false, dir });

    const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as Manifest;
    expect(manifest.dependencies).toEqual({
      '@reaatech/a2a-reference-core': '^0.3.0',
      '@reaatech/a2a-reference-server': '^0.3.0',
      '@reaatech/a2a-reference-auth': '^0.2.1',
      '@hono/node-server': '^1.0.0',
    });

    const agent = await readFile(join(dir, 'src', 'agent.ts'), 'utf8');
    expect(agent).toContain('ApiKeyStrategy');
    const server = await readFile(join(dir, 'src', 'index.ts'), 'utf8');
    expect(server).toContain('createA2AHonoApp({');
    expect(server).toContain('authStrategy: authConfig,');
    expect(server).toContain('!Number.isInteger(PORT) || PORT < 1 || PORT > 65535');
    expect(server).toContain("const HOST = process.env.HOST ?? '127.0.0.1';");
    expect(server).toContain('serve({ fetch: app.fetch, port: PORT, hostname: HOST }');
    expect(server).not.toContain('allowedHosts');
    expect(server).not.toContain('allowedOrigins');
  });

  it('runs init with Hono, JWT, and MCP flags and sanitizes the project name', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(tempDir);

    await main(['new', 'my agent', '--hono', '--jwt', '--mcp']);

    const dir = join(tempDir, 'my_agent');
    const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as Manifest;
    expect(manifest.dependencies).toMatchObject({
      '@reaatech/a2a-reference-auth': '^0.2.1',
      '@reaatech/a2a-reference-mcp-bridge': '^0.2.0',
    });

    const agent = await readFile(join(dir, 'src', 'agent.ts'), 'utf8');
    expect(agent).toContain('JwtStrategy');
    expect(agent).toContain('McpToolAdapter');
    expect(stderr).toContain('Name sanitized from "my agent" to "my_agent"');
    expect(stdout).toContain('Scaffolded A2A agent "my_agent"');
    expect(stdout).toContain('pnpm install');
  });
});
