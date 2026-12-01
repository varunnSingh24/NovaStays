import type { BookingStatus } from "@/generated/prisma/enums";

const LABELS: Record<BookingStatus, string> = {
  HELD: "Not paid yet",
  CONFIRMED: "Confirmed",
  CHECKED_IN: "Staying now",
  COMPLETED: "Stayed",
  EXPIRED: "Not booked · payment refunded",
  CANCELLED: "Cancelled",
  REFUNDED: "Cancelled · refunded",
};
export const statusLabel = (s: BookingStatus) => LABELS[s];
