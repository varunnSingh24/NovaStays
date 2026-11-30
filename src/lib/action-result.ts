/** Result shape every admin Server Action returns. Safe to import on the client. */
export type ActionResult<T = object> =
  | ({ ok: true } & T)
  | {
      ok: false;
      error: string;
      fieldErrors?: Record<string, string>;
      /** Reasons publishing is blocked. */
      blockers?: string[];
      /** Upcoming bookings the admin must acknowledge before continuing. */
      bookings?: { code: string; checkIn: string; checkOut: string; guest: string; status: string }[];
    };

/** Thrown inside a transaction to roll it back and return a friendly failure. */
export class ActionError extends Error {
  constructor(
    message: string,
    public extra: Omit<Extract<ActionResult, { ok: false }>, "ok" | "error"> = {},
  ) {
    super(message);
  }
}
