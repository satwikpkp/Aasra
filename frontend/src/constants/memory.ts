import type { MemoryCategory } from "@/services/api";

export const MEMORY_CATEGORIES: { key: MemoryCategory; label: string }[] = [
  { key: "medication", label: "Medication" },
  { key: "routine", label: "Routine" },
  { key: "preference", label: "Preference" },
  { key: "symptom", label: "Symptom" },
  { key: "appointment", label: "Appointment" },
  { key: "contact", label: "Contact" },
  { key: "note", label: "Note" },
];

export function categoryLabel(category: MemoryCategory): string {
  return MEMORY_CATEGORIES.find((item) => item.key === category)?.label ?? "Note";
}

export function formatUpdatedAt(value: string | null | undefined): string {
  if (!value) return "Not updated yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not updated yet";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
