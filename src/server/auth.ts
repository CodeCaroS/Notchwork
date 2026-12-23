import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { db } from '../db/index.ts';
import { authAccount, authSession, authUser, authVerification } from '../db/schema.ts';

/**
 * Self-hosted authentication (Better Auth). Sign-in happens only through
 * Google. All OAuth secrets stay on the server; the browser only
 * ever holds an httpOnly session cookie.
 */

const env = process.env;

/** Header the server sets to the resolved client IP before Better Auth sees a request. */
export const CLIENT_IP_HEADER = 'x-notchwork-client-ip';
const baseURL = env['APP_URL'] || 'http://localhost:3000';

const googleEnabled = Boolean(env['GOOGLE_CLIENT_ID'] && env['GOOGLE_CLIENT_SECRET']);

export const enabledProviders = {
  google: googleEnabled,
};

const socialProviders: Parameters<typeof betterAuth>[0]['socialProviders'] = {};
if (googleEnabled) {
  socialProviders.google = {
    clientId: env['GOOGLE_CLIENT_ID'] as string,
    clientSecret: env['GOOGLE_CLIENT_SECRET'] as string,
    prompt: 'select_account',
  };
}

const secret = env['BETTER_AUTH_SECRET'];
if (!secret && env['NODE_ENV'] === 'production') {
  throw new Error('BETTER_AUTH_SECRET must be set in production.');
}

export const auth = betterAuth({
  appName: 'Notchwork',
  baseURL,
  basePath: '/api/auth',
  secret: secret || 'dev-only-insecure-secret-change-me-0123456789',
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: authUser,
      session: authSession,
      account: authAccount,
      verification: authVerification,
    },
  }),
  socialProviders,
  trustedOrigins: [baseURL],
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh once a day
  },
  advanced: {
    useSecureCookies: baseURL.startsWith('https://'),
    defaultCookieAttributes: { sameSite: 'lax', httpOnly: true },
    // The server resolves the client IP once (req.ip, which follows TRUST_PROXY)
    // and hands it over in this header, overwriting whatever the client sent.
    // So the sign-in limits count real clients: no spoofed X-Forwarded-For, and
    // no single bucket shared by everyone when there is no proxy.
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    customRules: {
      '/sign-in/*': { window: 15 * 60, max: 10 },
      '/callback/*': { window: 15 * 60, max: 20 },
    },
  },
  telemetry: { enabled: false },
});

export type AuthSession = typeof auth.$Infer.Session;
