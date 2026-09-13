import Ionicons from "@/components/Ionicons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { ProfileSummary } from "@/components/ProfileSummary";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { Badge } from "@/components/ui/Badge";
import { Callout } from "@/components/ui/Callout";
import { Card } from "@/components/ui/Card";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { Screen } from "@/components/ui/Screen";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { TextField } from "@/components/ui/TextField";
import { MEMORY_CATEGORIES, categoryLabel } from "@/constants/memory";
import { colors, radius, spacing, typography } from "@/constants/theme";
import { useSession } from "@/context/SessionContext";
import {
  api,
  createIdempotencyKey,
  type CareMemory,
  type MemoryCategory,
  type RememberPayload,
  type WorkspaceSummary,
} from "@/services/api";

const INPUT_MODES = [
  { key: "text", label: "Text" },
  { key: "voice", label: "Voice" },
];

const FILTERS = [{ key: "all", label: "All" }, ...MEMORY_CATEGORIES];
const SORTS = [
  { key: "recent", label: "Recent" },
  { key: "important", label: "Important" },
];

type EditorState = {
  memoryId: string | null;
  text: string;
  category: MemoryCategory;
  source: string;
  verifiedBy: string;
  important: boolean;
};

const EMPTY_EDITOR: EditorState = {
  memoryId: null,
  text: "",
  category: "note",
  source: "",
  verifiedBy: "",
  important: false,
};

export default function MemoryScreen() {
  const { profileId, profileName, firebaseUser, setProfile } = useSession();
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [memories, setMemories] = useState<CareMemory[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortKey, setSortKey] = useState("recent");
  const [inputMode, setInputMode] = useState("text");
  const [editor, setEditor] = useState<EditorState>(EMPTY_EDITOR);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(profileName);
  const saveKeyRef = useRef<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!profileId || !firebaseUser) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [summary, list] = await Promise.all([
        api.getWorkspace(profileId, firebaseUser.uid),
        api.listMemories(profileId, firebaseUser.uid),
      ]);
      setWorkspace(summary);
      setMemories(list.items);
      setDraftName(summary.name);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load care memory.");
    } finally {
      setLoading(false);
    }
  }, [profileId, firebaseUser]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const visibleMemories = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = memories.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (!needle) return true;
      const haystack = [item.text, item.source ?? "", item.verified_by ?? "", item.category]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortKey === "important") {
        if (a.important !== b.important) return a.important ? -1 : 1;
      }
      const aTime = a.updated_at || a.created_at || "";
      const bTime = b.updated_at || b.created_at || "";
      return bTime.localeCompare(aTime);
    });
    return sorted;
  }, [memories, query, categoryFilter, sortKey]);

  const saveMemory = async () => {
    const text = editor.text.trim();
    if (!text) {
      setFieldError("Enter the care fact before saving.");
      return;
    }
    if (!profileId || !firebaseUser || saving) return;
    setSaving(true);
    setSaveError(null);
    setFieldError(null);
    const payload: RememberPayload = {
      text,
      category: editor.category,
      source: editor.source.trim() || undefined,
      verified_by: editor.verifiedBy.trim() || undefined,
      important: editor.important,
    };
    try {
      if (editor.memoryId) {
        await api.updateMemory(profileId, firebaseUser.uid, editor.memoryId, payload);
      } else {
        if (!saveKeyRef.current) saveKeyRef.current = createIdempotencyKey();
        await api.rememberText(profileId, firebaseUser.uid, payload, saveKeyRef.current);
      }
      saveKeyRef.current = null;
      setEditor(EMPTY_EDITOR);
      setInputMode("text");
      await loadWorkspace();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Save failed. Your draft is still here.");
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: CareMemory) => {
    setInputMode("text");
    setEditor({
      memoryId: item.memory_id || null,
      text: item.text,
      category: item.category,
      source: item.source ?? "",
      verifiedBy: item.verified_by ?? "",
      important: item.important,
    });
    setSaveError(null);
    setFieldError(null);
    saveKeyRef.current = null;
  };

  const renameProfile = async () => {
    const name = draftName.trim();
    if (!name || !profileId || !firebaseUser) return;
    setRenaming(true);
    try {
      const updated = await api.updateProfileName(profileId, firebaseUser.uid, name);
      setProfile(updated.profile_id, updated.name);
      await loadWorkspace();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not rename the profile.");
    } finally {
      setRenaming(false);
    }
  };

  return (
    <Screen navTitle="Care workspace" navSubtitle={profileName || "Saved facts for caregivers"}>
      {loading ? <LoadingState /> : null}
      {loadError ? (
        <Card padding="md" style={styles.block}>
          <Text style={styles.error}>{loadError}</Text>
          <SecondaryButton label="Retry" onPress={() => void loadWorkspace()} />
        </Card>
      ) : null}
      {workspace ? <ProfileSummary summary={workspace} /> : null}

      <Card padding="md" style={styles.block}>
        <TextField
          label="Profile name"
          value={draftName}
          onChangeText={setDraftName}
          placeholder="Child or dependent name"
          accessibilityLabel="Care profile name"
        />
        <SecondaryButton
          label={renaming ? "Saving name…" : "Save name"}
          onPress={() => void renameProfile()}
          disabled={renaming || !draftName.trim() || draftName.trim() === profileName}
        />
      </Card>

      <Callout
        icon="shield-checkmark-outline"
        message="Saved facts are what you entered. The shift handover is an AI-generated summary of those facts — not a new source of truth."
      />

      <TextField
        label="Search memories"
        value={query}
        onChangeText={setQuery}
        placeholder="Inhaler, allergy, bedtime…"
        accessibilityLabel="Search care memories"
      />
      <ChipGroup items={FILTERS} selectedKey={categoryFilter} onSelect={setCategoryFilter} />
      <ChipGroup items={SORTS} selectedKey={sortKey} onSelect={setSortKey} />

      {!loading && memories.length === 0 ? (
        <EmptyState message="No saved facts yet. Add what a caregiver should know before a shift." />
      ) : null}
      {!loading && memories.length > 0 && visibleMemories.length === 0 ? (
        <EmptyState message="No memories match that search or category. Clear filters to see everything." />
      ) : null}

      {visibleMemories.map((item) => (
        <Pressable
          key={item.memory_id || item.text}
          onPress={() => startEdit(item)}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${categoryLabel(item.category)} memory`}
        >
          <Card padding="md" style={styles.memoryCard}>
            <View style={styles.memoryHeader}>
              <Badge label={categoryLabel(item.category)} tone="primary" />
              <Badge label="Saved fact" tone="muted" />
              {item.important ? <Badge label="Important" tone="warning" /> : null}
            </View>
            <Text style={styles.memoryText}>{item.text}</Text>
            <Text style={styles.memoryMeta}>
              {item.source ? `Source: ${item.source}` : "Source not recorded"}
              {item.verified_by ? ` · Verified by ${item.verified_by}` : " · Not verified"}
            </Text>
          </Card>
        </Pressable>
      ))}

      <Card style={styles.editor} padding="md">
        <Text style={styles.editorTitle}>
          {editor.memoryId ? "Edit saved fact" : "Add a saved fact"}
        </Text>
        <ChipGroup items={INPUT_MODES} selectedKey={inputMode} onSelect={setInputMode} />

        {inputMode === "voice" && !editor.memoryId && profileId && firebaseUser ? (
          <VoiceRecorder
            profileId={profileId}
            firebaseUid={firebaseUser.uid}
            rememberExtras={{
              category: editor.category,
              source: editor.source.trim() || "Voice transcription (review Whisper text first)",
              verified_by: editor.verifiedBy.trim() || undefined,
              important: editor.important,
            }}
            onSaved={() => {
              setEditor(EMPTY_EDITOR);
              void loadWorkspace();
            }}
          />
        ) : (
          <>
            <Text style={styles.label}>Category</Text>
            <ChipGroup
              items={MEMORY_CATEGORIES}
              selectedKey={editor.category}
              onSelect={(key) =>
                setEditor((current) => ({ ...current, category: key as MemoryCategory }))
              }
            />
            <TextField
              label="Care fact"
              value={editor.text}
              onChangeText={(value) => {
                setEditor((current) => ({ ...current, text: value }));
                if (fieldError) setFieldError(null);
              }}
              placeholder="Takes inhaler at 2pm daily…"
              multiline
              style={styles.textArea}
              error={fieldError ?? undefined}
              hint="Write the fact as you want a caregiver to read it. This is not a medical diagnosis."
            />
            <TextField
              label="Source"
              value={editor.source}
              onChangeText={(value) => setEditor((current) => ({ ...current, source: value }))}
              placeholder="Parent, school note, pharmacy label…"
            />
            <TextField
              label="Verified by"
              value={editor.verifiedBy}
              onChangeText={(value) => setEditor((current) => ({ ...current, verifiedBy: value }))}
              placeholder="Optional — who confirmed this"
            />
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Mark as important</Text>
              <Switch
                value={editor.important}
                onValueChange={(value) => setEditor((current) => ({ ...current, important: value }))}
                trackColor={{ false: colors.border, true: colors.primaryMuted }}
                thumbColor={editor.important ? colors.primary : colors.white}
                accessibilityLabel="Mark memory as important"
              />
            </View>
            {saveError ? <Text style={styles.error}>{saveError}</Text> : null}
            <PrimaryButton
              label={
                saving
                  ? "Saving…"
                  : editor.memoryId
                    ? "Update saved fact"
                    : "Save fact"
              }
              onPress={() => void saveMemory()}
              loading={saving}
              icon={<Ionicons name="cloud-upload-outline" size={18} color={colors.white} />}
            />
            {editor.memoryId ? (
              <SecondaryButton
                label="Cancel edit"
                onPress={() => {
                  saveKeyRef.current = null;
                  setEditor(EMPTY_EDITOR);
                }}
              />
            ) : null}
          </>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: spacing.md, gap: spacing.md },
  editor: { marginTop: spacing.lg, gap: spacing.md },
  editorTitle: { ...typography.h3, color: colors.text },
  label: { ...typography.label, color: colors.text },
  textArea: { minHeight: 140, textAlignVertical: "top", paddingTop: spacing.md },
  error: { ...typography.bodySmall, color: colors.danger },
  memoryCard: { marginTop: spacing.sm, gap: spacing.sm },
  memoryHeader: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  memoryText: { ...typography.body, color: colors.text },
  memoryMeta: { ...typography.caption, color: colors.textSecondary },
  switchRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  switchLabel: { ...typography.body, color: colors.text },
});
