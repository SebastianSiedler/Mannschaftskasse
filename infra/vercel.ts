import { Vercel } from '@vercel/sdk';
import { Unowned } from 'alchemy/AdoptPolicy';
import { deepEqual, isResolved } from 'alchemy/Diff';
import * as Provider from 'alchemy/Provider';
import { Resource } from 'alchemy/Resource';
import * as Config from 'effect/Config';
import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';

export class VercelApiError extends Data.TaggedError('VercelApiError')<{
  readonly operation: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

export interface VercelConfig {
  readonly sdk: Vercel;
  readonly teamId?: string;
  readonly slug?: string;
}

export class VercelClient extends Context.Service<VercelClient, VercelConfig>()(
  'infra/VercelClient',
) {}

export class Providers extends Provider.ProviderCollection<Providers>()(
  'Vercel',
) {}

const isNotFound = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const e = err as { statusCode?: number; status?: number; message?: string };
  return (
    e.statusCode === 404 ||
    e.status === 404 ||
    (typeof e.message === 'string' && /not.?found|\b404\b/i.test(e.message))
  );
};

const callVercel = <A>(
  operation: string,
  thunk: () => Promise<A>,
): Effect.Effect<A, VercelApiError> =>
  Effect.tryPromise({
    try: thunk,
    catch: (cause) =>
      new VercelApiError({
        operation,
        message: `Vercel API failed in ${operation}`,
        cause,
      }),
  });

// ---------------------------------------------------------------------------
// ExistingProject (lookup-only: never creates, updates, or deletes)
// ---------------------------------------------------------------------------

export interface ExistingProjectProps {
  readonly idOrName: string;
}

export interface ExistingProjectAttributes {
  readonly id: string;
  readonly name: string;
  readonly accountId: string;
  readonly framework: string | undefined;
}

export type ExistingProject = Resource<
  'Vercel.ExistingProject',
  ExistingProjectProps,
  ExistingProjectAttributes,
  never,
  Providers,
  ExistingProjectProps
>;

export const ExistingProject = Resource<ExistingProject>(
  'Vercel.ExistingProject',
);

const ExistingProjectProvider = () =>
  Provider.effect(
    ExistingProject,
    Effect.gen(function* () {
      const client = yield* VercelClient;
      const observe = (idOrName: string) =>
        callVercel('projects.getProject', () =>
          client.sdk.projects.getProject({
            idOrName,
            teamId: client.teamId,
            slug: client.slug,
          }),
        ).pipe(
          Effect.map(
            (project): ExistingProjectAttributes => ({
              id: project.id,
              name: project.name,
              accountId: project.accountId,
              framework: project.framework ?? undefined,
            }),
          ),
          Effect.catchIf(isNotFound, () => Effect.undefined),
        );

      return {
        stables: ['id', 'name', 'accountId'],
        lookup: Effect.fn(function* ({ idOrName }) {
          return yield* observe(idOrName);
        }),
        read: Effect.fn(function* ({ olds, output }) {
          const idOrName = output?.id ?? olds?.idOrName;
          if (!idOrName) return undefined;
          return yield* observe(idOrName);
        }),
        reconcile: Effect.fn(function* ({ news }) {
          const found = yield* observe(news.idOrName);
          if (!found) {
            return yield* new VercelApiError({
              operation: 'ExistingProject.reconcile',
              message: `Vercel project "${news.idOrName}" not found`,
            });
          }
          return found;
        }),
        delete: Effect.fn(function* () {
          // Intentionally no-op: ExistingProject never deletes a project.
        }),
      };
    }),
  );

// ---------------------------------------------------------------------------
// ProjectEnv
// ---------------------------------------------------------------------------

export type EnvTarget = 'production' | 'preview' | 'development';
export type EnvType = 'plain' | 'encrypted' | 'sensitive';

export interface ProjectEnvProps {
  readonly projectId: string;
  readonly key: string;
  readonly value: string | Redacted.Redacted<string>;
  readonly target: ReadonlyArray<EnvTarget>;
  readonly type?: EnvType;
  readonly gitBranch?: string;
  readonly comment?: string;
}

export interface ProjectEnvAttributes {
  readonly id: string;
  readonly projectId: string;
  readonly key: string;
  readonly target: ReadonlyArray<EnvTarget>;
  readonly type: EnvType;
  readonly gitBranch: string | undefined;
}

export type ProjectEnv = Resource<
  'Vercel.ProjectEnv',
  ProjectEnvProps,
  ProjectEnvAttributes,
  never,
  Providers
>;

export const ProjectEnv = Resource<ProjectEnv>('Vercel.ProjectEnv');

const unwrapValue = (value: string | Redacted.Redacted<string>): string =>
  Redacted.isRedacted(value) ? Redacted.value(value) : value;

const normalizeTargets = (target: ReadonlyArray<string>): EnvTarget[] =>
  [...target]
    .filter(
      (t): t is EnvTarget =>
        t === 'production' || t === 'preview' || t === 'development',
    )
    .sort();

const ProjectEnvProvider = () =>
  Provider.effect(
    ProjectEnv,
    Effect.gen(function* () {
      const client = yield* VercelClient;

      const listEnvs = (projectId: string, gitBranch?: string) =>
        callVercel('projects.filterProjectEnvs', () =>
          client.sdk.projects.filterProjectEnvs({
            idOrName: projectId,
            gitBranch,
            teamId: client.teamId,
            slug: client.slug,
          }),
        ).pipe(
          Effect.map((res) => {
            if (Array.isArray(res)) return res;
            if (res && typeof res === 'object' && 'envs' in res) {
              return Array.isArray(res.envs) ? res.envs : [];
            }
            return [];
          }),
        );

      const findEnv = (
        projectId: string,
        key: string,
        target: ReadonlyArray<EnvTarget>,
        gitBranch?: string,
      ) =>
        listEnvs(projectId, gitBranch).pipe(
          Effect.map((envs) => {
            const desired = normalizeTargets(target);
            return envs.find((env) => {
              const envTargets = Array.isArray(env.target)
                ? normalizeTargets(env.target)
                : env.target
                  ? normalizeTargets([env.target])
                  : [];
              return (
                env.key === key &&
                deepEqual(envTargets, desired) &&
                (env.gitBranch ?? undefined) === gitBranch
              );
            });
          }),
        );

      const toEnvAttrs = (
        projectId: string,
        env: {
          id?: string;
          key: string;
          type: string;
          target?: string | string[];
          gitBranch?: string | null;
        },
        fallbackTarget: ReadonlyArray<EnvTarget>,
      ): ProjectEnvAttributes => ({
        id: env.id ?? '',
        projectId,
        key: env.key,
        type:
          env.type === 'plain' ||
          env.type === 'encrypted' ||
          env.type === 'sensitive'
            ? env.type
            : 'encrypted',
        target: env.target
          ? normalizeTargets(
              Array.isArray(env.target) ? env.target : [env.target],
            )
          : normalizeTargets(fallbackTarget),
        gitBranch: env.gitBranch ?? undefined,
      });

      return {
        stables: ['id', 'projectId', 'key'],
        diff: ({ olds, news }) =>
          Effect.sync(() => {
            if (!isResolved(news)) return undefined;
            if (!olds) return undefined;
            if (olds.projectId !== news.projectId || olds.key !== news.key) {
              return { action: 'replace' } as const;
            }
            if (
              !deepEqual(
                normalizeTargets(olds.target),
                normalizeTargets(news.target),
              ) ||
              olds.type !== news.type ||
              olds.gitBranch !== news.gitBranch ||
              olds.comment !== news.comment ||
              unwrapValue(olds.value) !== unwrapValue(news.value)
            ) {
              return { action: 'update' } as const;
            }
            return undefined;
          }),
        read: Effect.fn(function* ({ olds, output }) {
          const projectId = output?.projectId ?? olds?.projectId;
          const key = output?.key ?? olds?.key;
          const target = output?.target ?? olds?.target;
          if (!projectId || !key || !target) return undefined;
          const existing = yield* findEnv(
            projectId,
            key,
            target,
            output?.gitBranch ?? olds?.gitBranch,
          );
          if (!existing?.id) return undefined;
          const attrs = toEnvAttrs(projectId, existing, target);
          return output !== undefined ? attrs : Unowned(attrs);
        }),
        reconcile: Effect.fn(function* ({ news, output, session }) {
          const desiredType: EnvType = news.type ?? 'encrypted';
          const desiredTargets = normalizeTargets(news.target);
          const value = unwrapValue(news.value);

          const existing = yield* findEnv(
            news.projectId,
            news.key,
            desiredTargets,
            news.gitBranch,
          );

          const existingId = output?.id ?? existing?.id;

          if (existingId) {
            yield* session.note(`Updating Vercel env ${news.key}...`);
            const isSensitive = existing?.type === 'sensitive';
            const updated = yield* callVercel('projects.editProjectEnv', () =>
              client.sdk.projects.editProjectEnv({
                idOrName: news.projectId,
                id: existingId,
                teamId: client.teamId,
                slug: client.slug,
                requestBody: {
                  ...(isSensitive ? {} : { key: news.key, type: desiredType }),
                  value,
                  target: desiredTargets,
                  gitBranch: news.gitBranch ?? null,
                  comment: news.comment,
                },
              }),
            );
            return toEnvAttrs(news.projectId, updated, desiredTargets);
          }

          yield* session.note(`Creating Vercel env ${news.key}...`);
          const res = yield* callVercel('projects.createProjectEnv', () =>
            client.sdk.projects.createProjectEnv({
              idOrName: news.projectId,
              teamId: client.teamId,
              slug: client.slug,
              upsert: 'true',
              requestBody: {
                key: news.key,
                value,
                type: desiredType,
                target: desiredTargets,
                gitBranch: news.gitBranch ?? null,
                comment: news.comment,
              },
            }),
          );

          const created = Array.isArray(res.created)
            ? res.created[0]
            : res.created;

          if (!created?.id) {
            return yield* new VercelApiError({
              operation: 'projects.createProjectEnv',
              message: `Failed to create Vercel env "${news.key}"`,
              cause: res.failed,
            });
          }

          return toEnvAttrs(news.projectId, created, desiredTargets);
        }),
        delete: Effect.fn(function* ({ output }) {
          if (!output.id) return;
          yield* callVercel('projects.removeProjectEnv', () =>
            client.sdk.projects.removeProjectEnv({
              idOrName: output.projectId,
              id: output.id,
              teamId: client.teamId,
              slug: client.slug,
            }),
          ).pipe(Effect.catchIf(isNotFound, () => Effect.void));
        }),
      };
    }),
  );

// ---------------------------------------------------------------------------
// ProjectDomain
// ---------------------------------------------------------------------------

export interface ProjectDomainProps {
  readonly projectId: string;
  readonly name: string;
  readonly gitBranch?: string;
  readonly redirect?: string;
  readonly redirectStatusCode?: 301 | 302 | 307 | 308;
}

export interface ProjectDomainAttributes {
  readonly projectId: string;
  readonly name: string;
  readonly apexName: string;
  readonly verified: boolean;
  readonly gitBranch: string | undefined;
}

export type ProjectDomain = Resource<
  'Vercel.ProjectDomain',
  ProjectDomainProps,
  ProjectDomainAttributes,
  never,
  Providers
>;

export const ProjectDomain = Resource<ProjectDomain>('Vercel.ProjectDomain');

const ProjectDomainProvider = () =>
  Provider.effect(
    ProjectDomain,
    Effect.gen(function* () {
      const client = yield* VercelClient;

      const observe = (projectId: string, name: string) =>
        callVercel('projects.getProjectDomain', () =>
          client.sdk.projects.getProjectDomain({
            idOrName: projectId,
            domain: name,
            teamId: client.teamId,
            slug: client.slug,
          }),
        ).pipe(
          Effect.map(
            (d): ProjectDomainAttributes => ({
              projectId: d.projectId,
              name: d.name,
              apexName: d.apexName,
              verified: d.verified,
              gitBranch: d.gitBranch ?? undefined,
            }),
          ),
          Effect.catchIf(isNotFound, () => Effect.undefined),
        );

      return {
        stables: ['projectId', 'name', 'apexName'],
        diff: ({ olds, news }) =>
          Effect.sync(() => {
            if (!isResolved(news)) return undefined;
            if (!olds) return undefined;
            if (olds.projectId !== news.projectId || olds.name !== news.name) {
              return { action: 'replace' } as const;
            }
            if (
              olds.gitBranch !== news.gitBranch ||
              olds.redirect !== news.redirect ||
              olds.redirectStatusCode !== news.redirectStatusCode
            ) {
              return { action: 'update' } as const;
            }
            return undefined;
          }),
        read: Effect.fn(function* ({ olds, output }) {
          const projectId = output?.projectId ?? olds?.projectId;
          const name = output?.name ?? olds?.name;
          if (!projectId || !name) return undefined;
          const found = yield* observe(projectId, name);
          if (!found) return undefined;
          return output !== undefined ? found : Unowned(found);
        }),
        reconcile: Effect.fn(function* ({ news, session }) {
          const existing = yield* observe(news.projectId, news.name);
          if (existing) {
            return existing;
          }

          yield* session.note(`Adding domain ${news.name} to Vercel...`);
          const created = yield* callVercel('projects.addProjectDomain', () =>
            client.sdk.projects.addProjectDomain({
              idOrName: news.projectId,
              teamId: client.teamId,
              slug: client.slug,
              requestBody: {
                name: news.name,
                gitBranch: news.gitBranch ?? null,
                redirect: news.redirect ?? null,
                redirectStatusCode: news.redirectStatusCode ?? null,
              },
            }),
          );

          return {
            projectId: created.projectId,
            name: created.name,
            apexName: created.apexName,
            verified: created.verified,
            gitBranch: created.gitBranch ?? undefined,
          };
        }),
        delete: Effect.fn(function* ({ output }) {
          yield* callVercel('projects.removeProjectDomain', () =>
            client.sdk.projects.removeProjectDomain({
              idOrName: output.projectId,
              domain: output.name,
              teamId: client.teamId,
              slug: client.slug,
            }),
          ).pipe(Effect.catchIf(isNotFound, () => Effect.void));
        }),
      };
    }),
  );

// ---------------------------------------------------------------------------
// Layer
// ---------------------------------------------------------------------------

const VercelClientLive = Layer.effect(
  VercelClient,
  Effect.gen(function* () {
    const token = yield* Config.Redacted('VERCEL_TOKEN');
    const teamId = yield* Config.option(Config.String('VERCEL_TEAM_ID'));
    const slug = yield* Config.option(Config.String('VERCEL_TEAM_SLUG'));
    return {
      sdk: new Vercel({ bearerToken: Redacted.value(token) }),
      teamId: teamId._tag === 'Some' ? teamId.value : undefined,
      slug: slug._tag === 'Some' ? slug.value : undefined,
    };
  }),
);

export const providers = () =>
  Layer.effect(
    Providers,
    Provider.collection([ExistingProject, ProjectEnv, ProjectDomain]),
  ).pipe(
    Layer.provide(
      Layer.mergeAll(
        ExistingProjectProvider(),
        ProjectEnvProvider(),
        ProjectDomainProvider(),
      ),
    ),
    Layer.provide(VercelClientLive),
    Layer.orDie,
  );
