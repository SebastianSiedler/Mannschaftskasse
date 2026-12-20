import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { ne } from 'drizzle-orm';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { spieler } from '@/lib/db/schema';
import { DatabaseService } from '@/server/effect/db';
import { ConflictError } from '@/server/effect/errors';
import { runAppEffect } from '@/server/effect/runtime';
import { requireAdminEffect } from '@/server/effect/session';

const upsertSpielerSchema = Schema.Struct({
  names: Schema.Array(
    Schema.String.pipe(Schema.check(Schema.isMinLength(2))),
  ).pipe(Schema.check(Schema.isMinLength(1))),
  spielerId: Schema.optionalKey(Schema.String),
  active: Schema.Boolean,
});

export type UpsertSpielerInput = Schema.Schema.Type<typeof upsertSpielerSchema>;

const decodeUpsertSpieler = Schema.decodeUnknownSync(upsertSpielerSchema);

export const listSpielerFn = createServerFn({ method: 'GET' }).handler(
  async () =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAdminEffect;
        const database = yield* DatabaseService;
        const players = yield* database.query('spieler.list', (db) =>
          db.query.spieler.findMany(),
        );
        return players.sort((a, b) =>
          (a.names[0] ?? '').localeCompare(b.names[0] ?? '', 'de'),
        );
      }),
    ),
);

export const upsertSpielerFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => decodeUpsertSpieler(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAdminEffect;

        if (input.names.length !== new Set(input.names).size) {
          return yield* new ConflictError({
            message: 'Namen enthalten Dublikate!',
          });
        }

        const database = yield* DatabaseService;
        const isExistingId = !!input.spielerId && input.spielerId !== '-1';

        const existingPlayers = yield* database.query(
          'spieler.findOtherNames',
          (db) =>
            db.query.spieler.findMany({
              where: isExistingId
                ? ne(spieler.id, input.spielerId!)
                : undefined,
              columns: { names: true },
            }),
        );
        const flatSpieler = existingPlayers.flatMap((s) => s.names);

        for (const name of input.names) {
          if (flatSpieler.includes(name)) {
            return yield* new ConflictError({
              message: `${name} ist bereits vergeben!`,
            });
          }
        }

        if (isExistingId) {
          const [updated] = yield* database.query('spieler.upsert', (db) =>
            db
              .insert(spieler)
              .values({
                id: input.spielerId!,
                active: input.active,
                names: [...input.names],
              })
              .onConflictDoUpdate({
                target: spieler.id,
                set: {
                  active: input.active,
                  names: [...input.names],
                },
              })
              .returning(),
          );
          return updated;
        }

        const [created] = yield* database.query('spieler.create', (db) =>
          db
            .insert(spieler)
            .values({
              active: input.active,
              names: [...input.names],
            })
            .returning(),
        );

        return created;
      }),
    ),
  );

export const spielerListQueryOptions = () =>
  queryOptions({
    queryKey: ['spieler', 'list'] as const,
    queryFn: () => listSpielerFn(),
  });
