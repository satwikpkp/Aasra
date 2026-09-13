/**
 * Local AsyncStorage cache for caregiver data that doesn't change unless
 * the parent adds a memory.
 *
 * Strategy:
 *  - Each entry is stored with a `fetchedAt` timestamp.
 *  - TTL is 4 hours. Within TTL: serve from AsyncStorage, no network call.
 *  - After TTL (or on end-shift / revoked-token): clear cache and re-fetch.
 *  - The backend uses its own memory_version–based cache, so even a cache miss
 *    here is usually instant (no Groq call) unless the parent has added new
 *    memories since the last generation.
 *  - When the parent calls remember(), the backend bumps memory_version which
 *    invalidates its server-side cache. The next fetch from any caregiver will
 *    trigger a fresh Groq generation and the frontend cache will be updated.
 *
 * Keys are scoped to the caregiver token so different caregivers on the
 * same device don't share stale data.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isEmergencyCardPayload,
  isHandoverPayload,
  type EmergencyCardPayload,
  type HandoverPayload,
} from "@/services/api";

const HANDOVER_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const EMERGENCY_TTL_MS = 5 * 60 * 1000; // 5 minutes (safety critical)

type CacheEntry<T> = {
  data: T;
  fetchedAt: number; // Date.now()
};

function scope(token: string) {
  let hash = 5381;
  for (let i = 0; i < token.length; i += 1) {
    hash = Math.imul(hash, 33) ^ token.charCodeAt(i);
  }
  return (hash >>> 0).toString(16);
}

function handoverKey(token: string) {
  return `cl_handover_${scope(token)}`;
}
function emergencyKey(token: string) {
  return `cl_emergency_${scope(token)}`;
}
function legacyHandoverKey(token: string) {
  return `cl_handover_${token}`;
}
function legacyEmergencyKey(token: string) {
  return `cl_emergency_${token}`;
}

async function read<T>(key: string, ttl: number): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const entry: CacheEntry<T> = JSON.parse(raw);
    if (Date.now() - entry.fetchedAt > ttl) return null; // stale
    return entry.data;
  } catch {
    return null;
  }
}

async function write<T>(key: string, data: T): Promise<void> {
  try {
    const entry: CacheEntry<T> = { data, fetchedAt: Date.now() };
    await AsyncStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // non-fatal — worst case we fetch again next time
  }
}

async function invalidate(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // ignore
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

export const caregiverCache = {
  /**
   * Return cached handover for this token, or null if stale/missing/legacy.
   */
  getHandover: async (token: string): Promise<HandoverPayload | null> => {
    const data = await read<unknown>(handoverKey(token), HANDOVER_TTL_MS);
    return isHandoverPayload(data) ? data : null;
  },

  saveHandover: (token: string, payload: HandoverPayload) =>
    write(handoverKey(token), payload),

  /**
   * Return cached emergency card for this token, or null if stale/missing/legacy.
   * Caller should fetch from network on null and then call `saveEmergency`.
   */
  getEmergency: async (token: string): Promise<EmergencyCardPayload | null> => {
    const data = await read<unknown>(emergencyKey(token), EMERGENCY_TTL_MS);
    if (isEmergencyCardPayload(data)) return data;
    if (typeof data === "string") {
      return {
        content: data,
        profile_name: "",
        display_name: "",
        conditions: [],
        allergies: [],
        medications: [],
        contacts: [],
        notes: data,
        verified_at: null,
        verification_status: data.trim() ? "incomplete" : "empty",
        missing_fields: ["name", "allergies", "medications", "contacts"],
        structured: false,
      };
    }
    return null;
  },

  saveEmergency: (token: string, payload: EmergencyCardPayload) =>
    write(emergencyKey(token), payload),

  /**
   * Called when the caregiver ends their shift or a revoked-token error fires.
   * Clears all cached data for this token.
   */
  clear: async (token: string) => {
    await Promise.all([
      invalidate(handoverKey(token)),
      invalidate(emergencyKey(token)),
      invalidate(legacyHandoverKey(token)),
      invalidate(legacyEmergencyKey(token)),
    ]);
  },
};
