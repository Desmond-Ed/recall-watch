import type { Server } from 'node:http';
import type { Logger } from 'pino';

export interface ShutdownDeps {
  server: Pick<Server, 'close'> & Partial<Pick<Server, 'closeIdleConnections'>>;
  closePool: () => Promise<void>;
  logger: Pick<Logger, 'info' | 'error'>;
  exit: (code: number) => void;
  timeoutMs?: number;
}

export type ShutdownHandler = (signal: NodeJS.Signals) => Promise<void>;

export function createShutdownHandler({
  server,
  closePool,
  logger,
  exit,
  timeoutMs = 10_000,
}: ShutdownDeps): ShutdownHandler {
  let started = false;

  return async (signal) => {
    if (started) {
      return;
    }
    started = true;
    logger.info({ signal }, 'shutdown started');

    const timer = setTimeout(() => {
      logger.error({ signal }, 'shutdown timed out');
      exit(1);
    }, timeoutMs);
    timer.unref?.();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error?: Error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
        server.closeIdleConnections?.();
      });
      await closePool();
      clearTimeout(timer);
      logger.info('shutdown complete');
      exit(0);
    } catch (error) {
      clearTimeout(timer);
      logger.error({ err: error }, 'shutdown failed');
      exit(1);
    }
  };
}
