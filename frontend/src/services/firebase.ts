/**
 * Firebase client-side service.
 * Handles Auth only — Firestore state lives on the backend.
 * Config is read from EXPO_PUBLIC_* env vars.
 */
import Constants from "expo-constants";
import { Platform } from "react-native";
import { initializeApp, getApps } from "firebase/app";
import {
  initializeAuth,
  getReactNativePersistence,
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged as firebaseOnAuthStateChanged,
  updateProfile,
  type User,
} from "firebase/auth";
import ReactNativeAsyncStorage from "@react-native-async-storage/async-storage";

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;

function publicEnv(name: string): string | undefined {
  const fromProcess = process.env[name];
  const fromExtra = extra[name];
  const raw =
    typeof fromProcess === "string" && fromProcess.trim().length > 0
      ? fromProcess
      : typeof fromExtra === "string"
        ? fromExtra
        : undefined;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

const firebaseConfig = {
  apiKey: publicEnv("EXPO_PUBLIC_FIREBASE_API_KEY"),
  authDomain: publicEnv("EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN"),
  projectId: publicEnv("EXPO_PUBLIC_FIREBASE_PROJECT_ID"),
  storageBucket: publicEnv("EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET"),
  messagingSenderId: publicEnv("EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"),
  appId: publicEnv("EXPO_PUBLIC_FIREBASE_APP_ID"),
};

// Prevent re-initializing on hot reload
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];

function createAuth() {
  if (Platform.OS === "web") {
    return getAuth(app);
  }
  try {
    return initializeAuth(app, {
      persistence: getReactNativePersistence(ReactNativeAsyncStorage),
    });
  } catch {
    // Auth already initialized (native hot reload)
    return getAuth(app);
  }
}

export const auth = createAuth();

export type { User };

export async function signUp(email: string, password: string, displayName: string): Promise<User> {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(user, { displayName });
  return user;
}

export async function signIn(email: string, password: string): Promise<User> {
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  return user;
}

export async function signOut(): Promise<void> {
  await firebaseSignOut(auth);
}

export function onAuthStateChanged(callback: (user: User | null) => void) {
  return firebaseOnAuthStateChanged(auth, callback);
}
