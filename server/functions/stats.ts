import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { and, desc, eq, inArray } from 'drizzle-orm';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { saisons, spielereinsaetze } from '@/lib/db/schema';
import { DatabaseService } from '@/server/effect/db';
import { runAppEffect } from '@/server/effect/runtime';
import { requireAdminEffect, requireAuthEffect } from '@/server/effect/session';
import { summarizeSeason } from './seasonStats';

const clearDebtsSchema = Schema.Struct({
  spielerId: Schema.String,
  spielIds: Schema.optionalKey(Schema.Array(Schema.String)),
});

const decodeClearDebts = Schema.decodeUnknownSync(clearDebtsSchema);

export const listStatsFn = createServerFn({ method: 'GET' }).handler(async () =>
  runAppEffect(
    Effect.gen(function* () {
      yield* requireAuthEffect;
      const database = yield* DatabaseService;

      const [allSaisons, allPlayers] = yield* Effect.all(
        [
          database.query('stats.saisons', (db) =>
            db.query.saisons.findMany({
              columns: {
                id: true,
                name: true,
                latest: true,
              },
              orderBy: [desc(saisons.name)],
            }),
          ),
          database.query('stats.players', (db) =>
            db.query.spieler.findMany({
              columns: {
                id: true,
                names: true,
                active: true,
              },
              with: {
                spielereinsaetze: {
                  columns: {
                    tore: true,
                    bezahlt: true,
                    gelbeKarte: true,
                    roteKarte: true,
                    zeitstrafe: true,
                    spielId: true,
                    spielerId: true,
                  },
                  with: {
                    Spiel: {
                      columns: {
                        id: true,
                        saisonId: true,
                      },
                      with: {
                        opponent: {
                          columns: {
                            id: true,
                            name: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            }),
          ),
        ],
        { concurrency: 2 },
      );

      return allSaisons.map((saison) => ({
        saison,
        saison_stats: allPlayers
          .map((player) => ({
            ...player,
            name: player.names[0],
            playerId: player.id,
            ...summarizeSeason(player.spielereinsaetze, saison.id),
          }))
          .filter((player) => player.anz_spiele > 0)
          .sort((a, b) => b.schulden - a.schulden),
      }));
    }),
  ),
);

export const clearDebtsFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => decodeClearDebts(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAdminEffect;
        const database = yield* DatabaseService;
        const whereCondition =
          input.spielIds && input.spielIds.length > 0
            ? and(
                eq(spielereinsaetze.spielerId, input.spielerId),
                inArray(spielereinsaetze.spielId, [...input.spielIds]),
              )
            : eq(spielereinsaetze.spielerId, input.spielerId);

        yield* database.query('stats.clearDebts', (db) =>
          db
            .update(spielereinsaetze)
            .set({ bezahlt: true })
            .where(whereCondition),
        );
      }),
    ),
  );

export type StatsListOutput = Awaited<ReturnType<typeof listStatsFn>>;

export const statsListQueryOptions = () =>
  queryOptions({
    queryKey: ['stats', 'list'] as const,
    queryFn: () => listStatsFn(),
  });
