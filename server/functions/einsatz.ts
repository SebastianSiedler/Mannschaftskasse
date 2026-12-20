import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { spiele, spieler, spielereinsaetze } from '@/lib/db/schema';
import { getRecentSaisonIds, isPlayerActive } from '@/lib/playerActivity';
import {
  nonNegIntSchema,
  redCardIntSchema,
  type UpdateEinsatzInput,
  updateEinsatzSchema,
  yellowCardIntSchema,
} from '@/lib/schemas/einsatz';
import { DatabaseService } from '@/server/effect/db';
import { NotFoundError } from '@/server/effect/errors';
import { runAppEffect } from '@/server/effect/runtime';
import { requireAdminEffect, requireAuthEffect } from '@/server/effect/session';
import { matchPlayerList } from './playerImport';

export { type UpdateEinsatzInput, updateEinsatzSchema };

const spielIdSchema = Schema.Struct({ spielId: Schema.String });
const einsatzKeySchema = Schema.Struct({
  spielId: Schema.String,
  spielerId: Schema.String,
});
const addByPlayerListSchema = Schema.Struct({
  names: Schema.Array(Schema.String).pipe(Schema.check(Schema.isMinLength(1))),
  spielId: Schema.String,
});
const addEinsatzSchema = Schema.Struct({
  spielId: Schema.String,
  spielerId: Schema.String,
  tore: Schema.optionalKey(nonNegIntSchema),
  gelbeKarte: Schema.optionalKey(yellowCardIntSchema),
  roteKarte: Schema.optionalKey(redCardIntSchema),
  bezahlt: Schema.optionalKey(Schema.Boolean),
});

const decodeSpielId = Schema.decodeUnknownSync(spielIdSchema);
const decodeEinsatzKey = Schema.decodeUnknownSync(einsatzKeySchema);
const decodeAddByPlayerList = Schema.decodeUnknownSync(addByPlayerListSchema);
const decodeAddEinsatz = Schema.decodeUnknownSync(addEinsatzSchema);
const decodeUpdateEinsatz = Schema.decodeUnknownSync(updateEinsatzSchema);

export const listEinsatzFn = createServerFn({ method: 'GET' })
  .validator((input: unknown) => decodeSpielId(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAuthEffect;
        const database = yield* DatabaseService;
        const einsaetze = yield* database.query('einsatz.list', (db) =>
          db.query.spielereinsaetze.findMany({
            where: eq(spielereinsaetze.spielId, input.spielId),
            with: {
              spieler: true,
            },
            orderBy: [asc(spielereinsaetze.bezahlt)],
          }),
        );

        return einsaetze.sort((a, b) => {
          if (a.bezahlt !== b.bezahlt) {
            return Number(a.bezahlt) - Number(b.bezahlt);
          }
          return (a.spieler.names[0] ?? '').localeCompare(
            b.spieler.names[0] ?? '',
            'de',
          );
        });
      }),
    ),
  );

export const getEinsatzDetailFn = createServerFn({ method: 'GET' })
  .validator((input: unknown) => decodeEinsatzKey(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAuthEffect;
        const database = yield* DatabaseService;
        const einsatz = yield* database.query('einsatz.detail', (db) =>
          db.query.spielereinsaetze.findFirst({
            where: and(
              eq(spielereinsaetze.spielId, input.spielId),
              eq(spielereinsaetze.spielerId, input.spielerId),
            ),
            with: {
              spieler: true,
            },
          }),
        );

        if (!einsatz) {
          return yield* new NotFoundError({
            resource: 'Spielereinsatz',
            message: 'Spielereinsatz nicht gefunden',
          });
        }

        return einsatz;
      }),
    ),
  );

export const listAvailablePlayersFn = createServerFn({ method: 'GET' })
  .validator((input: unknown) => decodeSpielId(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAuthEffect;
        const database = yield* DatabaseService;
        const allSaisons = yield* database.query('einsatz.saisons', (db) =>
          db.query.saisons.findMany({
            columns: { id: true, name: true, latest: true },
          }),
        );
        const recentSaisonIds = getRecentSaisonIds(allSaisons);
        const hasSaisonWindow = recentSaisonIds.length > 0;

        const players = yield* database.query(
          'einsatz.availablePlayers',
          (db) =>
            db
              .select({
                id: spieler.id,
                names: spieler.names,
                forceActive: spieler.forceActive,
                einsatzCount: count(spielereinsaetze.spielId),
                recentEinsatzCount: hasSaisonWindow
                  ? sql<number>`COUNT(CASE WHEN ${inArray(spiele.saisonId, recentSaisonIds)} THEN 1 END)`
                  : sql<number>`0`,
                inCurrentMatch: sql<number>`COUNT(CASE WHEN ${eq(spielereinsaetze.spielId, input.spielId)} THEN 1 END)`,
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
          .filter((p) => {
            if (Number(p.inCurrentMatch) > 0) return false;
            return isPlayerActive(
              Number(p.einsatzCount),
              Number(p.recentEinsatzCount),
              hasSaisonWindow,
              Boolean(p.forceActive),
            );
          })
          .map(({ id, names }) => ({ id, names, active: true }))
          .sort((a, b) =>
            (a.names[0] ?? '').localeCompare(b.names[0] ?? '', 'de'),
          );
      }),
    ),
  );

export const addByPlayerListFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => decodeAddByPlayerList(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAdminEffect;
        const database = yield* DatabaseService;

        const allPlayers = yield* database.query('spieler.all', (db) =>
          db.query.spieler.findMany(),
        );
        const { matchedPlayers, unknownNames } = matchPlayerList(
          [...input.names],
          allPlayers,
        );

        if (matchedPlayers.length > 0) {
          yield* database.query('einsatz.addBatch', (db) =>
            db
              .insert(spielereinsaetze)
              .values(
                matchedPlayers.map((player) => ({
                  tore: 0,
                  bezahlt: false,
                  gelbeKarte: 0,
                  roteKarte: 0,
                  spielId: input.spielId,
                  spielerId: player.id,
                })),
              )
              .onConflictDoNothing({
                target: [spielereinsaetze.spielerId, spielereinsaetze.spielId],
              }),
          );
        }

        return {
          unknown_players: unknownNames,
        };
      }),
    ),
  );

export const addEinsatzFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => decodeAddEinsatz(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAdminEffect;
        const database = yield* DatabaseService;
        const [created] = yield* database.query('einsatz.add', (db) =>
          db
            .insert(spielereinsaetze)
            .values({
              spielId: input.spielId,
              spielerId: input.spielerId,
              tore: input.tore ?? 0,
              gelbeKarte: input.gelbeKarte ?? 0,
              roteKarte: input.roteKarte ?? 0,
              bezahlt: input.bezahlt ?? false,
            })
            .returning(),
        );
        return created;
      }),
    ),
  );

export const updateEinsatzFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => decodeUpdateEinsatz(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAdminEffect;
        const database = yield* DatabaseService;
        const { spielId, spielerId, ...rest } = input;
        const [updated] = yield* database.query('einsatz.update', (db) =>
          db
            .update(spielereinsaetze)
            .set(rest)
            .where(
              and(
                eq(spielereinsaetze.spielId, spielId),
                eq(spielereinsaetze.spielerId, spielerId),
              ),
            )
            .returning(),
        );
        return updated;
      }),
    ),
  );

export const removeEinsatzFn = createServerFn({ method: 'POST' })
  .validator((input: unknown) => decodeEinsatzKey(input))
  .handler(async ({ data: input }) =>
    runAppEffect(
      Effect.gen(function* () {
        yield* requireAdminEffect;
        const database = yield* DatabaseService;
        const [deleted] = yield* database.query('einsatz.remove', (db) =>
          db
            .delete(spielereinsaetze)
            .where(
              and(
                eq(spielereinsaetze.spielId, input.spielId),
                eq(spielereinsaetze.spielerId, input.spielerId),
              ),
            )
            .returning(),
        );
        return deleted;
      }),
    ),
  );

export const einsatzListQueryOptions = (spielId: string) =>
  queryOptions({
    queryKey: ['einsatz', 'list', spielId] as const,
    queryFn: () => listEinsatzFn({ data: { spielId } }),
  });

export const einsatzDetailQueryOptions = (spielId: string, spielerId: string) =>
  queryOptions({
    queryKey: ['einsatz', 'detail', spielId, spielerId] as const,
    queryFn: () => getEinsatzDetailFn({ data: { spielId, spielerId } }),
  });

export const availablePlayersQueryOptions = (spielId: string) =>
  queryOptions({
    queryKey: ['einsatz', 'available', spielId] as const,
    queryFn: () => listAvailablePlayersFn({ data: { spielId } }),
  });
