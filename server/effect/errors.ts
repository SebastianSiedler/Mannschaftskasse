import { BfvApiError } from 'bfv-api/effect';
import * as Data from 'effect/Data';

export { BfvApiError };

export class UnauthorizedError extends Data.TaggedError('UnauthorizedError')<{
  readonly message: string;
}> {
  constructor(message = 'UNAUTHORIZED') {
    super({ message });
  }
}

export class ForbiddenError extends Data.TaggedError('ForbiddenError')<{
  readonly message: string;
}> {
  constructor(message = 'Admin Role required!') {
    super({ message });
  }
}

export class NotFoundError extends Data.TaggedError('NotFoundError')<{
  readonly resource: string;
  readonly message: string;
}> {}

export class ConflictError extends Data.TaggedError('ConflictError')<{
  readonly message: string;
}> {}

export class ValidationError extends Data.TaggedError('ValidationError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export class DatabaseError extends Data.TaggedError('DatabaseError')<{
  readonly operation: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

export type AppError =
  | UnauthorizedError
  | ForbiddenError
  | NotFoundError
  | ConflictError
  | ValidationError
  | DatabaseError
  | BfvApiError;

export function toBoundaryError(error: unknown): Error {
  if (error instanceof UnauthorizedError) {
    return new Error('UNAUTHORIZED');
  }
  if (
    error instanceof ForbiddenError ||
    error instanceof NotFoundError ||
    error instanceof ConflictError ||
    error instanceof ValidationError
  ) {
    return new Error(error.message);
  }
  if (error instanceof DatabaseError || error instanceof BfvApiError) {
    return new Error(error.message, { cause: error.cause });
  }
  if (error instanceof Error) {
    return error;
  }
  return new Error(String(error));
}
