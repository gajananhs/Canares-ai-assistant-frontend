/**
 * Whether a signed-in account still has to confirm its mobile number.
 *
 * A confirmed number is required because the backend ties this phone's calls
 * to the account through it (see "Missed & declined calls"). An account that
 * signed in WITH a phone number already has one; an account that signed in by
 * email or Google is asked for it once, on app/verify-phone.tsx.
 *
 * The one way past without confirming is when the server cannot deliver a
 * code at all (SMS verification not configured, or the send failed) — being
 * unable to receive a code must not lock anyone out of the app. That choice
 * is remembered per account on this device until sign-out.
 */
import { useEffect, useState } from 'react';
import type { User } from '../api/types';
import { storage, userScopedKey } from './storage';

export const PHONE_VERIFY_SKIPPED_KEY = 'canaresai.phoneVerifySkipped';

/** An account proved who it is by email code, or by a code texted to its phone.
 *  A phone-only account has no real email address to verify (the backend
 *  gives it a placeholder), so it must never be sent to the email-code screen. */
export function isIdentityVerified(user: Pick<User, 'emailVerified' | 'phoneVerified'>): boolean {
  return Boolean(user.emailVerified || user.phoneVerified);
}

/** True for the placeholder address the backend gives a phone-only account. */
export function isPlaceholderEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.endsWith('@phone.canaresai.local'));
}

export async function hasSkippedPhoneVerification(userId: string): Promise<boolean> {
  return (await storage.get(userScopedKey(PHONE_VERIFY_SKIPPED_KEY, userId))) === '1';
}

export async function skipPhoneVerification(userId: string): Promise<void> {
  await storage.set(userScopedKey(PHONE_VERIFY_SKIPPED_KEY, userId), '1');
}

export async function needsPhoneVerification(
  user: Pick<User, 'id' | 'phoneNumber' | 'phoneVerified'> | null
): Promise<boolean> {
  if (!user) return false;
  if (user.phoneNumber && user.phoneVerified) return false;
  return !(await hasSkippedPhoneVerification(user.id));
}

export type PhoneGate = 'checking' | 'required' | 'clear';

/** The same answer for layouts that render before any async work can finish. */
export function usePhoneGate(user: User | null): PhoneGate {
  const confirmed = Boolean(user?.phoneNumber && user.phoneVerified);
  const [gate, setGate] = useState<PhoneGate>(!user || confirmed ? 'clear' : 'checking');

  useEffect(() => {
    if (!user || confirmed) {
      setGate('clear');
      return;
    }
    let cancelled = false;
    setGate('checking');
    void hasSkippedPhoneVerification(user.id).then((skipped) => {
      if (!cancelled) setGate(skipped ? 'clear' : 'required');
    });
    return () => {
      cancelled = true;
    };
    // user.id / confirmed are the only parts of `user` this depends on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, confirmed]);

  return gate;
}
