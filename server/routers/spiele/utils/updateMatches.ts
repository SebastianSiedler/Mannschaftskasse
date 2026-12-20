import { isDeepStrictEqual } from 'node:util';
import { eq } from 'drizzle-orm';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Schedule from 'effect/Schedule';
import { type Spiel, saisons, spiele, teams } from '@/lib/db/schema';
import {
  BfvApi,
  type BfvMatch,
  type BfvMatchesData,
} from '@/server/effect/bfv';
import { AppConfig } from '@/server/effect/config';
import { DatabaseService } from '@/server/effect/db';
import { NotFoundError } from '@/server/effect/errors';
import { runAppEffect } from '@/server/effect/runtime';
import { getOpponentTeam, getParsedDate, parse_result } from '.';

const BFV_SYNC_COOLDOWN_MS = 15 * 60 * 1000;

const fetchMatchesWithRetry = (teamPermanentId: string) =>
  Effect.gen(function* () {
    const bfv = yield* BfvApi;
    return yield* bfv.listMatches(teamPermanentId).pipe(
      Effect.timeout(Duration.seconds(15)),
      Effect.retry({
        schedule: Schedule.exponential(Duration.millis(250)),
        times: 2,
      }),
    );
  });

export const syncMatchesWithBfvEffect = (options?: {
  force?: boolean;
  bypassCooldown?: boolean;
}) =>
  Effect.gen(function* () {
    const database = yield* DatabaseService;
    const config = yield* AppConfig;

    const saison = yield* database.query('saisons.findLatest', (db) =>
      db.query.saisons.findFirst({
        where: eq(saisons.latest, true),
      }),
    );

    if (!saison) {
      yield* updateMatchesEffect();
      return 'first RQ' as const;
    }

    const rawBfvData = (saison.bfvData ?? {}) as Record<string, unknown>;
    const { _lastCheckedAt, ...previousBfvData } = rawBfvData;

    if (
      !options?.force &&
      !options?.bypassCooldown &&
      typeof _lastCheckedAt === 'number' &&
      Date.now() - _lastCheckedAt < BFV_SYNC_COOLDOWN_MS
    ) {
      return 'Nothing to update' as const;
    }

    const { data } = yield* fetchMatchesWithRetry(config.bfvPermanentTeamId);

    if (!isDeepStrictEqual(previousBfvData, data) || options?.force) {
      yield* updateMatchesEffect(data);
      return 'data changed' as const;
    }

    yield* database.query('saisons.touchLastChecked', (db) =>
      db
        .update(saisons)
        .set({
          bfvData: {
            ...data,
            _lastCheckedAt: Date.now(),
          },
        })
        .where(eq(saisons.id, saison.id)),
    );

    return 'Nothing to update' as const;
  }).pipe(Effect.withSpan('bfv.syncMatches'));

export const updateMatchesEffect = (prefetchedData?: BfvMatchesData) =>
  Effect.gen(function* () {
    const database = yield* DatabaseService;
    const config = yield* AppConfig;
    const permanentTeamId = config.bfvPermanentTeamId;

    const data =
      prefetchedData ?? (yield* fetchMatchesWithRetry(permanentTeamId)).data;

    const bfvDataWithTimestamp: Record<string, unknown> = {
      ...data,
      _lastCheckedAt: Date.now(),
    };

    let saison = yield* database.query('saisons.findByCompoundId', (db) =>
      db.query.saisons.findFirst({
        where: eq(saisons.bfvCompoundID, data.team.compoundId),
      }),
    );

    if (!saison) {
      yield* database.query('saisons.clearLatest', (db) =>
        db
          .update(saisons)
          .set({ latest: false })
          .where(eq(saisons.latest, true)),
      );

      const [createdSaison] = yield* database.query('saisons.create', (db) =>
        db
          .insert(saisons)
          .values({
            name: data.team.seasonId,
            bfvCompoundID: data.team.compoundId,
            latest: true,
            bfvData: bfvDataWithTimestamp,
          })
          .returning(),
      );

      saison = createdSaison;
    }

    const matches = yield* Effect.forEach(
      data.matches,
      (match) =>
        upsertMatchEffect({
          bfvMatch: match,
          saisonId: saison.id,
          permanentTeamId,
        }),
      { concurrency: 5 },
    );

    const currentMatch = matches
      .filter((match): match is Spiel => !!match)
      .find((match) => match.bfvMatchId === data.actualMatchId);

    if (!currentMatch) {
      return yield* new NotFoundError({
        resource: 'Spiel',
        message: "Couldn't find a game for bfvActualMatchId",
      });
    }

    const [updatedSaison] = yield* database.query('saisons.setCurrent', (db) =>
      db
        .update(saisons)
        .set({
          currentSpielId: currentMatch.id,
          bfvData: bfvDataWithTimestamp,
        })
        .where(eq(saisons.id, saison.id))
        .returning(),
    );

    return updatedSaison;
  }).pipe(Effect.withSpan('bfv.updateMatches'));

interface UpsertMatchOpts {
  bfvMatch: BfvMatch;
  saisonId: string;
  permanentTeamId: string;
}

const upsertMatchEffect = (opts: UpsertMatchOpts) =>
  Effect.gen(function* () {
    const { bfvMatch, saisonId, permanentTeamId } = opts;

    if (bfvMatch.kickoffDate === null || bfvMatch.kickoffTime === null) {
      return undefined;
    }

    const parsed_result = parse_result(bfvMatch, permanentTeamId);
    const opponent_team = getOpponentTeam(bfvMatch, permanentTeamId);

    if (opponent_team === null) return undefined;

    const database = yield* DatabaseService;

    const match = yield* database.query('spiele.findByBfvMatchId', (db) =>
      db.query.spiele.findFirst({
        where: eq(spiele.bfvMatchId, bfvMatch.matchId),
      }),
    );

    const kickoffDate = getParsedDate(
      bfvMatch.kickoffDate,
      bfvMatch.kickoffTime,
    );

    if (!match) {
      const [opponent] = yield* database.query('teams.upsert', (db) =>
        db
          .insert(teams)
          .values({
            bfvTeamPermanentId: opponent_team.teamPermanentId,
            bfvClubId: opponent_team.clubId,
            name: opponent_team.teamName,
          })
          .onConflictDoUpdate({
            target: teams.bfvTeamPermanentId,
            set: {
              bfvClubId: opponent_team.clubId,
              name: opponent_team.teamName,
            },
          })
          .returning(),
      );

      const [created] = yield* database.query('spiele.create', (db) =>
        db
          .insert(spiele)
          .values({
            saisonId,
            bfvMatchId: bfvMatch.matchId,
            kickoffDate,
            result: parsed_result.result,
            resultType: parsed_result.type,
            opponentTeamId: opponent.id,
          })
          .returning(),
      );

      return created;
    }

    const [updated] = yield* database.query('spiele.update', (db) =>
      db
        .update(spiele)
        .set({
          kickoffDate,
          result: parsed_result.result,
          resultType: parsed_result.type,
        })
        .where(eq(spiele.id, match.id))
        .returning(),
    );

    return updated;
  });

export async function syncMatchesWithBfv(options?: {
  force?: boolean;
  bypassCooldown?: boolean;
}) {
  return runAppEffect(syncMatchesWithBfvEffect(options));
}

export async function updateMatches(prefetchedData?: BfvMatchesData) {
  return runAppEffect(updateMatchesEffect(prefetchedData));
}
