import { createServerFn } from '@tanstack/react-start';
import type { AppSession } from '@/server/effect/auth';
import { runAppEffect } from '@/server/effect/runtime';
import { getCurrentSession } from '@/server/effect/session';

export const getSessionFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AppSession | null> => {
    return runAppEffect(getCurrentSession);
  },
);

export const getAuthProvidersFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    return {
      auth0: {
        id: 'auth0',
        name: 'Auth0',
        type: 'oauth',
        signinUrl: '/api/auth/signin/auth0',
        callbackUrl: '/api/auth/callback/auth0',
      },
    };
  },
);
