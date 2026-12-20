import { Result } from '@/lib/db/schema';
import { type BfvMatch, parseMatchResult } from '@/server/effect/bfv';

const isHomeTeam = (match: BfvMatch, permanentTeamId: string) =>
  permanentTeamId === match.homeTeamPermanentId;

interface ParsedResult {
  type: Result;
  result: string | null;
}

export const parse_result = (
  match: BfvMatch,
  permanentTeamId: string,
): ParsedResult => {
  const parsed = parseMatchResult(match.result);

  switch (parsed.kind) {
    case 'not_played':
      return {
        type: Result.NICHT_ANGETRETEN,
        result: null,
      };
    case 'pending':
      return {
        type: Result.AUSSTEHEND,
        result: null,
      };
    case 'cancelled':
    case 'unknown':
      return {
        type: Result.AUSSTEHEND,
        result: parsed.raw,
      };
    case 'score': {
      if (parsed.home === parsed.guest) {
        return {
          result: parsed.raw,
          type: Result.UNENTSCHIEDEN,
        };
      }

      const home = isHomeTeam(match, permanentTeamId);
      const won = home
        ? parsed.home > parsed.guest
        : parsed.home < parsed.guest;
      return {
        type: won ? Result.GEWONNEN : Result.VERLOREN,
        result: parsed.raw,
      };
    }
  }
};

interface OpponentTeam {
  teamPermanentId: string;
  teamName: string;
  clubId: string;
}

/**
 * Man ist ja nicht immer Heimmannschaft.
 * Daher wird geschaut, wer Heimmannschaft ist und dann der Gegner zurückgegeben.
 */
export const getOpponentTeam = (
  match: BfvMatch,
  permanentTeamId: string,
): OpponentTeam | null => {
  if (match.guestClubId === null || match.homeClubId === null) return null;

  if (isHomeTeam(match, permanentTeamId)) {
    return {
      teamPermanentId: match.guestTeamPermanentId,
      teamName: match.guestTeamName,
      clubId: match.guestClubId,
    };
  }
  return {
    teamPermanentId: match.homeTeamPermanentId,
    teamName: match.homeTeamName,
    clubId: match.homeClubId,
  };
};

export const getParsedDate = (date: string, time: string) => {
  const [day, month, year] = date.split('.');
  return new Date(`${year}.${month}.${day} ${time}`);
};
