import * as Cause from 'effect/Cause';
import type * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import type { AuthService } from './auth';
import { AuthServiceLive } from './auth';
import type { BfvApi } from './bfv';
import { BfvApiLive } from './bfv';
import type { AppConfig } from './config';
import { AppConfigLive } from './config';
import type { DatabaseService } from './db';
import { DatabaseLive } from './db';
import { toBoundaryError } from './errors';

const DbLive = DatabaseLive.pipe(Layer.provide(AppConfigLive));

export const AppLive = Layer.mergeAll(
  AppConfigLive,
  BfvApiLive,
  DbLive,
  AuthServiceLive.pipe(Layer.provide(DbLive), Layer.provide(AppConfigLive)),
);

export type AppServices = AppConfig | BfvApi | DatabaseService | AuthService;

const globalForRuntime = globalThis as unknown as {
  __mannschaftskasseRuntime?: ManagedRuntime.ManagedRuntime<
    AppServices,
    unknown
  >;
};

export const getAppRuntime = () => {
  if (!globalForRuntime.__mannschaftskasseRuntime) {
    globalForRuntime.__mannschaftskasseRuntime = ManagedRuntime.make(AppLive);
  }
  return globalForRuntime.__mannschaftskasseRuntime;
};

export async function runAppEffect<A, E>(
  effect: Effect.Effect<A, E, AppServices>,
): Promise<A> {
  const runtime = getAppRuntime();
  const exit = await runtime.runPromiseExit(effect);
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  const failure = Cause.squash(exit.cause);
  throw toBoundaryError(failure);
}
