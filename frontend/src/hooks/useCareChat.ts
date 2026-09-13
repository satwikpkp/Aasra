import { useCallback, useRef, useState } from "react";
import type { ChatAnswer, ChatGrounding, ChatSource } from "@/services/api";

export const CHAT_QUESTION_MAX = 500;
const SEND_COOLDOWN_MS = 800;

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  grounding?: ChatGrounding;
  sources?: ChatSource[];
  why?: string | null;
  status?: "ok" | "error" | "pending";
  question?: string;
};

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function isTimeoutError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === "TimeoutError" || /timed out/i.test(err.message))
  );
}

export function useCareChat(
  sendAnswer: (question: string, signal: AbortSignal) => Promise<ChatAnswer>,
  greeting: ChatMessage,
) {
  const [messages, setMessages] = useState<ChatMessage[]>([greeting]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastSentRef = useRef<string | null>(null);
  const lastSentAtRef = useRef(0);
  const inFlightQuestionRef = useRef<string | null>(null);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    const question = inFlightQuestionRef.current;
    inFlightQuestionRef.current = null;
    setSending(false);
    setMessages((prev) => prev.filter((item) => item.status !== "pending" && item.id !== "in-flight-user"));
    if (question) setInput(question);
  }, []);

  const send = useCallback(
    async (raw?: string, options?: { retry?: boolean }) => {
      const question = (raw ?? input).trim();
      setValidationError(null);

      if (!question) {
        setValidationError("Enter a question about the care profile.");
        return;
      }
      if (question.length > CHAT_QUESTION_MAX) {
        setValidationError(`Keep questions under ${CHAT_QUESTION_MAX} characters.`);
        return;
      }
      if (sending && !options?.retry) {
        return;
      }
      if (!options?.retry && question === lastSentRef.current) {
        setValidationError("That question was just asked. Change it or wait for the previous answer.");
        return;
      }
      const now = Date.now();
      if (!options?.retry && now - lastSentAtRef.current < SEND_COOLDOWN_MS) {
        setValidationError("Please wait a moment before sending again.");
        return;
      }
      if (isOffline()) {
        setValidationError("You're offline. Reconnect and try again.");
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      inFlightQuestionRef.current = question;
      lastSentAtRef.current = now;

      const userMsg: ChatMessage = { id: "in-flight-user", role: "user", text: question };
      const pendingMsg: ChatMessage = {
        id: "pending-assistant",
        role: "assistant",
        text: "Looking in the care profile…",
        status: "pending",
        question,
      };

      setInput("");
      setSending(true);
      setMessages((prev) => {
        const withoutInFlight = prev.filter(
          (item) => item.id !== "in-flight-user" && item.id !== "pending-assistant",
        );
        return [...withoutInFlight, userMsg, pendingMsg];
      });

      try {
        const result = await sendAnswer(question, controller.signal);
        if (controller.signal.aborted) return;
        lastSentRef.current = question;
        inFlightQuestionRef.current = null;
        setMessages((prev) =>
          prev
            .filter((item) => item.id !== "pending-assistant")
            .map((item) =>
              item.id === "in-flight-user"
                ? { ...item, id: `${Date.now()}-user` }
                : item,
            )
            .concat({
              id: `${Date.now()}-a`,
              role: "assistant",
              text: result.answer,
              grounding: result.grounding,
              sources: result.sources,
              why: result.why,
              status: "ok",
              question,
            }),
        );
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Could not reach the care assistant. Please try again.";
        const timeout = isTimeoutError(err);
        const offline =
          !timeout &&
          (isOffline() ||
            /network|offline|failed to fetch|could not reach/i.test(message));
        setMessages((prev) =>
          prev
            .filter((item) => item.id !== "pending-assistant")
            .map((item) =>
              item.id === "in-flight-user" ? { ...item, id: `${Date.now()}-user` } : item,
            )
            .concat({
              id: `${Date.now()}-err`,
              role: "assistant",
              text: timeout
                ? "The assistant timed out. You can retry this question."
                : offline
                ? "You're offline or the server could not be reached. Check your connection, then retry."
                : `${message} You can retry this question.`,
              status: "error",
              question,
            }),
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setSending(false);
          inFlightQuestionRef.current = null;
        }
      }
    },
    [input, sendAnswer, sending],
  );

  const retry = useCallback(
    (question: string) => {
      void send(question, { retry: true });
    },
    [send],
  );

  return {
    messages,
    input,
    setInput,
    sending,
    validationError,
    send,
    retry,
    cancel,
  };
}
