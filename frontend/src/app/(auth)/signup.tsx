import Ionicons from "@/components/Ionicons";
import { Link, router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { Logo } from "@/components/Logo";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { TextField } from "@/components/ui/TextField";
import { isValidEmail, useSession } from "@/context/SessionContext";
import { signUp } from "@/services/firebase";
import { colors, spacing, typography } from "@/constants/theme";

export default function SignupScreen() {
  const { setRole } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const createAccount = async () => {
    if (loading) return;
    const nextNameError = !name.trim() ? "Enter your full name." : null;
    const nextEmailError = !email.trim()
      ? "Enter your email."
      : !isValidEmail(email)
        ? "Enter a valid email address."
        : null;
    const nextPasswordError = !password
      ? "Enter a password."
      : password.length < 8
        ? "Password must be at least 8 characters."
        : null;
    setNameError(nextNameError);
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    if (nextNameError || nextEmailError || nextPasswordError) return;

    setLoading(true);
    setError(null);
    try {
      await signUp(email.trim(), password, name.trim());
      setRole("admin");
      router.replace("/(admin)/create-profile");
    } catch (err: any) {
      const msg: string = err?.message ?? "";
      if (msg.includes("email-already-in-use")) {
        setError("An account with this email already exists. Sign in instead.");
      } else if (msg.includes("invalid-email")) {
        setError("Please enter a valid email address.");
      } else if (msg.includes("weak-password")) {
        setError("Password must be at least 8 characters.");
      } else {
        setError("Account creation failed. Check your connection and try again.");
      }
    } finally {
      setLoading(false);
    }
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
          label="Full name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setNameError(null);
          }}
          placeholder="Your name"
          error={nameError ?? undefined}
        />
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
          placeholder="At least 8 characters"
          error={passwordError ?? undefined}
        />
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <PrimaryButton
          label={loading ? "Creating account…" : "Create account"}
          onPress={createAccount}
          disabled={loading}
          icon={
            loading
              ? <ActivityIndicator size="small" color={colors.white} />
              : <Ionicons name="person-add-outline" size={18} color={colors.white} />
          }
        />
      </View>

      <Text style={styles.footer}>
        Already have an account?{" "}
        <Link href="/(auth)/login" style={styles.link}>
          Sign in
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
