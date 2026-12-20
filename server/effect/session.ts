import { getCookie } from '@tanstack/react-start/server';
import * as Effect from 'effect/Effect';
import { AuthService } from './auth';

const SESSION_COOKIE_NAMES = [
  '__Secure-authjs.session-token',
  'authjs.session-token',
  '__Secure-next-auth.session-token',
  'next-auth.session-token',
];

export const readSessionCookie = (): string | undefined => {
  for (const cookieName of SESSION_COOKIE_NAMES) {
    const val = getCookie(cookieName);
    if (val) return val;
  }
  return undefined;
};

export const getCurrentSession = Effect.gen(function* () {
  const auth = yield* AuthService;
  return yield* auth.getSessionFromToken(readSessionCookie());
});

export const requireAuthEffect = Effect.gen(function* () {
  const auth = yield* AuthService;
  return yield* auth.requireAuthFromToken(readSessionCookie());
});

export const requireAdminEffect = Effect.gen(function* () {
  const auth = yield* AuthService;
  return yield* auth.requireAdminFromToken(readSessionCookie());
});
