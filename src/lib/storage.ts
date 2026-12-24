import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/**
 * Token storage: expo-secure-store on native (Keychain / Keystore),
 * AsyncStorage (localStorage) on web where SecureStore is unavailable.
 */
const useSecureStore = Platform.OS !== 'web';

export const storage = {
  async get(key: string): Promise<string | null> {
    try {
      if (useSecureStore) return await SecureStore.getItemAsync(key);
      return await AsyncStorage.getItem(key);
    } catch {
      return null;
    }
  },

  async set(key: string, value: string): Promise<void> {
    try {
      if (useSecureStore) await SecureStore.setItemAsync(key, value);
      else await AsyncStorage.setItem(key, value);
    } catch {
      /* storage is best-effort; the session simply won't persist */
    }
  },

  async remove(key: string): Promise<void> {
    try {
      if (useSecureStore) await SecureStore.deleteItemAsync(key);
      else await AsyncStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export const STORAGE_KEYS = {
  accessToken: 'canaresai.accessToken',
  refreshToken: 'canaresai.refreshToken',
  user: 'canaresai.user',
  /** The last Expo push token this device successfully registered with the
   *  backend — kept so sign-out can unregister the same token it registered,
   *  without re-minting one just to find out its value. Device-scoped, not
   *  account-scoped: it's cleared independently by clearSession() in
   *  AuthContext when it's actually used for sign-out. */
  pushToken: 'canaresai.pushToken',
} as const;

/**
 * Anything holding a person's own content must be keyed by their account,
 * not by the device. Two people signing into the same browser otherwise
 * share one bucket, and the second one sees the first one's data.
 */
export function userScopedKey(base: string, userId: string | null | undefined): string {
  return `${base}.${userId ?? 'anonymous'}`;
}

/** Contact IDs marked a favourite from the Contacts long-press menu. This
 *  app's Contact model has no favourite field of its own (only vipRouting,
 *  which already covers VIP-routing and blocklisting) — favouriting is a
 *  per-device, per-account convenience, kept here rather than round-tripped
 *  to the backend. */
export const FAVOURITE_CONTACTS_KEY = 'canaresai.favouriteContacts';

/** Local keys that belong to one account and must go when they sign out. */
export const USER_SCOPED_KEYS = [
  'canaresai.chatHistory',
  'canaresai.notes',
  'canaresai.voiceReplies',
  'canaresai.agentThreadId',
  FAVOURITE_CONTACTS_KEY,
  // "Skip for now" on the confirm-your-mobile-number screen (src/lib/phoneGate.ts).
  'canaresai.phoneVerifySkipped',
] as const;

/** Removes this account's local content. Called on sign-out. */
export async function clearUserScopedData(userId: string | null | undefined): Promise<void> {
  await Promise.all(
    USER_SCOPED_KEYS.flatMap((base) => [
      storage.remove(userScopedKey(base, userId)),
      // Written before keys were scoped; remove it so it cannot resurface.
      storage.remove(base),
    ])
  );
}
