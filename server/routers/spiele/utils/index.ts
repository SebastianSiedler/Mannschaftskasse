import { Result } from '@/lib/db/schema';
import type { BfvMatch } from '@/server/effect/bfv';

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
  const result = match.result.trim();
  if (result === 'n.an.') {
    return {
      type: Result.NICHT_ANGETRETEN,
      result: null,
    };
  }

  if (result === '' || result === '-:-') {
    return {
      type: Result.AUSSTEHEND,
      result: null,
    };
  }

  const scoreMatch = result.split(' ')[0]?.match(/^(\d+):(\d+)$/);
  if (!scoreMatch) {
    // Non-score BFV match statuses (e.g. "Abse." = abgesetzt, "Ausf.", "Verl.", "Abbr.")
    return {
      type: Result.AUSSTEHEND,
      result,
    };
  }

  /* "0:2 U" -> [0, 2] */
  const heim_score = Number(scoreMatch[1]);
  const guest_score = Number(scoreMatch[2]);

  if (heim_score === guest_score) {
    return {
      result,
      type: Result.UNENTSCHIEDEN,
    };
  }

  if (isHomeTeam(match, permanentTeamId) && heim_score > guest_score) {
    return {
      type: Result.GEWONNEN,
      result,
    };
  }
  if (!isHomeTeam(match, permanentTeamId) && heim_score < guest_score) {
    return {
      type: Result.GEWONNEN,
      result,
    };
  }
  return {
    result,
    type: Result.VERLOREN,
  };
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
