import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import { describe, expect, it } from 'vitest';
import { updateEinsatzSchema } from '@/lib/schemas/einsatz';
import {
  getCardLimits,
  getRedCardDisplay,
  getTimePenaltyDisplay,
  getYellowCardDisplay,
  resolveMatchCardsDisplay,
} from './cardRules';

const decodeUpdateEinsatz = Schema.decodeUnknownOption(updateEinsatzSchema);

describe('cardRules', () => {
  describe('getCardLimits', () => {
    it('allows up to 2 yellow cards and 1 red card when no cards are given', () => {
      expect(getCardLimits({ gelbeKarte: 0, roteKarte: 0 })).toEqual({
        maxYellow: 2,
        maxRed: 1,
      });
    });

    it('allows up to 2 yellow cards and 1 red card with 1 yellow card', () => {
      expect(getCardLimits({ gelbeKarte: 1, roteKarte: 0 })).toEqual({
        maxYellow: 2,
        maxRed: 1,
      });
    });

    it('disallows red card when player already has 2 yellow cards (Gelb-Rot)', () => {
      expect(getCardLimits({ gelbeKarte: 2, roteKarte: 0 })).toEqual({
        maxYellow: 2,
        maxRed: 0,
      });
    });

    it('caps yellow cards to 1 if player has a direct red card', () => {
      expect(getCardLimits({ gelbeKarte: 0, roteKarte: 1 })).toEqual({
        maxYellow: 1,
        maxRed: 1,
      });
    });
  });

  describe('getYellowCardDisplay', () => {
    it('returns standard yellow card display for 0 and 1 card', () => {
      expect(getYellowCardDisplay(0)).toEqual({
        isYellowRed: false,
        label: 'Gelbe Karten',
        subtitle: undefined,
      });

      expect(getYellowCardDisplay(1)).toEqual({
        isYellowRed: false,
        label: 'Gelbe Karte',
        subtitle: undefined,
      });
    });

    it('returns yellow-red display when player has 2 yellow cards', () => {
      expect(getYellowCardDisplay(2)).toEqual({
        isYellowRed: true,
        label: 'Gelb-Rote Karte',
        subtitle: '2. Gelbe Karte führt zu Gelb-Rot',
      });
    });
  });

  describe('getRedCardDisplay', () => {
    it('formats red card display with subtitle when 1 red card is present', () => {
      expect(getRedCardDisplay(0)).toEqual({
        label: 'Rote Karte',
        subtitle: undefined,
      });
      expect(getRedCardDisplay(1)).toEqual({
        label: 'Rote Karte',
        subtitle: 'Direkter Platzverweis',
      });
    });
  });

  describe('resolveMatchCardsDisplay', () => {
    it('returns NONE when no cards are given', () => {
      expect(resolveMatchCardsDisplay(0, 0)).toEqual({ type: 'NONE' });
    });

    it('returns YELLOW_RED for 2 yellow cards', () => {
      expect(resolveMatchCardsDisplay(2, 0)).toEqual({ type: 'YELLOW_RED' });
    });

    it('returns SEPARATE with both cards for 1 yellow and 1 red card', () => {
      expect(resolveMatchCardsDisplay(1, 1)).toEqual({
        type: 'SEPARATE',
        hasYellow: true,
        hasRed: true,
      });
    });

    it('returns SEPARATE with only yellow for 1 yellow card', () => {
      expect(resolveMatchCardsDisplay(1, 0)).toEqual({
        type: 'SEPARATE',
        hasYellow: true,
        hasRed: false,
      });
    });

    it('returns SEPARATE with only red for 1 red card', () => {
      expect(resolveMatchCardsDisplay(0, 1)).toEqual({
        type: 'SEPARATE',
        hasYellow: false,
        hasRed: true,
      });
    });
  });

  describe('getTimePenaltyDisplay', () => {
    it('shows the fixed duration and the per-game limit', () => {
      expect(getTimePenaltyDisplay(0)).toEqual({
        label: 'Zeitstrafe (10 Min.)',
        subtitle: undefined,
      });
      expect(getTimePenaltyDisplay(1)).toEqual({
        label: 'Zeitstrafe (10 Min.)',
        subtitle: 'Einmal pro Spiel',
      });
    });
  });

  describe('updateEinsatzSchema validation', () => {
    const key = { spielId: 's1', spielerId: 'p1' };

    it('preserves an omitted penalty in partial updates', () => {
      expect(decodeUpdateEinsatz(key)).toEqual(Option.some(key));
    });

    it.each([0, 1])(
      'accepts %i time penalties independently of cards',
      (zeitstrafe) => {
        const input = { ...key, zeitstrafe, gelbeKarte: 2 };
        expect(decodeUpdateEinsatz(input)).toEqual(Option.some(input));
      },
    );

    it.each([-1, 2, 10, 0.5, '1', null])(
      'rejects invalid time penalty %j',
      (zeitstrafe) => {
        expect(Option.isNone(decodeUpdateEinsatz({ ...key, zeitstrafe }))).toBe(
          true,
        );
      },
    );

    it('accepts valid card numbers', () => {
      const parsed = decodeUpdateEinsatz({
        spielId: 's1',
        spielerId: 'p1',
        gelbeKarte: 2,
        roteKarte: 1,
      });
      expect(Option.isSome(parsed)).toBe(true);
    });

    it('rejects more than 2 yellow cards', () => {
      const parsed = decodeUpdateEinsatz({
        spielId: 's1',
        spielerId: 'p1',
        gelbeKarte: 3,
      });
      expect(Option.isSome(parsed)).toBe(false);
    });

    it('rejects more than 1 red card', () => {
      const parsed = decodeUpdateEinsatz({
        spielId: 's1',
        spielerId: 'p1',
        roteKarte: 2,
      });
      expect(Option.isSome(parsed)).toBe(false);
    });

    it('rejects negative cards', () => {
      expect(
        Option.isSome(
          decodeUpdateEinsatz({
            spielId: 's1',
            spielerId: 'p1',
            gelbeKarte: -1,
          }),
        ),
      ).toBe(false);

      expect(
        Option.isSome(
          decodeUpdateEinsatz({
            spielId: 's1',
            spielerId: 'p1',
            roteKarte: -1,
          }),
        ),
      ).toBe(false);
    });
  });
});
