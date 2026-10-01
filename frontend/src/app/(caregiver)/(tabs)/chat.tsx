import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@/components/Ionicons";
import { ChatAnswerCard } from "@/components/ChatAnswerCard";
import { CaregiverDrawerMenu } from "@/components/ui/CaregiverDrawerMenu";
import { Chip } from "@/components/ui/Chip";
import { TopNav } from "@/components/ui/TopNav";
import { PressableScale } from "@/components/ui/PressableScale";
import { CHAT_QUESTION_MAX, useCareChat, type ChatMessage } from "@/hooks/useCareChat";
import { useSession } from "@/context/SessionContext";
import { api } from "@/services/api";
import { isCaregiverAccessError } from "@/services/caregiverAccess";
import { colors, radius, spacing, typography } from "@/constants/theme";

const GREETING: ChatMessage = {
  id: "0",
  role: "assistant",
  text: "Ask about this care profile. I only use saved care facts — I will not diagnose or invent medication instructions.",
};

export default function CaregiverChatScreen() {
  const { caregiverToken, caregiverSessionToken } = useSession();
  const insets = useSafeAreaInsets();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const flatListRef = useRef<FlatList<ChatMessage>>(null);

  useEffect(() => {
    if (!caregiverToken || !caregiverSessionToken) router.replace("/(caregiver)/welcome");
  }, [caregiverToken, caregiverSessionToken]);

  const sendAnswer = useCallback(
    (question: string, signal: AbortSignal) => {
      if (!caregiverToken || !caregiverSessionToken) {
        return Promise.reject(new Error("Your care session is missing. Ask the parent for a new link."));
      }
      return api.caregiverChat(caregiverToken, caregiverSessionToken, question, signal).catch((err: { message?: string }) => {
        if (isCaregiverAccessError(err?.message ?? "")) {
          setTimeout(() => router.replace("/(caregiver)/welcome"), 3000);
        }
        throw err;
      });
    },
    [caregiverToken, caregiverSessionToken],
  );

  const { messages, input, setInput, sending, validationError, send, retry, cancel } = useCareChat(
    sendAnswer,
    GREETING,
  );

  useEffect(() => {
    if (!caregiverToken || !caregiverSessionToken) return;
    let cancelled = false;
    api
      .caregiverChatSuggestions(caregiverToken, caregiverSessionToken)
      .then((res) => {
        if (!cancelled) setSuggestions(res.suggestions);
      })
      .catch((err: { message?: string }) => {
        if (isCaregiverAccessError(err?.message ?? "")) {
          setTimeout(() => router.replace("/(caregiver)/welcome"), 3000);
        }
        if (!cancelled) setSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [caregiverToken, caregiverSessionToken]);

  useEffect(() => {
    if (messages.length > 1) {
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages]);

  return (
    <>
      <KeyboardAvoidingView
        style={[styles.root, { paddingTop: insets.top }]}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        <TopNav
          title="Ask anything"
          subtitle="About saved care facts"
          onMenuPress={() => setDrawerOpen(true)}
        />

        <Text style={styles.safety}>
          Suggested questions come from saved care data. Answers are not a medical diagnosis.
        </Text>

        {suggestions.length > 0 ? (
          <View style={styles.suggestions}>
            {suggestions.map((question) => (
              <Chip
                key={question}
                label={question}
                onPress={() => {
                  if (!sending) void send(question);
                }}
              />
            ))}
          </View>
        ) : (
          <Text style={styles.emptySuggestions}>
            No suggested questions yet. If the profile has no saved facts, the assistant cannot invent them.
          </Text>
        )}

        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          style={styles.flatList}
          renderItem={({ item }) => <ChatAnswerCard message={item} onRetry={retry} />}
        />

        {validationError ? <Text style={styles.error}>{validationError}</Text> : null}
        <View style={[styles.composer, { paddingBottom: insets.bottom + spacing.sm }]}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask about routines, meds, allergies..."
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            editable={!sending}
            onSubmitEditing={() => void send()}
            returnKeyType="send"
            blurOnSubmit={false}
            maxLength={CHAT_QUESTION_MAX}
            accessibilityLabel="Question about the care profile"
          />
          {sending ? (
            <PressableScale
              onPress={cancel}
              style={styles.cancelBtn}
              accessibilityLabel="Cancel sending"
              accessibilityRole="button"
            >
              <Ionicons name="close" size={18} color={colors.text} />
            </PressableScale>
          ) : null}
          <PressableScale
            onPress={() => void send()}
            disabled={sending}
            accessibilityLabel="Send question"
            accessibilityRole="button"
            style={[styles.sendBtn, sending && styles.sendBtnDisabled]}
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Ionicons name="send" size={18} color={colors.white} />
            )}
          </PressableScale>
        </View>
      </KeyboardAvoidingView>

      <CaregiverDrawerMenu visible={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  safety: {
    ...typography.caption,
    color: colors.textMuted,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  suggestions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  emptySuggestions: {
    ...typography.caption,
    color: colors.textMuted,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  flatList: { flex: 1 },
  list: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  error: {
    ...typography.caption,
    color: colors.danger,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
  },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    backgroundColor: colors.background,
  },
  input: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
    ...typography.body,
    fontSize: 16,
    color: colors.text,
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: { opacity: 0.6 },
  cancelBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
});
