import { type Client, createClient } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Redacted from 'effect/Redacted';
import * as schema from '@/lib/db/schema';
import { AppConfig } from './config';
import { DatabaseError } from './errors';

export type AppDatabase = LibSQLDatabase<typeof schema>;

export interface DatabaseServiceShape {
  readonly client: Client;
  readonly db: AppDatabase;
  readonly query: <A>(
    operation: string,
    thunk: (db: AppDatabase) => Promise<A>,
  ) => Effect.Effect<A, DatabaseError>;
}

export class DatabaseService extends Context.Service<
  DatabaseService,
  DatabaseServiceShape
>()('app/DatabaseService') {}

export const dbTry = <A>(
  operation: string,
  thunk: () => Promise<A>,
): Effect.Effect<A, DatabaseError> =>
  Effect.tryPromise({
    try: thunk,
    catch: (cause) =>
      new DatabaseError({
        operation,
        message:
          cause instanceof Error
            ? cause.message
            : `Database error: ${operation}`,
        cause,
      }),
  });

export const DatabaseLive = Layer.effect(
  DatabaseService,
  Effect.gen(function* () {
    const config = yield* AppConfig;
    const client = yield* Effect.acquireRelease(
      Effect.sync(() =>
        createClient({
          url: config.tursoDatabaseUrl,
          authToken: Option.match(config.tursoAuthToken, {
            onNone: () => undefined,
            onSome: (token) => Redacted.value(token),
          }),
        }),
      ),
      (c) => Effect.sync(() => c.close()),
    );

    const db = drizzle(client, {
      schema,
      logger: config.isDevelopment,
    });

    return {
      client,
      db,
      query: <A>(operation: string, thunk: (d: AppDatabase) => Promise<A>) =>
        dbTry(operation, () => thunk(db)),
    };
  }),
);
