import type { EmergencyCardPayload, EmergencyContact, EmergencyLine } from "@/services/api";

export const EMERGENCY_STALE_DAYS = 90;

export const SAFETY_COPY =
  "This card is parent-authored care information. It is not a substitute for calling emergency services.";

const PHONE_ALLOWED = /^[+]?[\d\s().-]{7,32}$/;

export type EmergencyDraft = {
  display_name: string;
  conditions: EmergencyLine[];
  allergies: EmergencyLine[];
  medications: EmergencyLine[];
  contacts: EmergencyContact[];
  notes: string;
};

export function emptyLine(): EmergencyLine {
  return { name: "", detail: "" };
}

export function emptyContact(): EmergencyContact {
  return { name: "", phone: "", relationship: "" };
}

export function draftFromCard(card: EmergencyCardPayload): EmergencyDraft {
  return {
    display_name: card.display_name || card.profile_name || "",
    conditions: card.conditions.length ? card.conditions.map(cloneLine) : [],
    allergies: card.allergies.length ? card.allergies.map(cloneLine) : [emptyLine()],
    medications: card.medications.length ? card.medications.map(cloneLine) : [emptyLine()],
    contacts: card.contacts.length ? card.contacts.map(cloneContact) : [emptyContact()],
    notes: card.structured ? card.notes : card.content,
  };
}

function cloneLine(item: EmergencyLine): EmergencyLine {
  return { name: item.name, detail: item.detail ?? "" };
}

function cloneContact(item: EmergencyContact): EmergencyContact {
  return {
    name: item.name,
    phone: item.phone,
    relationship: item.relationship ?? "",
  };
}

export function isValidPhone(value: string): boolean {
  const stripped = value.trim();
  if (!PHONE_ALLOWED.test(stripped)) return false;
  return (stripped.match(/\d/g) ?? []).length >= 7;
}

export function cleanedDraft(draft: EmergencyDraft): EmergencyDraft {
  return {
    display_name: draft.display_name.trim(),
    conditions: draft.conditions.map(trimLine).filter((item) => item.name),
    allergies: draft.allergies.map(trimLine).filter((item) => item.name),
    medications: draft.medications.map(trimLine).filter((item) => item.name),
    contacts: draft.contacts
      .map((item) => ({
        name: item.name.trim(),
        phone: item.phone.trim(),
        relationship: item.relationship.trim(),
      }))
      .filter((item) => item.name || item.phone),
    notes: draft.notes.trim(),
  };
}

function trimLine(item: EmergencyLine): EmergencyLine {
  return { name: item.name.trim(), detail: (item.detail ?? "").trim() };
}

export type FieldErrors = {
  display_name?: string;
  allergies?: string;
  medications?: string;
  contacts?: string;
  phones?: Record<number, string>;
  allergyNames?: Record<number, string>;
  medicationNames?: Record<number, string>;
};

export function validateDraft(draft: EmergencyDraft): FieldErrors {
  const cleaned = cleanedDraft(draft);
  const errors: FieldErrors = { phones: {}, allergyNames: {}, medicationNames: {} };
  if (!cleaned.display_name) {
    errors.display_name = "Name is required.";
  }
  if (!cleaned.allergies.length) {
    errors.allergies = "Add at least one allergy entry, or write None known.";
  }
  draft.allergies.forEach((item, index) => {
    if (item.name.trim() || item.detail.trim()) {
      if (!item.name.trim()) errors.allergyNames![index] = "Allergy name is required.";
    }
  });
  if (!cleaned.medications.length) {
    errors.medications = "Add at least one medication entry, or write None known.";
  }
  draft.medications.forEach((item, index) => {
    if (item.name.trim() || item.detail.trim()) {
      if (!item.name.trim()) errors.medicationNames![index] = "Medication name is required.";
    }
  });
  if (!cleaned.contacts.length) {
    errors.contacts = "Add at least one emergency contact with a phone number.";
  }
  draft.contacts.forEach((item, index) => {
    if (!item.name.trim() && !item.phone.trim()) return;
    if (!item.name.trim() || !isValidPhone(item.phone)) {
      errors.phones![index] = "Enter a name and a phone number with at least 7 digits.";
    }
  });
  if (!Object.keys(errors.phones ?? {}).length) delete errors.phones;
  if (!Object.keys(errors.allergyNames ?? {}).length) delete errors.allergyNames;
  if (!Object.keys(errors.medicationNames ?? {}).length) delete errors.medicationNames;
  return errors;
}

export function hasFieldErrors(errors: FieldErrors): boolean {
  return Boolean(
    errors.display_name ||
      errors.allergies ||
      errors.medications ||
      errors.contacts ||
      (errors.phones && Object.keys(errors.phones).length) ||
      (errors.allergyNames && Object.keys(errors.allergyNames).length) ||
      (errors.medicationNames && Object.keys(errors.medicationNames).length),
  );
}

export function criticalSnapshot(draft: EmergencyDraft): string {
  const cleaned = cleanedDraft(draft);
  return JSON.stringify({
    conditions: cleaned.conditions,
    allergies: cleaned.allergies,
    medications: cleaned.medications,
    contacts: cleaned.contacts,
  });
}

export function statusLabel(status: EmergencyCardPayload["verification_status"]): string {
  switch (status) {
    case "verified":
      return "Verified";
    case "stale":
      return "Not verified — older than 90 days";
    case "incomplete":
      return "Not verified — missing information";
    case "not_verified":
      return "Not verified";
    default:
      return "Not verified — no card yet";
  }
}

export function statusTone(
  status: EmergencyCardPayload["verification_status"],
): "success" | "warning" | "danger" | "muted" {
  switch (status) {
    case "verified":
      return "success";
    case "stale":
    case "incomplete":
    case "not_verified":
      return "warning";
    default:
      return "muted";
  }
}
