import 'dotenv/config';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { AppConfigLive } from '@/server/effect/config';
import { DatabaseLive, DatabaseService } from '@/server/effect/db';
import { spieler } from './schema';

const SeedLive = DatabaseLive.pipe(Layer.provide(AppConfigLive));

const seed = Effect.gen(function* () {
  const database = yield* DatabaseService;
  yield* database.query('seed.spieler', (db) =>
    db.insert(spieler).values([
      { names: ['Sebastian'], active: true },
      { names: ['Christopher'], active: true },
      { names: ['Daniel'], active: true },
      { names: ['René'], active: true },
      { names: ['Johannes'], active: true },
      { names: ['Noah'], active: true },
    ]),
  );
  console.log('Seed completed successfully.');
}).pipe(Effect.provide(SeedLive));

Effect.runPromise(seed).catch((e) => {
  console.error(e);
  process.exit(1);
});
