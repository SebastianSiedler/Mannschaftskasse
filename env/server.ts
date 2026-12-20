import { browserEnv } from './browser';

if (typeof window !== 'undefined') {
  throw new Error(
    'This should only be included on the server (the env vars wont be exposed to the client)',
  );
}

const tursoDatabaseUrl =
  process.env.TURSO_DATABASE_URL ||
  (process.env.DATABASE_URL?.startsWith('libsql:') ||
  process.env.DATABASE_URL?.startsWith('file:') ||
  process.env.DATABASE_URL?.startsWith('https:')
    ? process.env.DATABASE_URL
    : 'file:local.db');

export const serverEnv = {
  ...browserEnv,
  TURSO_DATABASE_URL: tursoDatabaseUrl,
  TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN ?? '',
  NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET ?? 'xxx',
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? '',
  AUTH0_CLIENT_ID: process.env.AUTH0_CLIENT_ID ?? '',
  AUTH0_CLIENT_SECRET: process.env.AUTH0_CLIENT_SECRET ?? '',
  AUTH0_ISSUER: process.env.AUTH0_ISSUER ?? '',
};
