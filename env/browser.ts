const rawTeamId =
  (typeof process !== 'undefined'
    ? process.env.VITE_BFV_PERMANENT_TEAM_ID ||
      process.env.NEXT_PUBLIC_BFV_PERMANENT_TEAM_ID
    : undefined) ||
  (typeof import.meta !== 'undefined' &&
  (import.meta as { env?: Record<string, string | undefined> }).env
    ? (import.meta as { env?: Record<string, string | undefined> }).env
        ?.VITE_BFV_PERMANENT_TEAM_ID ||
      (import.meta as { env?: Record<string, string | undefined> }).env
        ?.NEXT_PUBLIC_BFV_PERMANENT_TEAM_ID
    : undefined);

export const browserEnv = {
  BFV_PERMANENT_TEAM_ID: rawTeamId || '027B821L9S000000VS5489B2VVB7EFSC',
};
