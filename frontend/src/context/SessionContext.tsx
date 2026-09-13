import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Href } from "expo-router";
// Static import — dynamic import() of native modules does not work in Metro bundler.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { onAuthStateChanged, signOut, type User } from "@/services/firebase";
import { api } from "@/services/api";

type Role = "none" | "admin" | "caregiver";

export const HAS_ONBOARDED_KEY = "hasOnboarded";
export const ONBOARDING_STEP_KEY = "onboardingStep";
export const SESSION_ROLE_KEY = "sessionRole";

const ONBOARDING_LAST_INDEX = 2;

export function parseHasOnboarded(value: string | null | undefined): boolean {
  return value === "true";
}

export function parseOnboardingStep(value: string | null | undefined): number {
  const n = Number.parseInt(value ?? "0", 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, ONBOARDING_LAST_INDEX);
}

export function parseRole(value: string | null | undefined): Role {
  if (value === "admin" || value === "caregiver") return value;
  return "none";
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

type SessionState = {
  role: Role;
  firebaseUser: User | null;
  authLoading: boolean;
  profileId: string | null;
  profileName: string;
  profileLoading: boolean;
  profileRecovering: boolean;  // true while Firestore UID lookup is in-flight
  sessionReady: boolean;
  caregiverToken: string | null;
  caregiverSessionToken: string | null;
  caregiverName: string | null;
  hasOnboarded: boolean;
  onboardingStep: number;
  setRole: (role: Role) => void;
  setProfile: (profileId: string, name: string) => void;
  setCaregiverToken: (token: string | null) => void;
  setCaregiverSessionToken: (token: string | null) => void;
  setCaregiverName: (name: string | null) => void;
  setCaregiverShift: (token: string, sessionToken: string, name: string) => void;
  clearCaregiverShift: () => void;
  setOnboardingStep: (step: number) => void;
  completeOnboarding: () => void;
  resetSession: () => void;
};

type EntrySnapshot = {
  sessionReady: boolean;
  hasOnboarded: boolean;
  role: Role;
  firebaseUser: User | null;
  profileId: string | null;
  caregiverToken: string | null;
  caregiverSessionToken: string | null;
  caregiverName: string | null;
};

export function getPostOnboardingHref(session: EntrySnapshot): Href {
  if (session.role === "caregiver") {
    if (session.caregiverToken && session.caregiverSessionToken && session.caregiverName) {
      return "/(caregiver)/(tabs)/home";
    }
    return "/(caregiver)/welcome";
  }
  if (session.firebaseUser) {
    return session.profileId ? "/(admin)" : "/(admin)/create-profile";
  }
  return "/(auth)/login";
}

export function getEntryHref(session: EntrySnapshot): Href | null {
  if (!session.sessionReady) return null;
  if (!session.hasOnboarded) return "/onboarding";
  return getPostOnboardingHref(session);
}

// Module-level helpers — stable references, no closure issues
async function _persistProfile(id: string, name: string) {
  try {
    await AsyncStorage.multiSet([
      ["profileId", id],
      ["profileName", name],
    ]);
  } catch (e) {
    console.warn("[Session] AsyncStorage write failed:", e);
  }
}

async function _clearProfile() {
  try {
    await AsyncStorage.multiRemove(["profileId", "profileName"]);
  } catch { /* ignore */ }
}

async function _persistOnboarded() {
  try {
    await AsyncStorage.multiSet([
      [HAS_ONBOARDED_KEY, "true"],
    ]);
    await AsyncStorage.removeItem(ONBOARDING_STEP_KEY);
  } catch (e) {
    console.warn("[Session] AsyncStorage onboarding write failed:", e);
  }
}

async function _persistOnboardingStep(step: number) {
  try {
    await AsyncStorage.setItem(ONBOARDING_STEP_KEY, String(step));
  } catch (e) {
    console.warn("[Session] AsyncStorage onboarding step write failed:", e);
  }
}

async function _persistRole(role: Role) {
  try {
    if (role === "none") {
      await AsyncStorage.removeItem(SESSION_ROLE_KEY);
    } else {
      await AsyncStorage.setItem(SESSION_ROLE_KEY, role);
    }
  } catch (e) {
    console.warn("[Session] AsyncStorage role write failed:", e);
  }
}

async function _persistCaregiver(token: string, session: string, name: string) {
  try {
    await AsyncStorage.multiSet([
      ["caregiverToken", token],
      ["caregiverSessionToken", session],
      ["caregiverName", name],
    ]);
  } catch (e) {
    console.warn("[Session] AsyncStorage caregiver write failed:", e);
  }
}

async function _clearCaregiver() {
  try {
    await AsyncStorage.multiRemove(["caregiverToken", "caregiverSessionToken", "caregiverName"]);
  } catch { /* ignore */ }
}

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [role, setRoleState] = useState<Role>("none");
  const [profileId, setProfileId] = useState<string | null>(null);
  const [profileName, setProfileName] = useState("");
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileRecovering, setProfileRecovering] = useState(false);
  const [recoverySettled, setRecoverySettled] = useState(false);
  const [caregiverToken, setCaregiverToken] = useState<string | null>(null);
  const [caregiverSessionToken, setCaregiverSessionToken] = useState<string | null>(null);
  const [caregiverName, setCaregiverName] = useState<string | null>(null);
  const [hasOnboarded, setHasOnboarded] = useState(false);
  const [onboardingStep, setOnboardingStepState] = useState(0);

  const persistRole = (next: Role) => {
    setRoleState(next);
    void _persistRole(next);
  };

  // Restore persisted session, then attach auth. Auth must not run first or it
  // will overwrite a restored caregiver role before storage is applied.
  useEffect(() => {
    let unsubscribe = () => {};
    let cancelled = false;

    (async () => {
      try {
        const entries = await AsyncStorage.multiGet([
          "profileId",
          "profileName",
          HAS_ONBOARDED_KEY,
          ONBOARDING_STEP_KEY,
          SESSION_ROLE_KEY,
          "caregiverToken",
          "caregiverSessionToken",
          "caregiverName",
        ]);
        if (cancelled) return;
        const map = Object.fromEntries(entries);
        if (map.profileId) {
          setProfileId(map.profileId);
          setProfileName(map.profileName ?? "");
        }
        if (parseHasOnboarded(map[HAS_ONBOARDED_KEY])) {
          setHasOnboarded(true);
        } else {
          setOnboardingStepState(parseOnboardingStep(map[ONBOARDING_STEP_KEY]));
        }
        const storedRole = parseRole(map[SESSION_ROLE_KEY]);
        if (storedRole !== "none") {
          setRoleState(storedRole);
        }
        if (map.caregiverToken && map.caregiverSessionToken) {
          setCaregiverToken(map.caregiverToken);
          setCaregiverSessionToken(map.caregiverSessionToken);
          setCaregiverName(map.caregiverName || null);
        }
      } catch (e) {
        console.warn("[Session] AsyncStorage read failed:", e);
      } finally {
        if (!cancelled) setProfileLoading(false);
      }

      if (cancelled) return;

      unsubscribe = onAuthStateChanged((user) => {
        setFirebaseUser(user);
        if (user) {
          setRecoverySettled(false);
          setRoleState((prev) => {
            if (prev === "caregiver") return prev;
            void _persistRole("admin");
            return "admin";
          });
        } else {
          setRoleState((prev) => {
            if (prev === "admin") {
              setProfileId(null);
              setProfileName("");
              void _clearProfile();
              void _persistRole("none");
              return "none";
            }
            return prev;
          });
        }
        setAuthLoading(false);
      });
    })();

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // UID-based recovery: whenever a Firebase user is present and auth/storage
  // have both finished loading, check whether the cached profileId actually
  // belongs to this user.  If it doesn't (different account on same device),
  // wipe the stale cache and recover the correct profile from the backend.
  useEffect(() => {
    if (authLoading || profileLoading) return;
    if (!firebaseUser) {
      setProfileRecovering(false);
      setRecoverySettled(true);
      return;
    }

    let cancelled = false;
    setProfileRecovering(true);
    setRecoverySettled(false);
    api.getProfileByUid(firebaseUser.uid)
      .then((profile) => {
        if (cancelled) return;
        if (profile?.profile_id) {
          if (profile.profile_id !== profileId) {
            setProfileId(profile.profile_id);
            setProfileName(profile.name);
            _persistProfile(profile.profile_id, profile.name);
          }
        } else if (profileId) {
          setProfileId(null);
          setProfileName("");
          _clearProfile();
        }
      })
      .catch(() => {
        // Network error — keep whatever is in state; user can retry
      })
      .finally(() => {
        if (cancelled) return;
        setProfileRecovering(false);
        setRecoverySettled(true);
      });

    return () => {
      cancelled = true;
    };
  }, [firebaseUser, authLoading, profileLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  const sessionReady = !authLoading && !profileLoading && recoverySettled;

  const value = useMemo<SessionState>(
    () => ({
      role,
      firebaseUser,
      authLoading,
      profileId,
      profileName,
      profileLoading,
      profileRecovering,
      sessionReady,
      caregiverToken,
      caregiverSessionToken,
      caregiverName,
      hasOnboarded,
      onboardingStep,
      setRole: persistRole,
      setProfile: (id, name) => {
        setProfileId(id);
        setProfileName(name);
        _persistProfile(id, name);
      },
      setCaregiverToken,
      setCaregiverSessionToken,
      setCaregiverName,
      setCaregiverShift: (token, session, name) => {
        setCaregiverToken(token);
        setCaregiverSessionToken(session);
        setCaregiverName(name);
        persistRole("caregiver");
        void _persistCaregiver(token, session, name);
      },
      clearCaregiverShift: () => {
        setCaregiverToken(null);
        setCaregiverSessionToken(null);
        setCaregiverName(null);
        void _clearCaregiver();
      },
      setOnboardingStep: (step) => {
        const next = parseOnboardingStep(String(step));
        setOnboardingStepState(next);
        void _persistOnboardingStep(next);
      },
      completeOnboarding: () => {
        setHasOnboarded(true);
        setOnboardingStepState(0);
        void _persistOnboarded();
      },
      resetSession: async () => {
        setProfileId(null);
        setProfileName("");
        setCaregiverToken(null);
        setCaregiverSessionToken(null);
        setCaregiverName(null);
        persistRole("none");
        setProfileRecovering(false);
        await _clearProfile();
        await _clearCaregiver();
        await signOut();
      },
    }),
    [role, firebaseUser, authLoading, profileId, profileName, profileLoading, profileRecovering, sessionReady, caregiverToken, caregiverSessionToken, caregiverName, hasOnboarded, onboardingStep],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}
