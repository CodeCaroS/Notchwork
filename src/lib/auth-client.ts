import { createAuthClient } from 'better-auth/react';

export const authClient = createAuthClient({ basePath: '/api/auth' });

export type SocialProvider = 'google' | 'apple';

export function signInWith(provider: SocialProvider) {
  return authClient.signIn.social({ provider, callbackURL: '/' });
}

export function logOut() {
  return authClient.signOut();
}
