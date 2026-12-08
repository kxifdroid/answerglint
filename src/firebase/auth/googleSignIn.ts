import { FirebaseError } from 'firebase/app';
import { GoogleAuthProvider, signInWithPopup, type UserCredential } from 'firebase/auth';
import { auth } from '../config';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function getGoogleSignInErrorMessage(error: unknown): string {
  switch (error instanceof FirebaseError ? error.code : '') {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled. Please try again.';
    case 'auth/popup-blocked':
      return 'Allow pop-ups for this site, then try Google sign-in again.';
    case 'auth/unauthorized-domain':
      return 'Google sign-in is unavailable on this domain. Contact support.';
    case 'auth/operation-not-allowed':
      return 'Google sign-in is disabled. Try signing in with email.';
    case 'auth/account-exists-with-different-credential':
      return 'This email already uses another sign-in method. Sign in using that method.';
    default:
      return 'An error occurred with Google sign-in. Please try again.';
  }
}

export default async function googleSignIn(): Promise<{
  result: UserCredential | null;
  error: unknown | null;
}> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return { result, error: null };
  } catch (error) {
    return { result: null, error };
  }
}
