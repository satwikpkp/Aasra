/**
 * Emergency card — parent-facing, read-first.
 * Caregivers see exactly these parent-authored fields. No LLM.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@/components/Ionicons";
import { EmergencyCardView } from "@/components/EmergencyCardView";
import { Card } from "@/components/ui/Card";
import { LoadingState } from "@/components/ui/LoadingState";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { Screen } from "@/components/ui/Screen";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { TextField } from "@/components/ui/TextField";
import {
  cleanedDraft,
  criticalSnapshot,
  draftFromCard,
  emptyContact,
  emptyLine,
  hasFieldErrors,
  type EmergencyDraft,
  type FieldErrors,
  validateDraft,
} from "@/constants/emergency";
import { colors, spacing, touchTarget, typography } from "@/constants/theme";
import { useSession } from "@/context/SessionContext";
import { api, type EmergencyCardPayload } from "@/services/api";
import { PressableScale } from "@/components/ui/PressableScale";

type Mode = "viewing" | "editing" | "confirming";

const EMPTY_CARD: EmergencyCardPayload = {
  content: "",
  profile_name: "",
  display_name: "",
  conditions: [],
  allergies: [],
  medications: [],
  contacts: [],
  notes: "",
  verified_at: null,
  verification_status: "empty",
  missing_fields: ["name", "allergies", "medications", "contacts"],
  structured: false,
};

export default function EmergencyCardEditorScreen() {
  const { profileId, firebaseUser, profileName } = useSession();
  const [card, setCard] = useState<EmergencyCardPayload>(EMPTY_CARD);
  const [draft, setDraft] = useState<EmergencyDraft>(draftFromCard({ ...EMPTY_CARD, profile_name: profileName ?? "" }));
  const [mode, setMode] = useState<Mode>("viewing");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const load = useCallback(async () => {
    if (!profileId || !firebaseUser) {
      setLoading(false);
      setLoadError("Sign in to view the emergency card.");
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const payload = await api.getEmergency(profileId, firebaseUser.uid);
      const next = { ...payload, profile_name: payload.profile_name || profileName || "" };
      setCard(next);
      setDraft(draftFromCard(next));
      setMode("viewing");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load the emergency card.");
    } finally {
      setLoading(false);
    }
  }, [profileId, firebaseUser, profileName]);

  useEffect(() => {
    void load();
  }, [load]);

  const baseline = useMemo(() => draftFromCard(card), [card]);
  const dirty = criticalSnapshot(draft) !== criticalSnapshot(baseline) ||
    draft.display_name.trim() !== baseline.display_name.trim() ||
    draft.notes.trim() !== baseline.notes.trim();
  const replacingCritical = card.verification_status !== "empty" &&
    criticalSnapshot(draft) !== criticalSnapshot(baseline);

  const startEdit = () => {
    setDraft(draftFromCard(card));
    setFieldErrors({});
    setSaveError(null);
    setMode("editing");
  };

  const requestCancel = () => {
    if (dirty) {
      setSaveError("You have unsaved changes. Discard them, or save before leaving edit mode.");
      return;
    }
    setMode("viewing");
    setSaveError(null);
  };

  const discard = () => {
    setDraft(draftFromCard(card));
    setFieldErrors({});
    setSaveError(null);
    setMode("viewing");
  };

  const requestSave = () => {
    const errors = validateDraft(draft);
    setFieldErrors(errors);
    if (hasFieldErrors(errors)) {
      setSaveError("Fix the highlighted fields before saving.");
      return;
    }
    setSaveError(null);
    if (replacingCritical) {
      setMode("confirming");
      return;
    }
    void save();
  };

  const save = async () => {
    if (!profileId || !firebaseUser) return;
    const payload = cleanedDraft(draft);
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await api.setEmergency(profileId, firebaseUser.uid, payload);
      setCard(saved);
      setDraft(draftFromCard(saved));
      setMode("viewing");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save. Your draft is still here.");
      setMode("editing");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen navTitle="Emergency card" navSubtitle="Read first — edit only when you mean to">
      {loading ? (
        <LoadingState minHeight={120} />
      ) : loadError ? (
        <Card padding="md" style={styles.errorCard}>
          <Text style={styles.errorText}>{loadError}</Text>
          <SecondaryButton label="Try again" onPress={() => void load()} />
        </Card>
      ) : mode === "viewing" ? (
        <>
          <EmergencyCardView
            card={card}
            emptyMessage="No emergency card yet. Add name, allergies, medications, and contacts so caregivers can read them at a glance."
          />
          <View style={styles.buttonRow}>
            <PrimaryButton
              label={card.verification_status === "empty" ? "Write emergency card" : "Edit emergency card"}
              onPress={startEdit}
              icon={<Ionicons name="create-outline" size={18} color={colors.white} />}
            />
          </View>
        </>
      ) : (
        <>
          {mode === "confirming" ? (
            <Card padding="md" style={styles.confirmCard} accessibilityLabel="Confirm replacing critical emergency fields">
              <Text style={styles.confirmTitle}>Replace critical fields?</Text>
              <Text style={styles.confirmBody}>
                This will replace the allergies, medications, conditions, or contacts caregivers currently see.
                The previous values are not kept as a history.
              </Text>
              <View style={styles.buttonRow}>
                <SecondaryButton label="Back to editing" onPress={() => setMode("editing")} disabled={saving} />
                <PrimaryButton label={saving ? "Saving…" : "Confirm and save"} onPress={() => void save()} loading={saving} />
              </View>
            </Card>
          ) : null}

          <TextField
            label="Name"
            value={draft.display_name}
            onChangeText={(value) => setDraft((current) => ({ ...current, display_name: value }))}
            error={fieldErrors.display_name}
            editable={!saving && mode === "editing"}
          />

          <LineEditor
            title="Critical conditions"
            hint="Optional. Example: Asthma — keep inhaler accessible."
            items={draft.conditions}
            disabled={saving || mode === "confirming"}
            onChange={(items) => setDraft((current) => ({ ...current, conditions: items }))}
            onAdd={() => setDraft((current) => ({ ...current, conditions: [...current.conditions, emptyLine()] }))}
          />

          <LineEditor
            title="Allergies"
            hint="Required. Use None known if there are no allergies."
            items={draft.allergies}
            disabled={saving || mode === "confirming"}
            nameErrors={fieldErrors.allergyNames}
            groupError={fieldErrors.allergies}
            onChange={(items) => setDraft((current) => ({ ...current, allergies: items }))}
            onAdd={() => setDraft((current) => ({ ...current, allergies: [...current.allergies, emptyLine()] }))}
          />

          <LineEditor
            title="Medications"
            hint="Required. Use None known if there are no standing medications."
            items={draft.medications}
            disabled={saving || mode === "confirming"}
            nameErrors={fieldErrors.medicationNames}
            groupError={fieldErrors.medications}
            onChange={(items) => setDraft((current) => ({ ...current, medications: items }))}
            onAdd={() => setDraft((current) => ({ ...current, medications: [...current.medications, emptyLine()] }))}
          />

          <ContactEditor
            items={draft.contacts}
            disabled={saving || mode === "confirming"}
            phoneErrors={fieldErrors.phones}
            groupError={fieldErrors.contacts}
            onChange={(items) => setDraft((current) => ({ ...current, contacts: items }))}
            onAdd={() => setDraft((current) => ({ ...current, contacts: [...current.contacts, emptyContact()] }))}
          />

          <TextField
            label="Other notes"
            value={draft.notes}
            onChangeText={(value) => setDraft((current) => ({ ...current, notes: value }))}
            multiline
            editable={!saving && mode === "editing"}
            style={styles.notes}
            placeholder="Optional context caregivers should read. Do not write medical orders."
          />

          {saveError ? (
            <Card padding="md" style={styles.errorCard}>
              <Text style={styles.errorText}>{saveError}</Text>
              {dirty ? <SecondaryButton label="Discard unsaved changes" onPress={discard} /> : null}
            </Card>
          ) : null}

          {mode === "editing" ? (
            <View style={styles.buttonRow}>
              <SecondaryButton label="Cancel" onPress={requestCancel} disabled={saving} />
              <PrimaryButton label={saving ? "Saving…" : "Save card"} onPress={requestSave} loading={saving} />
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function LineEditor({
  title,
  hint,
  items,
  disabled,
  nameErrors,
  groupError,
  onChange,
  onAdd,
}: {
  title: string;
  hint: string;
  items: { name: string; detail: string }[];
  disabled: boolean;
  nameErrors?: Record<number, string>;
  groupError?: string;
  onChange: (items: { name: string; detail: string }[]) => void;
  onAdd: () => void;
}) {
  return (
    <View style={styles.editorBlock}>
      <Text style={styles.blockTitle}>{title}</Text>
      <Text style={styles.hint}>{hint}</Text>
      {groupError ? <Text style={styles.groupError}>{groupError}</Text> : null}
      {items.map((item, index) => (
        <Card key={`line-${index}`} padding="md" style={styles.rowCard}>
          <TextField
            label="Name"
            value={item.name}
            error={nameErrors?.[index]}
            editable={!disabled}
            onChangeText={(value) => {
              const next = [...items];
              next[index] = { ...item, name: value };
              onChange(next);
            }}
          />
          <TextField
            label="Detail (optional)"
            value={item.detail}
            editable={!disabled}
            onChangeText={(value) => {
              const next = [...items];
              next[index] = { ...item, detail: value };
              onChange(next);
            }}
          />
          <PressableScale
            onPress={() => onChange(items.filter((_, row) => row !== index))}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${title} row ${index + 1}`}
            style={styles.removeBtn}
          >
            <Text style={styles.removeLabel}>Remove</Text>
          </PressableScale>
        </Card>
      ))}
      <SecondaryButton label={`Add ${title.toLowerCase()}`} onPress={onAdd} disabled={disabled} compact />
    </View>
  );
}

function ContactEditor({
  items,
  disabled,
  phoneErrors,
  groupError,
  onChange,
  onAdd,
}: {
  items: { name: string; phone: string; relationship: string }[];
  disabled: boolean;
  phoneErrors?: Record<number, string>;
  groupError?: string;
  onChange: (items: { name: string; phone: string; relationship: string }[]) => void;
  onAdd: () => void;
}) {
  return (
    <View style={styles.editorBlock}>
      <Text style={styles.blockTitle}>Emergency contacts</Text>
      <Text style={styles.hint}>Required. Include a phone number with at least 7 digits.</Text>
      {groupError ? <Text style={styles.groupError}>{groupError}</Text> : null}
      {items.map((item, index) => (
        <Card key={`contact-${index}`} padding="md" style={styles.rowCard}>
          <TextField
            label="Name"
            value={item.name}
            editable={!disabled}
            onChangeText={(value) => {
              const next = [...items];
              next[index] = { ...item, name: value };
              onChange(next);
            }}
          />
          <TextField
            label="Relationship (optional)"
            value={item.relationship}
            editable={!disabled}
            onChangeText={(value) => {
              const next = [...items];
              next[index] = { ...item, relationship: value };
              onChange(next);
            }}
          />
          <TextField
            label="Phone"
            value={item.phone}
            keyboardType="phone-pad"
            error={phoneErrors?.[index]}
            editable={!disabled}
            onChangeText={(value) => {
              const next = [...items];
              next[index] = { ...item, phone: value };
              onChange(next);
            }}
          />
          <PressableScale
            onPress={() => onChange(items.filter((_, row) => row !== index))}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`Remove contact row ${index + 1}`}
            style={styles.removeBtn}
          >
            <Text style={styles.removeLabel}>Remove</Text>
          </PressableScale>
        </Card>
      ))}
      <SecondaryButton label="Add contact" onPress={onAdd} disabled={disabled} compact />
    </View>
  );
}

const styles = StyleSheet.create({
  errorCard: { backgroundColor: colors.dangerLight, gap: spacing.md, marginBottom: spacing.md },
  errorText: { ...typography.body, color: colors.danger },
  confirmCard: { backgroundColor: colors.warningLight, gap: spacing.md, marginBottom: spacing.md },
  confirmTitle: { ...typography.h3, color: colors.text },
  confirmBody: { ...typography.bodySmall, color: colors.textSecondary },
  buttonRow: { gap: spacing.sm, marginTop: spacing.md },
  editorBlock: { gap: spacing.sm, marginTop: spacing.lg },
  blockTitle: { ...typography.h3, color: colors.text },
  hint: { ...typography.caption, color: colors.textSecondary },
  groupError: { ...typography.caption, color: colors.danger },
  rowCard: { gap: spacing.sm },
  notes: { minHeight: 96, textAlignVertical: "top" },
  removeBtn: {
    minHeight: touchTarget,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  removeLabel: { ...typography.label, color: colors.danger },
});
