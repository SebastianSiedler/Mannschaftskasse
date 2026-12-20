import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { asc, eq, ne } from 'drizzle-orm';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { users } from '@/lib/db/schema';
import { DatabaseService } from '@/server/effect/db';
import { NotFoundError } from '@/server/effect/errors';
import { runAppEffect } from '@/server/effect/runtime';
import { requireAdminEffect, requireAuthEffect } from '@/server/effect/session';

const getUserProfileSchema = Schema.Struct({
  id: Schema.String,
});

const changeUserRoleSchema = Schema.Struct({
  userId: Schema.String,
  admin: Schema.Boolean,
});

const decodeGetUserProfile = Schema.decodeUnknownSync(getUserProfileSchema);
const decodeChangeUserRole = Schema.decodeUnknownSync(changeUserRoleSchema);

export const getUserProfileEffect = (id: string) =>
  Effect.gen(function* () {
    yield* requireAuthEffect;
    const database = yield* DatabaseService;
    const user = yield* database.query('users.findProfile', (db) =>
      db.query.users.findFirst({
        where: eq(users.id, id),
        columns: {
          id: true,
          name: true,
          image: true,
        },
      }),
    );

    if (!user) {
      return yield* new NotFoundError({
        resource: 'User',
        message: `No profile with id '${id}'`,
      });
    }

    return user;
  });

export const listUsersEffect = Effect.gen(function* () {
  const session = yield* requireAdminEffect;
  const database = yield* DatabaseService;
  return yield* database.query('users.list', (db) =>
    db.query.users.findMany({
      where: session?.user.id ? ne(users.id, session.user.id) : undefined,
      orderBy: [asc(users.name)],
    }),
  );
});

export const changeUserRoleEffect = (input: {
  userId: string;
  admin: boolean;
}) =>
  Effect.gen(function* () {
    yield* requireAdminEffect;
    const database = yield* DatabaseService;
    const [updated] = yield* database.query('users.changeRole', (db) =>
      db
        .update(users)
        .set({
          role: input.admin ? 'ADMIN' : 'USER',
        })
        .where(eq(users.id, input.userId))
        .returning(),
    );
    return updated;
  });

export const getUserProfileFn = createServerFn({ method: 'GET' })
  .validator((input: unknown) => decodeGetUserProfile(input))
  .handler(async ({ data: input }) =>
    runAppEffect(getUserProfileEffect(input.id)),
  );

export const listUsersFn = createServerFn({ method: 'GET' }).handler(async () =>
  runAppEffect(listUsersEffect),
);

export const changeUserRoleFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => decodeChangeUserRole(input))
  .handler(async ({ data: input }) =>
    runAppEffect(changeUserRoleEffect(input)),
  );

export const userProfileQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ['user', 'profile', id] as const,
    queryFn: () => getUserProfileFn({ data: { id } }),
  });

export const usersListQueryOptions = () =>
  queryOptions({
    queryKey: ['user', 'list'] as const,
    queryFn: () => listUsersFn(),
  });
