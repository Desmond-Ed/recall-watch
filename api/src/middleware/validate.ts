import type { RequestHandler, Response } from 'express';
import type { ZodError, ZodType } from 'zod';
import { AppError } from '../errors.js';

function formatIssues(error: ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.map(String).join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
}

function validationError(scope: 'query' | 'params', error: ZodError): AppError {
  return new AppError(
    400,
    'VALIDATION_ERROR',
    `Invalid ${scope} parameters: ${formatIssues(error)}`,
  );
}

export function validateQuery<T extends ZodType>(schema: T): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(validationError('query', result.error));
      return;
    }
    res.locals.validatedQuery = result.data;
    next();
  };
}

export function validateParams<T extends ZodType>(schema: T): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(validationError('params', result.error));
      return;
    }
    res.locals.validatedParams = result.data;
    next();
  };
}

export function getValidatedQuery<T>(res: Response): T {
  return res.locals.validatedQuery as T;
}

export function getValidatedParams<T>(res: Response): T {
  return res.locals.validatedParams as T;
}
