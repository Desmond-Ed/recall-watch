import type { RequestHandler, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.js';

export const clientIdSchema = z
  .string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);

export const requireClientId: RequestHandler = (req, res, next) => {
  const result = clientIdSchema.safeParse(req.header('x-client-id'));
  if (!result.success) {
    next(
      new AppError(
        400,
        'CLIENT_ID_REQUIRED',
        'Send an X-Client-Id header with 8 to 128 letters, digits, dots, colons, underscores or hyphens.',
      ),
    );
    return;
  }
  res.locals.clientId = result.data;
  next();
};

export function getClientId(res: Response): string {
  return res.locals.clientId as string;
}
