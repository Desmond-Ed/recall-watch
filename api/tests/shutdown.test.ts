import type { Server } from 'node:http';
import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { createShutdownHandler } from '../src/shutdown.js';

function makeLogger(): Pick<Logger, 'info' | 'error'> {
  return {
    info: vi.fn(),
    error: vi.fn(),
  } as unknown as Pick<Logger, 'info' | 'error'>;
}

function makeServer(close: (callback: (error?: Error) => void) => void) {
  return { close } as unknown as Pick<Server, 'close'>;
}

describe('shutdown handler', () => {
  it('closes the server and the pool once, then exits 0', async () => {
    const close = vi.fn((callback: (error?: Error) => void) => callback());
    const closePool = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn();
    const logger = makeLogger();
    const shutdown = createShutdownHandler({
      server: makeServer(close),
      closePool,
      logger,
      exit,
    });

    await shutdown('SIGTERM');

    expect(close).toHaveBeenCalledTimes(1);
    expect(closePool).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
    expect(logger.info).toHaveBeenCalled();
  });

  it('ignores a second signal after shutdown starts', async () => {
    const close = vi.fn((callback: (error?: Error) => void) => callback());
    const closePool = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn();
    const shutdown = createShutdownHandler({
      server: makeServer(close),
      closePool,
      logger: makeLogger(),
      exit,
    });

    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);

    expect(close).toHaveBeenCalledTimes(1);
    expect(closePool).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('exits 1 when closing the pool fails', async () => {
    const close = vi.fn((callback: (error?: Error) => void) => callback());
    const closePool = vi.fn().mockRejectedValue(new Error('pool failed'));
    const exit = vi.fn();
    const logger = makeLogger();
    const shutdown = createShutdownHandler({
      server: makeServer(close),
      closePool,
      logger,
      exit,
    });

    await shutdown('SIGINT');

    expect(exit).toHaveBeenCalledWith(1);
    expect(logger.error).toHaveBeenCalled();
  });
});
