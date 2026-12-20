import * as Effect from 'effect/Effect';
import { type AppSession, AuthService } from '@/server/effect/auth';
import { runAppEffect } from '@/server/effect/runtime';
import {
  getCurrentSession,
  requireAdminEffect,
  requireAuthEffect,
} from '@/server/effect/session';

export type { AppSession };

export async function handleAuthRequest(request: Request): Promise<Response> {
  return runAppEffect(
    Effect.flatMap(AuthService, (auth) => auth.handleRequest(request)),
  );
}

export async function getServerAuthSession(): Promise<AppSession | null> {
  return runAppEffect(getCurrentSession);
}

export async function requireAuth(): Promise<AppSession> {
  return runAppEffect(requireAuthEffect);
}

export async function requireAdmin(): Promise<AppSession> {
  return runAppEffect(requireAdminEffect);
}
