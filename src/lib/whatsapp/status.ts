export const DELIVERY_STATUSES = [
  "queued",
  "sent",
  "delivered",
  "read",
  "failed",
  "undelivered",
] as const;

export type TwilioMappedStatus = (typeof DELIVERY_STATUSES)[number];

const STATUS_RANK: Record<string, number> = {
  pending: 0,
  queued: 1,
  simulated: 2,
  sent: 2,
  delivered: 3,
  read: 4,
  failed: 5,
  undelivered: 5,
};

/**
 * Maps Twilio's inbound `MessageStatus` string to a known delivery status.
 */
export function normalizeTwilioStatus(
  raw: string | null | undefined
): TwilioMappedStatus | null {
  const v = raw?.trim().toLowerCase();
  if (
    v === "queued" ||
    v === "sent" ||
    v === "delivered" ||
    v === "read" ||
    v === "failed" ||
    v === "undelivered"
  ) {
    return v;
  }
  return null;
}

/**
 * Monotonic state-progression guard so out-of-order Twilio status callbacks
 * (e.g., a delayed `sent` arriving after `delivered` or `read`) never regress
 * a notification's recorded delivery state.
 */
export function canTransitionDeliveryStatus(
  current: string,
  next: TwilioMappedStatus
): boolean {
  const currentRank = STATUS_RANK[current] ?? 0;
  const nextRank = STATUS_RANK[next] ?? 0;
  if (current === next) return false;
  // Once terminal `read`, never regress to delivered/sent/queued;
  // allow failure status only if not already read.
  if (current === "read" && (next === "failed" || next === "undelivered")) {
    return false;
  }
  return nextRank > currentRank;
}
