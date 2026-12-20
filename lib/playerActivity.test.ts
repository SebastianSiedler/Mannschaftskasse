import { describe, expect, it } from 'vitest';
import {
  formatSaisonLabel,
  getRecentSaisonIds,
  isPlayerActive,
} from './playerActivity';

describe('playerActivity', () => {
  it('picks the latest season and the previous season as the active window', () => {
    const ids = getRecentSaisonIds([
      { id: 's2324', name: '2324', latest: false },
      { id: 's2627', name: '2627', latest: true },
      { id: 's2425', name: '2425', latest: false },
      { id: 's2526', name: '2526', latest: false },
    ]);

    expect(ids).toEqual(['s2627', 's2526']);
  });

  it('marks players active when they played in the recent window or have never played', () => {
    expect(isPlayerActive(5, 3)).toBe(true);
    expect(isPlayerActive(1, 1)).toBe(true);
    expect(isPlayerActive(0, 0)).toBe(true);
  });

  it('marks players inactive when they only played before the recent window', () => {
    expect(isPlayerActive(12, 0)).toBe(false);
    expect(isPlayerActive(1, 0)).toBe(false);
  });

  it('keeps players active when forceActive override is enabled', () => {
    expect(isPlayerActive(12, 0, true, true)).toBe(true);
  });

  it('treats players as active when no seasons exist yet', () => {
    expect(isPlayerActive(12, 0, false)).toBe(true);
  });

  it('formats 4-digit season names cleanly', () => {
    expect(formatSaisonLabel('2627')).toBe('26/27');
    expect(formatSaisonLabel('2526')).toBe('25/26');
    expect(formatSaisonLabel('Saison X')).toBe('Saison X');
  });
});
