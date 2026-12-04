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
} as const;
