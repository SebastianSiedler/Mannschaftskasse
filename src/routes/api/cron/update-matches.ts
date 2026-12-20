import { createFileRoute } from '@tanstack/react-router';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Redacted from 'effect/Redacted';
import { AppConfig } from '@/server/effect/config';
import { runAppEffect } from '@/server/effect/runtime';
import { syncMatchesWithBfvEffect } from '@/server/routers/spiele/utils/updateMatches';

export const Route = createFileRoute('/api/cron/update-matches')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        return runAppEffect(
          Effect.gen(function* () {
            const config = yield* AppConfig;
            if (Option.isSome(config.cronSecret)) {
              const authHeader = request.headers.get('authorization');
              if (
                authHeader !==
                `Bearer ${Redacted.value(config.cronSecret.value)}`
              ) {
                return new Response('Unauthorized', { status: 401 });
              }
            }

            const status = yield* syncMatchesWithBfvEffect({
              bypassCooldown: true,
            });
            return Response.json({ ok: true, status });
          }),
        );
      },
    },
  },
});
