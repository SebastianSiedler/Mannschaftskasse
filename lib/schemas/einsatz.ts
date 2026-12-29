import * as Schema from 'effect/Schema';

export const nonNegIntSchema = Schema.Number.pipe(
  Schema.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
);

export const yellowCardIntSchema = Schema.Number.pipe(
  Schema.check(
    Schema.isInt(),
    Schema.isGreaterThanOrEqualTo(0),
    Schema.isLessThanOrEqualTo(2),
  ),
);

const zeroOrOneSchema = Schema.Number.pipe(
  Schema.check(
    Schema.isInt(),
    Schema.isGreaterThanOrEqualTo(0),
    Schema.isLessThanOrEqualTo(1),
  ),
);

export const redCardIntSchema = zeroOrOneSchema;
export const timePenaltyIntSchema = zeroOrOneSchema;

export const updateEinsatzSchema = Schema.Struct({
  spielId: Schema.String,
  spielerId: Schema.String,
  tore: Schema.optionalKey(nonNegIntSchema),
  gelbeKarte: Schema.optionalKey(yellowCardIntSchema),
  roteKarte: Schema.optionalKey(redCardIntSchema),
  zeitstrafe: Schema.optionalKey(timePenaltyIntSchema),
  bezahlt: Schema.optionalKey(Schema.Boolean),
});

export type UpdateEinsatzInput = Schema.Schema.Type<typeof updateEinsatzSchema>;
