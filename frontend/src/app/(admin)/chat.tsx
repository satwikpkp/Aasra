import Ionicons from "@/components/Ionicons";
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
import { ChatAnswerCard } from "@/components/ChatAnswerCard";
import { Callout } from "@/components/ui/Callout";
import { Chip } from "@/components/ui/Chip";
import { PressableScale } from "@/components/ui/PressableScale";
import { Screen } from "@/components/ui/Screen";
import { CHAT_QUESTION_MAX, useCareChat, type ChatMessage } from "@/hooks/useCareChat";
import { useSession } from "@/context/SessionContext";
import { api } from "@/services/api";
import { colors, radius, spacing, typography } from "@/constants/theme";

const GREETING: ChatMessage = {
  id: "0",
  role: "assistant",
  text: "Ask about this care profile. I only use saved care facts — I will not diagnose or invent medication instructions.",
};

export default function ChatScreen() {
  const { profileId, firebaseUser } = useSession();
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const flatListRef = useRef<FlatList<ChatMessage>>(null);

  const sendAnswer = useCallback(
    (question: string, signal: AbortSignal) => {
      if (!profileId || !firebaseUser) {
        return Promise.reject(new Error("Sign in and open a care profile to ask questions."));
      }
      return api.chat(profileId, firebaseUser.uid, question, signal);
    },
    [profileId, firebaseUser],
  );

  const { messages, input, setInput, sending, validationError, send, retry, cancel } = useCareChat(
    sendAnswer,
    GREETING,
  );

  useEffect(() => {
    if (!profileId || !firebaseUser) return;
    let cancelled = false;
    api
      .chatSuggestions(profileId, firebaseUser.uid)
      .then((res) => {
        if (!cancelled) setSuggestions(res.suggestions);
      })
      .catch(() => {
        if (!cancelled) setSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [profileId, firebaseUser]);

  useEffect(() => {
    if (messages.length > 1) {
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages]);

  return (
    <Screen navTitle="Care assistant" navSubtitle="Answers from saved care facts" bottomInset={8} scroll={false}>
      <Callout message="Suggested questions come from what is already saved. If nothing matches, I will say so instead of guessing." />

      {suggestions.length > 0 ? (
        <View style={styles.suggestions} accessibilityRole="list">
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
          No suggested questions yet. Add saved facts in the care workspace to see prompts based on that data.
        </Text>
      )}

      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <ChatAnswerCard message={item} onRetry={retry} />}
      />

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {validationError ? <Text style={styles.error}>{validationError}</Text> : null}
        <View style={styles.composer}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="What is already saved about medications?"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            editable={!sending}
            onSubmitEditing={() => void send()}
            returnKeyType="send"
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  suggestions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  emptySuggestions: {
    ...typography.caption,
    color: colors.textMuted,
    paddingVertical: spacing.sm,
  },
  list: { gap: spacing.sm, paddingBottom: spacing.md, flexGrow: 1 },
  error: { ...typography.caption, color: colors.danger, paddingBottom: spacing.xs },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: spacing.sm,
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
  sendBtnDisabled: {
    opacity: 0.6,
  },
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
