interface Appearance {
  Spiel: { saisonId: string };
  bezahlt: boolean;
  tore: number;
  zeitstrafe: number;
}

export function summarizeSeason<T extends Appearance>(
  appearances: T[],
  saisonId: string,
) {
  const spielereinsaetze = appearances.filter(
    (einsatz) => einsatz.Spiel.saisonId === saisonId,
  );
  let schulden = 0;
  let tore = 0;
  let zeitstrafen = 0;
  for (const einsatz of spielereinsaetze) {
    if (!einsatz.bezahlt) schulden += 5;
    tore += einsatz.tore;
    zeitstrafen += einsatz.zeitstrafe;
  }
  return {
    spielereinsaetze,
    anz_spiele: spielereinsaetze.length,
    schulden,
    tore,
    zeitstrafen,
  };
}
