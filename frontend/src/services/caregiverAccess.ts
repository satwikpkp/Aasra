export const CARE_LINK_INVALID =
  "This care link is not valid. Ask the parent for a new link.";

export function maskInviteToken(token: string | null | undefined): string {
  const value = token?.trim() ?? "";
  if (value.length < 8) return "••••";
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

export function isCaregiverAccessError(message: string): boolean {
  const text = message.toLowerCase();
  if (text.includes("already in use")) return false;
  return (
    text.includes("not valid") ||
    text.includes("revoked") ||
    text.includes("invalid") ||
    text.includes("expired") ||
    text.includes("missing caregiver")
  );
}

export function caregiverAccessMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : fallback;
  if (isCaregiverAccessError(message)) {
    return CARE_LINK_INVALID;
  }
  return message || fallback;
}
