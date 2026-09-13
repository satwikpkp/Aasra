/**
 * Medical record upload — OCR extract, then parent review before save.
 */
import Ionicons from "@/components/Ionicons";
import * as DocumentPicker from "expo-document-picker";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View, TouchableOpacity } from "react-native";
import { Card } from "@/components/ui/Card";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { Screen } from "@/components/ui/Screen";
import { TextField } from "@/components/ui/TextField";
import { MEMORY_CATEGORIES } from "@/constants/memory";
import { useSession } from "@/context/SessionContext";
import { api, createIdempotencyKey, type MemoryCategory, type UploadHistoryRecord, type UploadDetailsRecord } from "@/services/api";
import { colors, radius, spacing, typography } from "@/constants/theme";

const ACCEPTED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
];

const MAX_MB = 20;

type PickedFile = { name: string; uri: string; mimeType: string; size: number };

type UploadState =
  | { status: "idle" }
  | { status: "picked"; file: PickedFile }
  | { status: "uploading"; file: PickedFile; percent: number }
  | { status: "extracting"; file: PickedFile }
  | {
      status: "review";
      file: PickedFile;
      text: string;
      message: string;
      chars: number;
      category: MemoryCategory;
      source: string;
      verifiedBy: string;
    }
  | { status: "saving"; file: PickedFile; text: string }
  | { status: "success"; message: string }
  | { status: "error"; message: string; file?: PickedFile; text?: string };

export default function UploadScreen() {
  const { profileId, firebaseUser } = useSession();
  const [state, setState] = useState<UploadState>({ status: "idle" });
  const [history, setHistory] = useState<UploadHistoryRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [viewingUpload, setViewingUpload] = useState<string | null>(null);
  const [uploadDetails, setUploadDetails] = useState<UploadDetailsRecord | null>(null);
  const extractAbortRef = useRef<AbortController | null>(null);
  const saveKeyRef = useRef<string | null>(null);

  const viewHistoryRecord = async (uploadId: string) => {
    if (!profileId || !firebaseUser) return;
    setViewingUpload(uploadId);
    setUploadDetails(null);
    try {
      const record = await api.getUpload(profileId, uploadId, firebaseUser.uid);
      setUploadDetails(record);
    } catch {
      setViewingUpload(null);
    }
  };

  const fetchHistory = useCallback(async () => {
    if (!profileId || !firebaseUser) return;
    setLoadingHistory(true);
    try {
      const records = await api.getUploads(profileId, firebaseUser.uid);
      setHistory(records);
    } catch {
      // ignore
    } finally {
      setLoadingHistory(false);
    }
  }, [profileId, firebaseUser]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ACCEPTED_MIME_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      const mimeType = asset.mimeType ?? "application/octet-stream";
      const sizeBytes = asset.size ?? 0;

      if (!ACCEPTED_MIME_TYPES.includes(mimeType) && !asset.name.toLowerCase().endsWith(".pdf")) {
        setState({
          status: "error",
          message: `Unsupported file type (${mimeType}). Please upload a PDF or image.`,
        });
        return;
      }

      if (sizeBytes > MAX_MB * 1024 * 1024) {
        setState({
          status: "error",
          message: `File is too large (${(sizeBytes / 1024 / 1024).toFixed(1)} MB). Maximum is ${MAX_MB} MB.`,
        });
        return;
      }

      setState({
        status: "picked",
        file: { name: asset.name, uri: asset.uri, mimeType, size: sizeBytes },
      });
    } catch {
      setState({ status: "error", message: "Could not open file picker. Please try again." });
    }
  };

  const extract = async (file: PickedFile) => {
    if (!profileId || !firebaseUser) {
      setState({ status: "error", message: "Not signed in. Please sign in and try again.", file });
      return;
    }

    extractAbortRef.current?.abort();
    const controller = new AbortController();
    extractAbortRef.current = controller;
    setState({ status: "uploading", file, percent: 0 });
    try {
      const res = await api.extractMedicalRecord(
        profileId,
        firebaseUser.uid,
        file.uri,
        file.name,
        file.mimeType,
        (percent) => setState({ status: "uploading", file, percent }),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setState({
        status: "review",
        file,
        text: res.text,
        message: res.message,
        chars: res.ocr_chars,
        category: "note",
        source: `OCR: ${file.name}`,
        verifiedBy: "",
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        setState({ status: "picked", file });
        return;
      }
      setState({
        status: "error",
        file,
        message: err instanceof Error ? err.message : "Could not extract text. Please try again.",
      });
    }
  };

  const saveReviewed = async () => {
    if (state.status !== "review") return;
    const text = state.text.trim();
    if (!text) {
      setState({ ...state, message: "Correct or enter the extracted text before saving." });
      return;
    }
    if (!profileId || !firebaseUser) return;

    const draft = state;
    if (!saveKeyRef.current) saveKeyRef.current = createIdempotencyKey();
    setState({ status: "saving", file: state.file, text });
    try {
      await api.rememberText(profileId, firebaseUser.uid, {
        text,
        category: draft.category,
        source: draft.source.trim() || `OCR: ${draft.file.name}`,
        verified_by: draft.verifiedBy.trim() || undefined,
      }, saveKeyRef.current);
      saveKeyRef.current = null;
      setState({
        status: "success",
        message: "Reviewed text saved as a care fact. OCR output was not saved until you confirmed it.",
      });
      void fetchHistory();
    } catch (err: unknown) {
      setState({
        ...draft,
        status: "review",
        message: err instanceof Error ? err.message : "Save failed. Your reviewed text is still here.",
      });
    }
  };

  const reset = () => {
    extractAbortRef.current?.abort();
    extractAbortRef.current = null;
    saveKeyRef.current = null;
    setState({ status: "idle" });
  };

  const cancelExtract = () => {
    extractAbortRef.current?.abort();
    extractAbortRef.current = null;
  };

  if (viewingUpload) {
    return (
      <Screen navTitle="Medical records" navSubtitle="Upload details">
        <Card padding="lg" style={styles.reviewCard}>
          <Text style={styles.title}>Upload Details</Text>
          {!uploadDetails ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <>
              <Text style={styles.historyName}>{uploadDetails.filename}</Text>
              <Text style={styles.historySub}>
                {new Date(uploadDetails.created_at).toLocaleString()} • {uploadDetails.content_type.split("/").pop()?.toUpperCase() || "FILE"} • {uploadDetails.extracted_chars} chars extracted
              </Text>
              <View style={styles.divider} />
              <Text style={styles.subtitle}>Extracted text</Text>
              <Text style={styles.detailText}>{uploadDetails.text || "No text available."}</Text>
              <PrimaryButton label="Close" onPress={() => setViewingUpload(null)} />
            </>
          )}
        </Card>
      </Screen>
    );
  }

  return (
    <Screen navTitle="Medical records" navSubtitle="Extract, review, then save">
      {(state.status === "idle" || (state.status === "error" && !state.file)) && (
        <Card style={styles.dropzone} soft padding="lg">
          <View style={styles.iconWrap}>
            <Ionicons name="cloud-upload-outline" size={32} color={colors.primary} />
          </View>
          <Text style={styles.title}>Upload a document</Text>
          <Text style={styles.subtitle}>
            PDF or image (JPEG, PNG, WebP, HEIC) — up to 20 MB.{"\n"}
            Text is extracted for you to review. Nothing is saved until you confirm.
          </Text>
          {state.status === "error" ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.errorText}>{state.message}</Text>
            </View>
          ) : null}
          <PrimaryButton
            label="Choose file"
            onPress={() => void pickFile()}
            icon={<Ionicons name="document-outline" size={18} color={colors.white} />}
          />
        </Card>
      )}

      {(state.status === "picked" || (state.status === "error" && state.file && !state.text)) && (
        <Card soft padding="lg" style={styles.pickedCard}>
          <FileRow
            name={state.file?.name ?? ""}
            size={state.file?.size ?? 0}
          />
          {state.status === "error" ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.errorText}>{state.message}</Text>
            </View>
          ) : null}
          <View style={styles.actionRow}>
            <SecondaryButton
              label="Change file"
              compact
              onPress={() => void pickFile()}
              icon={<Ionicons name="refresh-outline" size={16} color={colors.text} />}
            />
            <PrimaryButton
              label="Extract text"
              onPress={() => state.file && void extract(state.file)}
              icon={<Ionicons name="scan-outline" size={18} color={colors.white} />}
            />
          </View>
        </Card>
      )}

      {(state.status === "uploading" || state.status === "extracting") && (
        <Card soft padding="lg" style={styles.statusCard}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.statusTitle}>
            {state.status === "uploading" ? `Uploading… ${state.percent}%` : "Extracting text…"}
          </Text>
          {state.status === "uploading" ? (
            <View style={styles.progressTrack} accessibilityLabel={`Upload ${state.percent} percent`}>
              <View style={[styles.progressFill, { width: `${state.percent}%` }]} />
            </View>
          ) : null}
          <Text style={styles.statusSub}>
            OCR is running. Extracted text will appear for review — it is not saved yet.
          </Text>
          <SecondaryButton label="Cancel" compact onPress={cancelExtract} />
        </Card>
      )}

      {(state.status === "review" || state.status === "saving") && (
        <Card padding="lg" style={styles.reviewCard}>
          <Text style={styles.title}>Review extracted text</Text>
          <Text style={styles.subtitle}>
            {state.status === "review"
              ? state.message
              : "Saving the text you reviewed. This becomes a saved fact only after it succeeds."}
          </Text>
          {state.status === "review" ? (
            <>
              <ChipGroup
                items={MEMORY_CATEGORIES}
                selectedKey={state.category}
                onSelect={(key) => setState({ ...state, category: key as MemoryCategory })}
              />
              <TextField
                label="Extracted text"
                value={state.text}
                onChangeText={(text) => setState({ ...state, text })}
                multiline
                style={styles.textArea}
              />
              <TextField
                label="Source"
                value={state.source}
                onChangeText={(source) => setState({ ...state, source })}
              />
              <TextField
                label="Verified by"
                value={state.verifiedBy}
                onChangeText={(verifiedBy) => setState({ ...state, verifiedBy })}
                placeholder="Leave blank until a person confirms this"
              />
              <View style={styles.actionRow}>
                <SecondaryButton label="Discard" compact onPress={reset} />
                <PrimaryButton
                  label="Save reviewed fact"
                  onPress={() => void saveReviewed()}
                  icon={<Ionicons name="checkmark-outline" size={18} color={colors.white} />}
                />
              </View>
            </>
          ) : (
            <>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.savingText}>{state.text}</Text>
            </>
          )}
        </Card>
      )}

      {state.status === "success" && (
        <Card padding="lg" style={styles.successCard}>
          <View style={styles.successIconWrap}>
            <Ionicons name="checkmark-circle-outline" size={36} color={colors.success} />
          </View>
          <Text style={styles.successTitle}>Saved after review</Text>
          <Text style={styles.successSub}>{state.message}</Text>
          <SecondaryButton
            label="Upload another"
            onPress={reset}
            icon={<Ionicons name="add-outline" size={18} color={colors.text} />}
          />
        </Card>
      )}

      <View style={styles.historySection}>
        <Text style={styles.historyTitle}>Upload history</Text>
        {loadingHistory && history.length === 0 ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : history.length === 0 ? (
          <Text style={styles.historyEmpty}>No documents uploaded yet.</Text>
        ) : (
          history.map((record) => (
            <TouchableOpacity key={record.upload_id} onPress={() => void viewHistoryRecord(record.upload_id)}>
              <Card soft padding="md" style={styles.historyCard}>
                <View style={styles.historyRow}>
                  <Ionicons name="document-text-outline" size={24} color={colors.primary} />
                  <View style={styles.historyInfo}>
                    <Text style={styles.historyName} numberOfLines={1}>{record.filename}</Text>
                    <Text style={styles.historySub}>
                      {new Date(record.created_at).toLocaleDateString()} • {record.content_type.split("/").pop()?.toUpperCase() || "FILE"} • {record.extracted_chars} chars extracted
                    </Text>
                  </View>
                </View>
              </Card>
            </TouchableOpacity>
          ))
        )}
      </View>
    </Screen>
  );
}

function FileRow({ name, size }: { name: string; size: number }) {
  return (
    <View style={styles.fileRow}>
      <View style={styles.fileIconWrap}>
        <Ionicons name="document-text-outline" size={28} color={colors.primary} />
      </View>
      <View style={styles.fileInfo}>
        <Text style={styles.fileName} numberOfLines={2}>{name}</Text>
        <Text style={styles.fileSize}>
          {size > 0 ? `${(size / 1024).toFixed(0)} KB` : "Size unknown"}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dropzone: { alignItems: "center", gap: spacing.md },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: radius.xl,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { ...typography.h3, color: colors.text },
  subtitle: { ...typography.bodySmall, color: colors.textSecondary, textAlign: "center" },
  errorBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
    backgroundColor: colors.dangerLight,
    borderRadius: radius.md,
    padding: spacing.sm,
    width: "100%",
  },
  errorText: { ...typography.bodySmall, color: colors.danger, flex: 1 },
  pickedCard: { gap: spacing.md },
  fileRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  fileIconWrap: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  fileInfo: { flex: 1, gap: 4 },
  fileName: { ...typography.body, color: colors.text, fontWeight: "600" },
  fileSize: { ...typography.caption, color: colors.textSecondary },
  actionRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  statusCard: { alignItems: "center", gap: spacing.md },
  statusTitle: { ...typography.h3, color: colors.text },
  statusSub: { ...typography.bodySmall, color: colors.textSecondary, textAlign: "center" },
  progressTrack: {
    width: "100%",
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryLight,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
  },
  reviewCard: { gap: spacing.md },
  textArea: { minHeight: 160, textAlignVertical: "top", paddingTop: spacing.md },
  savingText: { ...typography.bodySmall, color: colors.textSecondary },
  successCard: { alignItems: "center", gap: spacing.md, backgroundColor: colors.successLight },
  successIconWrap: {
    width: 72,
    height: 72,
    borderRadius: radius.xl,
    backgroundColor: colors.successLight,
    alignItems: "center",
    justifyContent: "center",
  },
  successTitle: { ...typography.h3, color: colors.success },
  successSub: { ...typography.bodySmall, color: colors.textSecondary, textAlign: "center" },
  historySection: { marginTop: spacing.xl, gap: spacing.md },
  historyTitle: { ...typography.h3, color: colors.text },
  historyEmpty: { ...typography.bodySmall, color: colors.textSecondary },
  historyCard: { gap: spacing.sm },
  historyRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  historyInfo: { flex: 1, gap: 2 },
  historyName: { ...typography.body, color: colors.text, fontWeight: "600" },
  historySub: { ...typography.caption, color: colors.textSecondary },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.md },
  detailText: { ...typography.body, color: colors.text },
});
