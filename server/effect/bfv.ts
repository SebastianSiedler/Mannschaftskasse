import {
  BfvApi,
  BfvApiError,
  type ListMatchesResponse,
  layerFetch,
  type Match,
  makeBfvApiClient,
} from 'bfv-api/effect';

export { BfvApi, BfvApiError, makeBfvApiClient };
export type BfvMatch = Match;
export type BfvMatchesData = ListMatchesResponse['data'];
export type { ListMatchesResponse };

export const BfvApiLive = layerFetch();
