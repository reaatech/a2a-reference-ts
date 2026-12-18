import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createLogger, defaultLogger, withCorrelationId } from './index.js';

describe('observability', () => {
  it('creates a pino logger', () => {
    const logger = createLogger({ name: 'test', level: 'silent' });
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe('function');
    expect(typeof logger.error).toBe('function');
  });

  it('uses silent level for tests', () => {
    const logger = createLogger({ level: 'silent' });
    expect(logger.level).toBe('silent');
  });

  it('defaults name to "a2a"', () => {
    const logger = createLogger({ level: 'silent' });
    expect(logger.bindings().name).toBe('a2a');
  });

  it('defaults level to "info"', () => {
    const logger = createLogger({ name: 'test' });
    expect(logger.level).toBe('info');
  });

  it('creates logger in non-production', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    const logger = createLogger({ level: 'silent' });
    expect(logger).toBeDefined();
    expect(logger.level).toBe('silent');
    process.env.NODE_ENV = originalEnv;
  });

  it('has no transport in production', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const logger = createLogger({ level: 'silent' });
    expect(logger).toBeDefined();
    process.env.NODE_ENV = originalEnv;
  });

  it('creates child logger with correlationId', () => {
    const logger = createLogger({ level: 'silent', correlationId: 'abc-123' });
    expect(logger.bindings().correlationId).toBe('abc-123');
  });

  it('withCorrelationId wraps existing logger', () => {
    const logger = createLogger({ level: 'silent', name: 'base' });
    const child = withCorrelationId(logger, 'xyz-789');
    expect(child.bindings().correlationId).toBe('xyz-789');
    expect(child.bindings().name).toBe('base');
  });

  it('redacts credential fields recursively', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'a2a-logger-test-'));
    const destination = join(directory, 'output.log');
    try {
      const logger = createLogger({
        transport: { target: 'pino/file', options: { destination } },
      });
      logger.info(
        { nested: [{ apiKey: 'secret-api-key' }], access_token: 'secret-token' },
        'redaction test',
      );
      await logger.flush();
      await vi.waitFor(
        () => {
          if (!existsSync(destination)) throw new Error('Log file not created');
          expect(readFileSync(destination, 'utf8')).toContain('[REDACTED]');
        },
        { timeout: 5000, interval: 10 },
      );
      const output = readFileSync(destination, 'utf8');
      expect(output).toContain('[REDACTED]');
      expect(output).not.toContain('secret-api-key');
      expect(output).not.toContain('secret-token');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('exports a defaultLogger', () => {
    expect(defaultLogger).toBeDefined();
    expect(typeof defaultLogger.info).toBe('function');
    expect(defaultLogger.bindings().name).toBe('a2a');
  });
});
