import Ionicons from "@/components/Ionicons";
import { Link, router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { Logo } from "@/components/Logo";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { TextField } from "@/components/ui/TextField";
import { isValidEmail, useSession } from "@/context/SessionContext";
import { signIn } from "@/services/firebase";
import { colors, spacing, typography } from "@/constants/theme";

export default function LoginScreen() {
  const { setRole } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const signInAsParent = async () => {
    if (loading) return;
    const nextEmailError = !email.trim()
      ? "Enter your email."
      : !isValidEmail(email)
        ? "Enter a valid email address."
        : null;
    const nextPasswordError = !password ? "Enter your password." : null;
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    if (nextEmailError || nextPasswordError) return;

    setLoading(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      setRole("admin");
      // onAuthStateChanged in SessionContext will keep role as "admin"
      router.replace("/(admin)");
    } catch (err: any) {
      const msg: string = err?.message ?? "";
      if (msg.includes("invalid-credential") || msg.includes("wrong-password") || msg.includes("user-not-found")) {
        setError("Incorrect email or password.");
      } else if (msg.includes("too-many-requests")) {
        setError("Too many attempts. Please wait a moment and try again.");
      } else {
        setError("Sign in failed. Check your connection and try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const continueAsCaregiver = () => {
    setRole("caregiver");
    router.push("/(caregiver)/welcome");
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      {/* Logo centred above the form — no title text */}
      <View style={styles.logoWrap}>
        <Logo height={60} />
      </View>

      <View style={styles.form}>
        <TextField
          label="Email"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setEmailError(null);
          }}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="you@email.com"
          error={emailError ?? undefined}
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setPasswordError(null);
          }}
          secureTextEntry
          placeholder="••••••••"
          error={passwordError ?? undefined}
        />
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <PrimaryButton
          label={loading ? "Signing in…" : "Sign in as parent"}
          onPress={signInAsParent}
          disabled={loading}
          icon={
            loading
              ? <ActivityIndicator size="small" color={colors.white} />
              : <Ionicons name="log-in-outline" size={18} color={colors.white} />
          }
        />
        <SecondaryButton
          label="I'm a caregiver (link access)"
          onPress={continueAsCaregiver}
          icon={<Ionicons name="link-outline" size={18} color={colors.text} />}
        />
      </View>

      <Text style={styles.footer}>
        New here?{" "}
        <Link href="/(auth)/signup" style={styles.link}>
          Create account
        </Link>
      </Text>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    justifyContent: "center",
    gap: spacing.xl,
  },
  logoWrap: {
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    alignItems: "center",
    paddingBottom: spacing.sm,
  },
  form: { width: "100%", maxWidth: 460, alignSelf: "center", gap: spacing.md },
  errorText: { ...typography.bodySmall, color: colors.danger },
  footer: { width: "100%", maxWidth: 460, alignSelf: "center", ...typography.bodySmall, color: colors.textSecondary, textAlign: "center" },
  link: { color: colors.primary, fontWeight: "600" },
});
