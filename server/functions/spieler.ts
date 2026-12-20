import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { and, count, eq, inArray, ne, notExists, sql } from 'drizzle-orm';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import {
  type Spieler,
  spiele,
  spieler,
  spielereinsaetze,
} from '@/lib/db/schema';
import { getRecentSaisonIds, isPlayerActive } from '@/lib/playerActivity';
import { DatabaseService } from '@/server/effect/db';
import { ConflictError, NotFoundError } from '@/server/effect/errors';
import { runAppEffect } from '@/server/effect/runtime';
import { requireAdminEffect } from '@/server/effect/session';

const upsertSpielerSchema = Schema.Struct({
  names: Schema.Array(
    Schema.String.pipe(Schema.check(Schema.isMinLength(2))),
  ).pipe(Schema.check(Schema.isMinLength(1))),
  spielerId: Schema.optionalKey(Schema.String),
  active: Schema.optionalKey(Schema.Boolean),
  forceActive: Schema.optionalKey(Schema.Boolean),
});

export type SpielerWithCount = Spieler & {
  einsatzCount: number;
  recentEinsatzCount: number;
};

export type UpsertSpielerInput = Schema.Schema.Type<typeof upsertSpielerSchema>;

const deleteSpielerSchema = Schema.Struct({
  spielerId: Schema.String.pipe(Schema.check(Schema.isMinLength(1))),
});

const decodeUpsertSpieler = Schema.decodeUnknownSync(upsertSpielerSchema);
const decodeDeleteSpieler = Schema.decodeUnknownSync(deleteSpielerSchema);

export const listSpielerFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<SpielerWithCount[]> =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAdminEffect;
        const database = yield* DatabaseService;
        const allSaisons = yield* database.query('spieler.saisons', (db) =>
          db.query.saisons.findMany({
            columns: { id: true, name: true, latest: true },
          }),
        );
        const recentSaisonIds = getRecentSaisonIds(allSaisons);
        const hasSaisonWindow = recentSaisonIds.length > 0;

        const players = yield* database.query('spieler.list', (db) =>
          db
            .select({
              id: spieler.id,
              names: spieler.names,
              forceActive: spieler.forceActive,
              einsatzCount: count(spielereinsaetze.spielId),
              recentEinsatzCount: hasSaisonWindow
                ? sql<number>`COUNT(CASE WHEN ${inArray(spiele.saisonId, recentSaisonIds)} THEN 1 END)`
                : sql<number>`0`,
            })
            .from(spieler)
            .leftJoin(
              spielereinsaetze,
              eq(spieler.id, spielereinsaetze.spielerId),
            )
            .leftJoin(spiele, eq(spielereinsaetze.spielId, spiele.id))
            .groupBy(spieler.id),
        );
        return players
          .map((player) => {
            const einsatzCount = Number(player.einsatzCount);
            const recentEinsatzCount = Number(player.recentEinsatzCount);
            const forceActive = Boolean(player.forceActive);
            return {
              id: player.id,
              names: player.names,
              forceActive,
              einsatzCount,
              recentEinsatzCount,
              active: isPlayerActive(
                einsatzCount,
                recentEinsatzCount,
                hasSaisonWindow,
                forceActive,
              ),
            };
          })
          .sort((a, b) =>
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
                active: input.active ?? true,
                forceActive: input.forceActive ?? false,
                names: [...input.names],
              })
              .onConflictDoUpdate({
                target: spieler.id,
                set: {
                  names: [...input.names],
                  ...(input.active !== undefined
                    ? { active: input.active }
                    : {}),
                  ...(input.forceActive !== undefined
                    ? { forceActive: input.forceActive }
                    : {}),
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
              active: input.active ?? true,
              forceActive: input.forceActive ?? false,
              names: [...input.names],
            })
            .returning(),
        );

        return created;
      }),
    ),
  );

export const deleteSpielerFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => decodeDeleteSpieler(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAdminEffect;
        const database = yield* DatabaseService;

        // Atomic conditional delete so concurrent match inserts can't trigger cascade deletion.
        const deleted = yield* database.query('spieler.delete', (db) =>
          db
            .delete(spieler)
            .where(
              and(
                eq(spieler.id, input.spielerId),
                notExists(
                  db
                    .select({ one: sql`1` })
                    .from(spielereinsaetze)
                    .where(eq(spielereinsaetze.spielerId, spieler.id)),
                ),
              ),
            )
            .returning(),
        );

        if (deleted.length > 0) {
          return deleted[0];
        }

        const existing = yield* database.query('spieler.findById', (db) =>
          db.query.spieler.findFirst({
            where: eq(spieler.id, input.spielerId),
            columns: { id: true },
          }),
        );

        if (!existing) {
          return yield* new NotFoundError({
            resource: 'Spieler',
            message: 'Spieler nicht gefunden!',
          });
        }

        return yield* new ConflictError({
          message:
            'Spieler hat bereits Spiele absolviert und kann nicht gelöscht werden!',
        });
      }),
    ),
  );

export const spielerListQueryOptions = () =>
  queryOptions({
    queryKey: ['spieler', 'list'] as const,
    queryFn: () => listSpielerFn(),
  });
