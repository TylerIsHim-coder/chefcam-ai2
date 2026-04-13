import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

const DEVICE_USER_KEY = '@chefcam_device_user_id_v1';

/** Stable anonymous id for ChefCam data API (separate from Supabase auth). */
export async function ensureDeviceUserId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(DEVICE_USER_KEY);
    if (typeof existing === 'string' && existing.trim().length > 8) {
      return existing.trim();
    }
    const id = Crypto.randomUUID();
    await AsyncStorage.setItem(DEVICE_USER_KEY, id);
    return id;
  } catch {
    return `fallback-${Date.now()}`;
  }
}
