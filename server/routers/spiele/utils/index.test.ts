import { describe, expect, it } from 'vitest';
import { Result } from '@/lib/db/schema';
import type { BfvMatch } from '@/server/effect/bfv';
import { parse_result } from './index';

const OWN_TEAM = 'TEAM_HOME';
const OPP_TEAM = 'TEAM_AWAY';

const makeMatch = (overrides: Partial<BfvMatch>): BfvMatch => ({
  matchId: 'm1',
  compoundId: 'c1',
  competitionName: 'KL',
  competitionType: 'Meisterschaft',
  teamType: 'Herren',
  kickoffDate: '31.01.2027',
  kickoffTime: '14:00',
  homeTeamName: 'Home',
  homeTeamPermanentId: OWN_TEAM,
  homeClubId: 'club1',
  homeLogoPrivate: false,
  guestTeamName: 'Away',
  guestTeamPermanentId: OPP_TEAM,
  guestClubId: 'club2',
  guestLogoPrivate: false,
  result: '',
  tickerMatchId: null,
  prePublished: false,
  ...overrides,
});

describe('parse_result', () => {
  it('handles postponed/cancelled BFV statuses like Abse. without throwing', () => {
    expect(parse_result(makeMatch({ result: 'Abse.' }), OWN_TEAM)).toEqual({
      type: Result.AUSSTEHEND,
      result: 'Abse.',
    });
    expect(parse_result(makeMatch({ result: 'Ausf.' }), OWN_TEAM)).toEqual({
      type: Result.AUSSTEHEND,
      result: 'Ausf.',
    });
  });

  it('handles empty, placeholder, and n.an. statuses', () => {
    expect(parse_result(makeMatch({ result: '' }), OWN_TEAM)).toEqual({
      type: Result.AUSSTEHEND,
      result: null,
    });
    expect(parse_result(makeMatch({ result: '-:-' }), OWN_TEAM)).toEqual({
      type: Result.AUSSTEHEND,
      result: null,
    });
    expect(parse_result(makeMatch({ result: 'n.an.' }), OWN_TEAM)).toEqual({
      type: Result.NICHT_ANGETRETEN,
      result: null,
    });
  });

  it('parses scores including suffixes like "0:2 U" for home and away teams', () => {
    expect(parse_result(makeMatch({ result: '0:2 U' }), OWN_TEAM)).toEqual({
      type: Result.VERLOREN,
      result: '0:2 U',
    });
    expect(parse_result(makeMatch({ result: '0:2 U' }), OPP_TEAM)).toEqual({
      type: Result.GEWONNEN,
      result: '0:2 U',
    });
    expect(parse_result(makeMatch({ result: '2:2' }), OWN_TEAM)).toEqual({
      type: Result.UNENTSCHIEDEN,
      result: '2:2',
    });
  });
});
