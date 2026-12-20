import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import { describe, expect, it } from 'vitest';
import { extractSessionToken } from './auth';
import { BfvApi, makeBfvApiClient } from './bfv';
import {
  BfvApiError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  toBoundaryError,
  UnauthorizedError,
} from './errors';

describe('server/effect/errors', () => {
  it('maps UnauthorizedError to exact UNAUTHORIZED message for router retry check', () => {
    expect(toBoundaryError(new UnauthorizedError()).message).toBe(
      'UNAUTHORIZED',
    );
  });

  it('preserves German domain error messages', () => {
    expect(toBoundaryError(new ForbiddenError()).message).toBe(
      'Admin Role required!',
    );
    expect(
      toBoundaryError(
        new NotFoundError({
          resource: 'Spielereinsatz',
          message: 'Spielereinsatz nicht gefunden',
        }),
      ).message,
    ).toBe('Spielereinsatz nicht gefunden');
    expect(
      toBoundaryError(
        new ConflictError({ message: 'Namen enthalten Dublikate!' }),
      ).message,
    ).toBe('Namen enthalten Dublikate!');
  });
});

describe('server/effect/auth extractSessionToken', () => {
  it('prefers __Secure-authjs.session-token over legacy names', () => {
    const token = extractSessionToken(
      'next-auth.session-token=old; __Secure-authjs.session-token=new%20token',
    );
    expect(token).toBe('new token');
  });

  it('returns undefined when no session cookie exists', () => {
    expect(extractSessionToken('theme=dark; lang=de')).toBeUndefined();
    expect(extractSessionToken(undefined)).toBeUndefined();
  });
});

describe('server/effect/bfv', () => {
  it('decodes listMatches via mocked HttpClient layer', async () => {
    const http = HttpClient.make((request) =>
      Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(
            JSON.stringify({
              state: 0,
              message: null,
              data: {
                actualMatchId: 'm1',
                team: {
                  permanentId: '016PD5QT70000000VV0AG811VTE5EA5R',
                  name: 'TSC Zeuzleben',
                  typeName: 'Herren',
                  seasonId: '2627',
                  clubId: '00ES8GNLE0000009VV0AG08LVUPGND5I',
                  clubName: 'TSC Zeuzleben',
                  compoundId: 'c1',
                  competitionName: 'KL',
                  competitionBreadcrumb: 'Herren',
                },
                matches: [],
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        ),
      ),
    );

    const mockBfv = Layer.succeed(BfvApi, makeBfvApiClient(http));

    const res = await Effect.runPromise(
      Effect.gen(function* () {
        const api = yield* BfvApi;
        return yield* api.listMatches('016PD5QT70000000VV0AG811VTE5EA5R');
      }).pipe(Effect.provide(mockBfv)),
    );

    expect(res.data.actualMatchId).toBe('m1');
    expect(res.data.team.name).toBe('TSC Zeuzleben');
  });

  it('maps HTTP failures to tagged BfvApiError', async () => {
    const http = HttpClient.make((request) =>
      Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response('Internal Error', { status: 500 }),
        ),
      ),
    );

    const mockBfv = Layer.succeed(BfvApi, makeBfvApiClient(http));

    const err = await Effect.runPromise(
      Effect.gen(function* () {
        const api = yield* BfvApi;
        return yield* Effect.flip(
          api.listMatches('016PD5QT70000000VV0AG811VTE5EA5R'),
        );
      }).pipe(Effect.provide(mockBfv)),
    );

    expect(err).toBeInstanceOf(BfvApiError);
    expect(err.operation).toBe('listMatches');
  });
});
