import * as CloudflareState from '@alchemy.run/cloudflare/StateStore';
import * as Turso from '@alchemy.run/turso';
import * as Alchemy from 'alchemy';
import * as Config from 'effect/Config';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Vercel from './infra/vercel';

export default Alchemy.Stack(
  'mannschaftskasse',
  {
    providers: Layer.mergeAll(Turso.providers(), Vercel.providers()),
    state: CloudflareState.state(
      process.env.CLOUDFLARE_ACCOUNT_ID
        ? { accountId: process.env.CLOUDFLARE_ACCOUNT_ID }
        : {},
    ),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const isProd = stage === 'prod' || stage === 'production';

    // Existing Turso group (lookup-only: never modifies or deletes the group).
    const group = Turso.Group.lookup({ name: 'default' });

    // Turso database with forward-only Drizzle SQL migrations.
    // On first prod deploy, @alchemy.run/turso converts drizzle-kit's existing
    // migration table into __alchemy_migrations automatically.
    const db = yield* Turso.Database('Database', {
      name: isProd ? 'mannschaftskasse' : `mannschaftskasse-${stage}`,
      group: group.name,
      migrations: './migrations',
      deleteProtection: isProd,
    });

    const dbToken = yield* Turso.DatabaseToken('DatabaseToken', {
      database: db.name,
      authorization: 'full-access',
    });

    // Existing Vercel project (lookup-only: Git integration keeps deploying).
    const projectName = yield* Config.String('VERCEL_PROJECT_NAME').pipe(
      Config.withDefault('mannschaftskasse'),
    );
    const project = Vercel.ExistingProject.lookup({
      idOrName: projectName,
    });

    const target: ReadonlyArray<Vercel.EnvTarget> = isProd
      ? ['production']
      : ['preview'];

    yield* Vercel.ProjectEnv('TursoDatabaseUrl', {
      projectId: project.id,
      key: 'TURSO_DATABASE_URL',
      value: db.url,
      type: 'sensitive',
      target,
    });

    yield* Vercel.ProjectEnv('TursoAuthToken', {
      projectId: project.id,
      key: 'TURSO_AUTH_TOKEN',
      value: dbToken.token,
      type: 'sensitive',
      target,
    });

    // Only sync app secrets/vars from the deploy environment when explicitly
    // opted in, so a local `.env` can never accidentally overwrite Vercel prod.
    const syncAppSecrets = yield* Config.String('SYNC_APP_SECRETS').pipe(
      Config.withDefault('false'),
    );
    if (syncAppSecrets === 'true') {
      const optionalSecrets = [
        'NEXTAUTH_SECRET',
        'AUTH0_CLIENT_ID',
        'AUTH0_CLIENT_SECRET',
        'AUTH0_ISSUER',
        'CRON_SECRET',
      ] as const;

      for (const key of optionalSecrets) {
        const value = yield* Config.option(Config.Redacted(key));
        if (Option.isSome(value)) {
          yield* Vercel.ProjectEnv(`Env_${key}`, {
            projectId: project.id,
            key,
            value: value.value,
            type: 'sensitive',
            target,
          });
        }
      }

      const teamId = yield* Config.option(
        Config.String('VITE_BFV_PERMANENT_TEAM_ID'),
      );
      if (Option.isSome(teamId)) {
        yield* Vercel.ProjectEnv('Env_VITE_BFV_PERMANENT_TEAM_ID', {
          projectId: project.id,
          key: 'VITE_BFV_PERMANENT_TEAM_ID',
          value: teamId.value,
          type: 'plain',
          target,
        });
      }
    }

    // Optional custom domain managed on the existing Vercel project.
    const domainName = yield* Config.option(Config.String('VERCEL_DOMAIN'));
    if (Option.isSome(domainName)) {
      yield* Vercel.ProjectDomain('Domain', {
        projectId: project.id,
        name: domainName.value,
      });
    }

    return {
      stage,
      tursoDatabase: db.name,
      tursoUrl: db.url,
      vercelProject: project.name,
      vercelProjectId: project.id,
    };
  }),
);
