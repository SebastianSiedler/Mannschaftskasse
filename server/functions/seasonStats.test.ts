import { describe, expect, it } from 'vitest';
import { summarizeSeason } from './seasonStats';

describe('summarizeSeason', () => {
  const first = {
    Spiel: { saisonId: '2526' },
    bezahlt: false,
    tore: 1,
    zeitstrafe: 1,
  };
  const second = { ...first, bezahlt: true, tore: 2, zeitstrafe: 0 };
  const third = { ...first, bezahlt: true, tore: 0 };
  const nextSeason = { ...first, Spiel: { saisonId: '2627' } };

  it('counts penalties rather than minutes, restricted to one season', () => {
    const matches = [first, second, third, nextSeason];
    expect(summarizeSeason(matches, '2526')).toEqual({
      spielereinsaetze: [first, second, third],
      anz_spiele: 3,
      schulden: 5,
      tore: 3,
      zeitstrafen: 2,
    });
    expect(summarizeSeason(matches, '2627').zeitstrafen).toBe(1);
  });

  it('counts zero for unpenalized players and empty seasons', () => {
    expect(summarizeSeason([second], '2526').zeitstrafen).toBe(0);
    expect(summarizeSeason([first], '2627').zeitstrafen).toBe(0);
  });
});
