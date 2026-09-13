import { Platform } from "react-native";
import { auth } from "@/services/firebase";

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Not signed in.");
  }
  return user.getIdToken();
}

/**
 * Upload a file via XMLHttpRequest.
 * React Native's Hermes fetch throws "Unsupported FormDataPart implementation"
 * when you attach a { uri, name, type } part, but XHR handles it correctly.
 */
async function appendUploadFile(
  formData: FormData,
  fieldName: string,
  fileUri: string,
  fileName: string,
  mimeType: string,
): Promise<void> {
  if (Platform.OS === "web") {
    const response = await fetch(fileUri);
    if (!response.ok) {
      throw new Error("Could not read the selected file.");
    }
    const blob = await response.blob();
    const typed = new Blob([blob], { type: mimeType || blob.type || "application/octet-stream" });
    formData.append(fieldName, typed, fileName);
    return;
  }
  (formData as unknown as { append(k: string, v: unknown): void }).append(
    fieldName,
    { uri: fileUri, name: fileName, type: mimeType },
  );
}

/**
 * Upload a file via XMLHttpRequest.
 * React Native's Hermes fetch throws "Unsupported FormDataPart implementation"
 * when you attach a { uri, name, type } part, but XHR handles it correctly.
 * On web, that RN payload is not a real file part — append a Blob instead.
 */
async function uploadFile<T>(
  path: string,
  fileUri: string,
  fieldName: string,
  fileName: string,
  mimeType: string,
  idToken: string,
  onProgress?: (percent: number) => void,
  timeoutMs = 120_000,
  signal?: AbortSignal,
  idempotencyKey?: string,
): Promise<T> {
  const formData = new FormData();
  await appendUploadFile(formData, fieldName, fileUri, fileName, mimeType);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BASE_URL}${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${idToken}`);
    if (idempotencyKey) {
      xhr.setRequestHeader("Idempotency-Key", idempotencyKey);
    }
    xhr.responseType = "text";
    xhr.timeout = timeoutMs;
    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
    }

    xhr.onload = () => {
      try {
        const payload = JSON.parse(xhr.responseText) as Record<string, unknown>;
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(payload as T);
        } else {
          const detail = typeof payload.detail === "string" ? payload.detail : "Request failed";
          reject(new Error(detail));
        }
      } catch {
        reject(new Error("Invalid JSON response from server"));
      }
    };

    xhr.onerror = () => reject(new Error("Network error — could not reach server"));
    xhr.ontimeout = () => {
      const err = new Error("Request timed out. You can retry.");
      err.name = "TimeoutError";
      reject(err);
    };
    xhr.onabort = () => {
      const cancelled = new Error("Request cancelled");
      cancelled.name = "AbortError";
      reject(cancelled);
    };
    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        return;
      }
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    xhr.send(formData);
  });
}

export function createIdempotencyKey(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  return `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  token?: string;          // X-Caregiver-Token (invite)
  session?: string;        // X-Caregiver-Session (shift secret)
  auth?: boolean;          // verified Firebase ID token
  formData?: FormData;
  signal?: AbortSignal;
  idempotencyKey?: string;
  timeoutMs?: number;
};

function timeoutError(): Error {
  const err = new Error("Request timed out. You can retry.");
  err.name = "TimeoutError";
  return err;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers["X-Caregiver-Token"] = options.token;
  }
  if (options.session) {
    headers["X-Caregiver-Session"] = options.session;
  }
  if (options.auth) {
    headers.Authorization = `Bearer ${await getIdToken()}`;
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }
  if (options.body && !options.formData) {
    headers["Content-Type"] = "application/json";
  }

  const timeoutMs = options.timeoutMs ?? 60_000;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onExternalAbort);

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method: options.method ?? (options.body || options.formData ? "POST" : "GET"),
      headers,
      body: options.formData ?? (options.body ? JSON.stringify(options.body) : undefined),
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw timeoutError();
    }
    if (
      (err instanceof Error && err.name === "AbortError") ||
      options.signal?.aborted ||
      controller.signal.aborted
    ) {
      const cancelled = new Error("Request cancelled");
      cancelled.name = "AbortError";
      throw cancelled;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: "Request failed" }));
    throw new Error(typeof error.detail === "string" ? error.detail : "Request failed");
  }

  return response.json() as Promise<T>;
}

export type CaregiverLink = {
  link_id: string;
    token?: string | null;
    url?: string | null;
    token_preview?: string;
    status: string;
    caregiver_name: string | null;
    locked_ip: string | null;
    created_at?: string | null;
    expires_at?: string | null;
    last_used_at?: string | null;
};

export type MemoryCategory =
  | "medication"
  | "routine"
  | "preference"
  | "symptom"
  | "appointment"
  | "contact"
  | "note";

export type RememberPayload = {
  text: string;
  category?: MemoryCategory;
  source?: string;
  verified_by?: string;
  important?: boolean;
};

export type CareMemory = {
  memory_id: string;
  text: string;
  category: MemoryCategory;
  source: string | null;
  verified_by: string | null;
  important: boolean;
  kind: "saved_fact";
  created_at: string | null;
  updated_at: string | null;
};

export type UploadHistoryRecord = {
  upload_id: string;
  filename: string;
  content_type: string;
  extracted_chars: number;
  created_at: string;
};

export type UploadDetailsRecord = UploadHistoryRecord & {
  text: string;
};

export type ChatGrounding = "care_memory" | "general_guidance" | "no_match";

export type ChatSource = {
  memory_id: string | null;
  category: MemoryCategory | null;
  excerpt: string;
  source: string | null;
  verified_by: string | null;
};

export type ChatAnswer = {
  answer: string;
  grounding: ChatGrounding;
  sources: ChatSource[];
  why: string | null;
};

export type HandoverConfidence = "from_care_memory" | "uncertain";
export type HandoverPriority = "urgent" | "normal";

export type HandoverItem = {
  text: string;
  category: MemoryCategory | null;
  memory_id: string | null;
  source: string | null;
  verified_by: string | null;
  confidence: HandoverConfidence;
  priority: HandoverPriority;
  excerpt: string | null;
};

export type HandoverPayload = {
  summary: string;
  current_status: string;
  what_changed: HandoverItem[];
  completed: HandoverItem[];
  pending: HandoverItem[];
  upcoming: HandoverItem[];
  watch_outs: HandoverItem[];
  questions: HandoverItem[];
  generated_at: string | null;
  from_cache: boolean;
  fallback: boolean;
  fallback_reason: string | null;
  has_facts: boolean;
};

export function isHandoverPayload(value: unknown): value is HandoverPayload {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.summary === "string" && Array.isArray(record.watch_outs);
}

export type EmergencyLine = {
  name: string;
  detail: string;
};

export type EmergencyContact = {
  name: string;
  phone: string;
  relationship: string;
};

export type EmergencyVerificationStatus =
  | "empty"
  | "incomplete"
  | "not_verified"
  | "stale"
  | "verified";

export type EmergencyCardPayload = {
  content: string;
  profile_name: string;
  display_name: string;
  conditions: EmergencyLine[];
  allergies: EmergencyLine[];
  medications: EmergencyLine[];
  contacts: EmergencyContact[];
  notes: string;
  verified_at: string | null;
  verification_status: EmergencyVerificationStatus;
  missing_fields: string[];
  structured: boolean;
};

export type EmergencyCardWrite = {
  display_name: string;
  conditions: EmergencyLine[];
  allergies: EmergencyLine[];
  medications: EmergencyLine[];
  contacts: EmergencyContact[];
  notes: string;
};

export function isEmergencyCardPayload(value: unknown): value is EmergencyCardPayload {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.content === "string" && Array.isArray(record.allergies);
}

export type WorkspaceSummary = {
  profile_id: string;
  name: string;
  care_status: "empty" | "active";
  care_status_label: string;
  key_needs: string[];
  last_updated_at: string | null;
  memory_count: number;
};

export const api = {
  createProfile: (name: string, _uid: string) =>
    request<{ profile_id: string; name: string }>("/profiles", {
      method: "POST",
      body: { name },
      auth: true,
    }),

  getProfileByUid: (_uid: string) =>
    request<{ profile_id: string; name: string } | null>("/profiles/mine", {
      auth: true,
    }),

  rememberText: (
    profileId: string,
    _uid: string,
    payload: string | RememberPayload,
    idempotencyKey?: string,
  ) => {
    const body = typeof payload === "string" ? { text: payload } : payload;
    return request(`/profiles/${profileId}/remember`, { body, auth: true, idempotencyKey });
  },

  listMemories: (profileId: string, _uid: string) =>
    request<{ items: CareMemory[] }>(`/profiles/${profileId}/memories`, { auth: true }),

  updateMemory: (profileId: string, _uid: string, memoryId: string, payload: RememberPayload) =>
    request(`/profiles/${profileId}/memories/${memoryId}`, {
      method: "PUT",
      body: payload,
      auth: true,
    }),

  getWorkspace: (profileId: string, _uid: string) =>
    request<WorkspaceSummary>(`/profiles/${profileId}/workspace`, { auth: true }),

  updateProfileName: (profileId: string, _uid: string, name: string) =>
    request<{ profile_id: string; name: string }>(`/profiles/${profileId}`, {
      method: "PATCH",
      body: { name },
      auth: true,
    }),

  /** Upload a recorded audio file URI and get back the Whisper transcript. */
  transcribeVoice: async (
    profileId: string,
    _uid: string,
    fileUri: string,
    fileName: string = "recording.m4a",
    mimeType: string = "audio/m4a",
    signal?: AbortSignal,
  ) =>
    uploadFile<{ text: string }>(
      `/profiles/${profileId}/transcribe`,
      fileUri,
      "audio",
      fileName,
      mimeType,
      await getIdToken(),
      undefined,
      120_000,
      signal,
    ),

  getHandover: (profileId: string, _uid: string, refresh = false) =>
    request<HandoverPayload>(
      `/profiles/${profileId}/handover${refresh ? "?refresh=true" : ""}`,
      { auth: true },
    ),

  chat: (profileId: string, _uid: string, question: string, signal?: AbortSignal) =>
    request<ChatAnswer>(`/profiles/${profileId}/chat`, {
      body: { question },
      auth: true,
      signal,
    }),

  chatSuggestions: (profileId: string, _uid: string) =>
    request<{ suggestions: string[] }>(`/profiles/${profileId}/chat/suggestions`, { auth: true }),

  getEmergency: (profileId: string, _uid: string) =>
    request<EmergencyCardPayload>(`/profiles/${profileId}/emergency`, { auth: true }),

  setEmergency: (profileId: string, _uid: string, card: EmergencyCardWrite) =>
    request<EmergencyCardPayload>(`/profiles/${profileId}/emergency`, {
      method: "PUT",
      body: card,
      auth: true,
    }),

  createLink: (profileId: string, _uid: string) =>
    request<CaregiverLink>(
      `/profiles/${profileId}/links`,
      { method: "POST", auth: true },
    ),

  listLinks: (profileId: string, _uid: string) =>
    request<CaregiverLink[]>(
      `/profiles/${profileId}/links`,
      { auth: true },
    ),

  revokeLink: (profileId: string, _uid: string, linkId: string) =>
    request(`/profiles/${profileId}/links/${linkId}`, { method: "DELETE", auth: true }),

  caregiverSession: (token: string, caregiverName: string) =>
    request<{ ok: string; caregiver_name: string; session_token: string }>(
      "/caregiver/session",
      {
        body: { caregiver_name: caregiverName },
        token,
      },
    ),

  caregiverHandover: (token: string, session: string, refresh = false) =>
    request<HandoverPayload>(`/caregiver/handover${refresh ? "?refresh=true" : ""}`, {
      token,
      session,
    }),

  caregiverChat: (token: string, session: string, question: string, signal?: AbortSignal) =>
    request<ChatAnswer>("/caregiver/chat", { body: { question }, token, session, signal }),

  caregiverChatSuggestions: (token: string, session: string) =>
    request<{ suggestions: string[] }>("/caregiver/chat/suggestions", { token, session }),

  caregiverEmergency: (token: string, session: string) =>
    request<EmergencyCardPayload>("/caregiver/emergency", { token, session }),

  /**
   * Upload a PDF or image for OCR only. Does not save to care memory.
   */
  extractMedicalRecord: async (
    profileId: string,
    _uid: string,
    fileUri: string,
    fileName: string,
    mimeType: string,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal,
  ) =>
    uploadFile<{ text: string; filename: string; ocr_chars: number; message: string }>(
      `/profiles/${profileId}/upload/extract`,
      fileUri,
      "file",
      fileName,
      mimeType,
      await getIdToken(),
      onProgress,
      120_000,
      signal,
    ),

  /**
   * Legacy: OCR then save immediately. Prefer extractMedicalRecord + rememberText.
   */
  uploadMedicalRecord: async (
    profileId: string,
    _uid: string,
    fileUri: string,
    fileName: string,
    mimeType: string,
    idempotencyKey?: string,
  ) =>
    uploadFile<{ ok: boolean; message: string; ocr_chars: number; replayed?: boolean }>(
      `/profiles/${profileId}/upload`,
      fileUri,
      "file",
      fileName,
      mimeType,
      await getIdToken(),
      undefined,
      120_000,
      undefined,
      idempotencyKey,
    ),

  /** Get history of uploaded files */
  getUploads: async (profileId: string, _uid: string) =>
    request<UploadHistoryRecord[]>(`/profiles/${profileId}/uploads`, { auth: true }),

  /** Get details of a specific uploaded file */
  getUpload: async (profileId: string, uploadId: string, _uid: string) =>
    request<UploadDetailsRecord>(`/profiles/${profileId}/uploads/${uploadId}`, { auth: true }),
};
