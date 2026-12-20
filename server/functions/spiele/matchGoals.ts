import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import { Result } from '@/lib/db/schema';

export const bfvMatchItemSchema = Schema.Struct({
  matchId: Schema.String,
  homeTeamPermanentId: Schema.String,
  guestTeamPermanentId: Schema.optionalKey(Schema.String),
  result: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

export const bfvDataSchema = Schema.StructWithRest(
  Schema.Struct({
    matches: Schema.optionalKey(Schema.Array(bfvMatchItemSchema)),
  }),
  [Schema.Record(Schema.String, Schema.Unknown)],
);

export type BfvMatchItem = Schema.Schema.Type<typeof bfvMatchItemSchema>;

const decodeBfvData = Schema.decodeUnknownOption(bfvDataSchema);

export interface ResolveMatchGoalsInput {
  bfvMatchId: string;
  bfvData?: unknown;
  fallbackResult?: string | null;
  fallbackResultType?: Result | null;
  permanentTeamId: string;
}

export interface ResolvedMatchGoals {
  bfvOwnGoals: number | null;
  bfvOpponentGoals: number | null;
  isHome: boolean | null;
}

export function parseScoreString(
  rawScore: unknown,
): { home: number; guest: number } | null {
  if (typeof rawScore !== 'string') return null;
  const match = rawScore.trim().match(/^(\d+)\s*:\s*(\d+)/);
  if (!match) return null;
  const home = Number.parseInt(match[1], 10);
  const guest = Number.parseInt(match[2], 10);
  if (Number.isNaN(home) || Number.isNaN(guest)) return null;
  return { home, guest };
}

export function resolveMatchGoals(
  input: ResolveMatchGoalsInput,
): ResolvedMatchGoals {
  const {
    bfvMatchId,
    bfvData,
    fallbackResult,
    fallbackResultType,
    permanentTeamId,
  } = input;

  const parsedBfvData = decodeBfvData(bfvData);
  const bfvMatch = Option.isSome(parsedBfvData)
    ? parsedBfvData.value.matches?.find((m) => m.matchId === bfvMatchId)
    : undefined;

  if (bfvMatch?.result) {
    const parsedScore = parseScoreString(bfvMatch.result);
    if (parsedScore) {
      const isHome = bfvMatch.homeTeamPermanentId === permanentTeamId;
      return {
        isHome,
        bfvOwnGoals: isHome ? parsedScore.home : parsedScore.guest,
        bfvOpponentGoals: isHome ? parsedScore.guest : parsedScore.home,
      };
    }
  }

  // Fallback to DB spiel.result and resultType
  if (fallbackResult) {
    const fallbackScore = parseScoreString(fallbackResult);
    if (fallbackScore) {
      const { home: scoreA, guest: scoreB } = fallbackScore;
      if (fallbackResultType === Result.UNENTSCHIEDEN) {
        return {
          isHome: null,
          bfvOwnGoals: scoreA,
          bfvOpponentGoals: scoreB,
        };
      }
      if (fallbackResultType === Result.GEWONNEN) {
        return {
          isHome: null,
          bfvOwnGoals: Math.max(scoreA, scoreB),
          bfvOpponentGoals: Math.min(scoreA, scoreB),
        };
      }
      if (fallbackResultType === Result.VERLOREN) {
        return {
          isHome: null,
          bfvOwnGoals: Math.min(scoreA, scoreB),
          bfvOpponentGoals: Math.max(scoreA, scoreB),
        };
      }
    }
  }

  return {
    isHome: null,
    bfvOwnGoals: null,
    bfvOpponentGoals: null,
  };
}
