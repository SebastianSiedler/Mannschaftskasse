import { Auth, type AuthConfig } from '@auth/core';
import Auth0 from '@auth/core/providers/auth0';
import { eq } from 'drizzle-orm';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';
import {
  DrizzleAdapter,
  type ExtendedAdapterUser,
} from '@/lib/db/auth-adapter';
import { type Role, sessions } from '@/lib/db/schema';
import { AppConfig } from './config';
import { DatabaseService } from './db';
import {
  type DatabaseError,
  ForbiddenError,
  UnauthorizedError,
} from './errors';

export interface AppSession {
  user: {
    id: string;
    name: string | null;
    email: string | null;
    image?: string | null;
    role: Role;
  };
  expires: string;
}

const SESSION_COOKIE_NAMES = [
  '__Secure-authjs.session-token',
  'authjs.session-token',
  '__Secure-next-auth.session-token',
  'next-auth.session-token',
];

export const extractSessionToken = (
  cookieHeader: string | null | undefined,
): string | undefined => {
  if (!cookieHeader) return undefined;
  const cookies = new Map<string, string>();
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) {
      cookies.set(key, decodeURIComponent(value));
    }
  }
  for (const name of SESSION_COOKIE_NAMES) {
    const val = cookies.get(name);
    if (val) return val;
  }
  return undefined;
};

export interface AuthServiceShape {
  readonly handleRequest: (request: Request) => Effect.Effect<Response>;
  readonly getSessionFromToken: (
    sessionToken: string | undefined,
  ) => Effect.Effect<AppSession | null, DatabaseError>;
  readonly requireAuthFromToken: (
    sessionToken: string | undefined,
  ) => Effect.Effect<AppSession, UnauthorizedError | DatabaseError>;
  readonly requireAdminFromToken: (
    sessionToken: string | undefined,
  ) => Effect.Effect<
    AppSession,
    UnauthorizedError | ForbiddenError | DatabaseError
  >;
}

export class AuthService extends Context.Service<
  AuthService,
  AuthServiceShape
>()('app/AuthService') {}

export const AuthServiceLive = Layer.effect(
  AuthService,
  Effect.gen(function* () {
    const config = yield* AppConfig;
    const database = yield* DatabaseService;

    const authConfig: AuthConfig = {
      adapter: DrizzleAdapter(database.db),
      providers: [
        Auth0({
          clientId: config.auth0ClientId,
          clientSecret: Redacted.value(config.auth0ClientSecret),
          issuer: config.auth0Issuer,
        }),
      ],
      callbacks: {
        async session({ session, user }) {
          const extUser = user as ExtendedAdapterUser;
          return {
            ...session,
            user: {
              ...session.user,
              id: extUser.id,
              role: extUser.role ?? 'USER',
            },
          };
        },
      },
      pages: {
        signIn: '/sign-in',
      },
      secret: Redacted.value(config.nextAuthSecret),
      trustHost: true,
      basePath: '/api/auth',
    };

    const getSessionFromToken = (
      sessionToken: string | undefined,
    ): Effect.Effect<AppSession | null, DatabaseError> => {
      if (!sessionToken) return Effect.succeed(null);
      return database
        .query('auth.getSession', (db) =>
          db.query.sessions.findFirst({
            where: eq(sessions.sessionToken, sessionToken),
            with: { user: true },
          }),
        )
        .pipe(
          Effect.map((sessionRecord) => {
            if (!sessionRecord?.user) return null;
            if (sessionRecord.expires.getTime() < Date.now()) return null;
            return {
              user: {
                id: sessionRecord.user.id,
                name: sessionRecord.user.name,
                email: sessionRecord.user.email,
                image: sessionRecord.user.image,
                role: sessionRecord.user.role,
              },
              expires: sessionRecord.expires.toISOString(),
            };
          }),
        );
    };

    const requireAuthFromToken = (sessionToken: string | undefined) =>
      getSessionFromToken(sessionToken).pipe(
        Effect.flatMap((session) =>
          session
            ? Effect.succeed(session)
            : Effect.fail(new UnauthorizedError()),
        ),
      );

    const requireAdminFromToken = (sessionToken: string | undefined) =>
      requireAuthFromToken(sessionToken).pipe(
        Effect.flatMap((session) =>
          session.user.role === 'ADMIN'
            ? Effect.succeed(session)
            : Effect.fail(new ForbiddenError()),
        ),
      );

    return {
      handleRequest: (request: Request) =>
        Effect.promise(() => Auth(request, authConfig)),
      getSessionFromToken,
      requireAuthFromToken,
      requireAdminFromToken,
    };
  }),
);
