import {
  BfvApi,
  BfvApiError,
  type ListMatchesResponse,
  layerFetch,
  type Match,
  makeBfvApiClient,
  type ParsedMatchResult,
  parseMatchResult,
} from 'bfv-api/effect';

export { BfvApi, BfvApiError, makeBfvApiClient, parseMatchResult };
export type BfvMatch = Match;
export type BfvMatchesData = ListMatchesResponse['data'];
export type { ListMatchesResponse, ParsedMatchResult };

export const BfvApiLive = layerFetch();
