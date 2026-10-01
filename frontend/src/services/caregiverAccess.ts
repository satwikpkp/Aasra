export const CARE_LINK_INVALID =
  "This care link is not valid. Ask the parent for a new link.";

/** Accept a raw invite token or extract it from a copied caregiver URL. */
export function normalizeCaregiverToken(value: string): string {
  const input = value.trim();
  if (!input) return "";

  try {
    if (/^careloop:\/\//i.test(input)) {
      const url = new URL(input);
      if (url.hostname.toLowerCase() !== "c") return input;
      return decodeURIComponent(url.pathname.split("/").filter(Boolean)[0] ?? "").trim();
    }

    if (/^https?:\/\//i.test(input)) {
      const url = new URL(input);
      const segments = url.pathname.split("/").filter(Boolean);
      const routeIndex = segments.findIndex((segment) => segment.toLowerCase() === "c");
      if (routeIndex >= 0 && segments[routeIndex + 1]) {
        return decodeURIComponent(segments[routeIndex + 1]).trim();
      }
    }
  } catch {
    // Fall through and treat malformed URL-like input as a raw token.
  }

  return input;
}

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
