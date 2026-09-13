import type { Persistence } from "firebase/auth";

/**
 * Firebase JS SDK v12's default `firebase/auth` typings target the browser
 * bundle and omit React Native persistence. Metro still resolves the RN
 * export, which includes getReactNativePersistence at runtime.
 */
declare module "firebase/auth" {
  export function getReactNativePersistence(storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
  }): Persistence;
}
