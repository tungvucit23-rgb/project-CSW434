import { HttpError } from "../utils.js";

/**
 * Cursor pagination shared by SQL and Firestore repositories.
 * Lists keep their array response; the next cursor travels in the X-Next-Cursor header.
 */
export const DEFAULT_PAGE = 50;
export const MAX_PAGE = 100;

export const pageLimit = (limit?: number, fallback: number = DEFAULT_PAGE, max: number = MAX_PAGE) =>
  Math.min(Math.max(Math.trunc(limit ?? fallback), 1), max);

/** Opaque cursor: last item's sort time (ISO) and ID, base64url-encoded. */
export const encodeCursor = (t: string, g: string) =>
  Buffer.from(JSON.stringify({ t, g })).toString("base64url");

export function decodeCursor(cursor?: string): { t: string; g: string } | null {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (typeof value?.t === "string" && !Number.isNaN(Date.parse(value.t)) && typeof value?.g === "string")
      return value;
  } catch {}
  throw new HttpError(400, "Cursor phân trang không hợp lệ.", "VALIDATION_ERROR");
}

/**
 * PostgreSQL keeps microseconds but cursors carry milliseconds (ISO). Compare and sort on
 * the millisecond-truncated value so a page boundary never repeats or skips a row.
 */
export const ms = (column: string) => `date_trunc('milliseconds', ${column})`;
