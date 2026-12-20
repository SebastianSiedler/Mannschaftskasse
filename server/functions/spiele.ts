import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { asc, eq } from 'drizzle-orm';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { saisons, spiele } from '@/lib/db/schema';
import { AppConfig } from '@/server/effect/config';
import { DatabaseService } from '@/server/effect/db';
import { runAppEffect } from '@/server/effect/runtime';
import { syncMatchesWithBfvEffect } from '@/server/routers/spiele/utils/updateMatches';
import { resolveMatchGoals } from './spiele/matchGoals';

const updateMatchesInputSchema = Schema.optionalKey(
  Schema.Struct({
    force: Schema.optionalKey(Schema.Boolean),
  }),
);
const spielDetailInputSchema = Schema.Struct({
  spielId: Schema.String,
});

const decodeUpdateMatches = Schema.decodeUnknownSync(updateMatchesInputSchema);
const decodeSpielDetail = Schema.decodeUnknownSync(spielDetailInputSchema);

export const updateMatchesFn = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    input === undefined ? undefined : decodeUpdateMatches(input),
  )
  .handler(async ({ data: input }) =>
    runAppEffect(syncMatchesWithBfvEffect({ force: input?.force })),
  );

export const listSpieleFn = createServerFn({ method: 'GET' }).handler(
  async () =>
    runAppEffect(
      Effect.gen(function* () {
        const database = yield* DatabaseService;
        const config = yield* AppConfig;

        const latestSaison = yield* database.query('saisons.findLatest', (db) =>
          db.query.saisons.findFirst({
            where: eq(saisons.latest, true),
          }),
        );

        if (!latestSaison) {
          return [];
        }

        const matches = yield* database.query('spiele.listBySaison', (db) =>
          db.query.spiele.findMany({
            where: eq(spiele.saisonId, latestSaison.id),
            with: {
              opponent: true,
              Saison: true,
              spielereinsaetze: {
                columns: {
                  tore: true,
                },
              },
            },
            orderBy: [asc(spiele.kickoffDate)],
          }),
        );

        const bfvData = latestSaison.bfvData;

        return matches.map((match) => {
          const recordedGoals = match.spielereinsaetze.reduce(
            (sum, e) => sum + e.tore,
            0,
          );

          const { bfvOwnGoals } = resolveMatchGoals({
            bfvMatchId: match.bfvMatchId,
            bfvData,
            fallbackResult: match.result,
            fallbackResultType: match.resultType,
            permanentTeamId: config.bfvPermanentTeamId,
          });

          const hasGoalMismatch =
            typeof bfvOwnGoals === 'number' && recordedGoals !== bfvOwnGoals;

          return {
            ...match,
            recordedGoals,
            bfvOwnGoals,
            hasGoalMismatch,
          };
        });
      }),
    ),
);

export const getSpielDetailFn = createServerFn({ method: 'GET' })
  .validator((input: unknown) => decodeSpielDetail(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        const database = yield* DatabaseService;
        const config = yield* AppConfig;

        const spiel = yield* database.query('spiele.detail', (db) =>
          db.query.spiele.findFirst({
            where: eq(spiele.id, input.spielId),
            with: {
              opponent: true,
              saison: true,
            },
          }),
        );

        if (!spiel) {
          return null;
        }

        const goals = resolveMatchGoals({
          bfvMatchId: spiel.bfvMatchId,
          bfvData: spiel.saison?.bfvData,
          fallbackResult: spiel.result,
          fallbackResultType: spiel.resultType,
          permanentTeamId: config.bfvPermanentTeamId,
        });

        return {
          ...spiel,
          ...goals,
        };
      }),
    ),
  );

export const spieleListQueryOptions = () =>
  queryOptions({
    queryKey: ['spiele', 'list'] as const,
    queryFn: () => listSpieleFn(),
  });

export const spielDetailQueryOptions = (spielId: string) =>
  queryOptions({
    queryKey: ['spiele', 'detail', spielId] as const,
    queryFn: () => getSpielDetailFn({ data: { spielId } }),
  });
