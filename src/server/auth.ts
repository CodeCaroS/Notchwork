import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { importPKCS8, SignJWT } from 'jose';
import { db } from '../db/index.ts';
import { authAccount, authSession, authUser, authVerification } from '../db/schema.ts';

/**
 * Self-hosted authentication (Better Auth). Sign-in happens only through
 * Google and Apple. All OAuth secrets stay on the server; the browser only
 * ever holds an httpOnly session cookie.
 */

const env = process.env;
const baseURL = env['APP_URL'] || 'http://localhost:3000';

const googleEnabled = Boolean(env['GOOGLE_CLIENT_ID'] && env['GOOGLE_CLIENT_SECRET']);
const appleEnabled = Boolean(
  env['APPLE_CLIENT_ID'] && env['APPLE_TEAM_ID'] && env['APPLE_KEY_ID'] && env['APPLE_PRIVATE_KEY'],
);

export const enabledProviders = {
  google: googleEnabled,
  apple: appleEnabled,
};

// Apple requires the client secret to be a short-lived JWT signed with the
// private key from the Apple Developer account (max. 6 months).
async function generateAppleClientSecret(): Promise<string> {
  const privateKey = (env['APPLE_PRIVATE_KEY'] as string).replace(/\\n/g, '\n');
  const key = await importPKCS8(privateKey, 'ES256');
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: env['APPLE_KEY_ID'] as string })
    .setIssuer(env['APPLE_TEAM_ID'] as string)
    .setSubject(env['APPLE_CLIENT_ID'] as string)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt(now)
    .setExpirationTime(now + 150 * 24 * 60 * 60)
    .sign(key);
}

const socialProviders: Parameters<typeof betterAuth>[0]['socialProviders'] = {};
if (googleEnabled) {
  socialProviders.google = {
    clientId: env['GOOGLE_CLIENT_ID'] as string,
    clientSecret: env['GOOGLE_CLIENT_SECRET'] as string,
    prompt: 'select_account',
  };
}
if (appleEnabled) {
  socialProviders.apple = {
    clientId: env['APPLE_CLIENT_ID'] as string,
    clientSecret: await generateAppleClientSecret(),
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
  trustedOrigins: [baseURL, 'https://appleid.apple.com'],
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh once a day
  },
  account: {
    // Same verified email from Google and Apple ends up in one account.
    accountLinking: { enabled: true, trustedProviders: ['google', 'apple'] },
  },
  advanced: {
    useSecureCookies: baseURL.startsWith('https://'),
    defaultCookieAttributes: { sameSite: 'lax', httpOnly: true },
    // Behind a reverse proxy, name the header that carries the real client IP
    // (e.g. x-forwarded-for). Only set this when the proxy overwrites it,
    // otherwise clients could spoof it to dodge the rate limits.
    ...(env['AUTH_IP_HEADER'] ? { ipAddress: { ipAddressHeaders: [env['AUTH_IP_HEADER']] } } : {}),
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
