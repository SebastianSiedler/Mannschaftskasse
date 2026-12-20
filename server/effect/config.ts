import * as Config from 'effect/Config';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Redacted from 'effect/Redacted';

export interface AppConfigShape {
  readonly bfvPermanentTeamId: string;
  readonly tursoDatabaseUrl: string;
  readonly tursoAuthToken: Option.Option<Redacted.Redacted<string>>;
  readonly nextAuthSecret: Redacted.Redacted<string>;
  readonly auth0ClientId: string;
  readonly auth0ClientSecret: Redacted.Redacted<string>;
  readonly auth0Issuer: string;
  readonly cronSecret: Option.Option<Redacted.Redacted<string>>;
  readonly isDevelopment: boolean;
}

export class AppConfig extends Context.Service<AppConfig, AppConfigShape>()(
  'app/AppConfig',
) {}

const resolveTursoUrl = Effect.gen(function* () {
  const explicit = yield* Config.option(Config.String('TURSO_DATABASE_URL'));
  if (Option.isSome(explicit) && explicit.value.length > 0) {
    return explicit.value;
  }
  const fallback = yield* Config.option(Config.String('DATABASE_URL'));
  if (
    Option.isSome(fallback) &&
    (fallback.value.startsWith('libsql:') ||
      fallback.value.startsWith('file:') ||
      fallback.value.startsWith('https:'))
  ) {
    return fallback.value;
  }
  return 'file:local.db';
});

const resolveTeamId = Effect.gen(function* () {
  const vite = yield* Config.option(
    Config.String('VITE_BFV_PERMANENT_TEAM_ID'),
  );
  if (Option.isSome(vite) && vite.value.length > 0) {
    return vite.value;
  }
  const nextPublic = yield* Config.option(
    Config.String('NEXT_PUBLIC_BFV_PERMANENT_TEAM_ID'),
  );
  if (Option.isSome(nextPublic) && nextPublic.value.length > 0) {
    return nextPublic.value;
  }
  return '027B821L9S000000VS5489B2VVB7EFSC';
});

export const AppConfigLive = Layer.effect(
  AppConfig,
  Effect.gen(function* () {
    const nodeEnv = yield* Config.String('NODE_ENV').pipe(
      Config.withDefault('development'),
    );
    const isDevelopment = nodeEnv !== 'production';

    const bfvPermanentTeamId = yield* resolveTeamId;
    const tursoDatabaseUrl = yield* resolveTursoUrl;
    const tursoAuthTokenRaw = yield* Config.option(
      Config.Redacted('TURSO_AUTH_TOKEN'),
    );
    const tursoAuthToken = Option.filter(
      tursoAuthTokenRaw,
      (token) => Redacted.value(token).length > 0,
    );

    const nextAuthSecret = yield* Config.Redacted('NEXTAUTH_SECRET').pipe(
      Config.withDefault(Redacted.make('xxx')),
    );

    const auth0ClientId = yield* Config.String('AUTH0_CLIENT_ID').pipe(
      Config.withDefault(''),
    );
    const auth0ClientSecret = yield* Config.Redacted(
      'AUTH0_CLIENT_SECRET',
    ).pipe(Config.withDefault(Redacted.make('')));
    const auth0Issuer = yield* Config.String('AUTH0_ISSUER').pipe(
      Config.withDefault(''),
    );
    const cronSecretRaw = yield* Config.option(Config.Redacted('CRON_SECRET'));
    const cronSecret = Option.filter(
      cronSecretRaw,
      (token) => Redacted.value(token).length > 0,
    );

    return {
      bfvPermanentTeamId,
      tursoDatabaseUrl,
      tursoAuthToken,
      nextAuthSecret,
      auth0ClientId,
      auth0ClientSecret,
      auth0Issuer,
      cronSecret,
      isDevelopment,
    };
  }),
);
