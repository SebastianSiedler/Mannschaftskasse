export interface SaisonSummary {
  id: string;
  name: string;
  latest: boolean;
}

export const ACTIVE_SAISON_WINDOW = 2;

export function getRecentSaisonIds(
  allSaisons: readonly SaisonSummary[],
  windowSize = ACTIVE_SAISON_WINDOW,
): string[] {
  return [...allSaisons]
    .sort((a, b) => {
      if (a.latest !== b.latest) return a.latest ? -1 : 1;
      return b.name.localeCompare(a.name, 'de');
    })
    .slice(0, windowSize)
    .map((s) => s.id);
}

/**
 * Automatically determines whether a player is active:
 * - Active if manually overridden via forceActive (e.g. returning after an injury).
 * - Active if they played at least one match in the most recent window (current + previous season),
 *   or if they have never played yet (so newly created players stay selectable in match lineups).
 * - Also treats everyone as active when no seasons exist yet.
 */
export function isPlayerActive(
  totalEinsatzCount: number,
  recentEinsatzCount: number,
  hasSaisonWindow = true,
  forceActive = false,
): boolean {
  if (forceActive) return true;
  if (!hasSaisonWindow) return true;
  if (totalEinsatzCount === 0) return true;
  return recentEinsatzCount > 0;
}

export function formatSaisonLabel(name: string): string {
  if (/^\d{4}$/.test(name)) {
    return `${name.slice(0, 2)}/${name.slice(2)}`;
  }
  return name;
}
