import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The link the month's status message carries, to the page listing who is yet
 * to submit in each group. It carries its own proof, so it opens without an
 * account — but only for the month it was made for: a link for November never
 * opens December.
 */

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET is missing or too short.");
  return value;
}

const sign = (year: number, month: number) =>
  createHmac("sha256", secret()).update(`report-status:${year}-${month}`).digest("base64url").slice(0, 24);

export function statusPath(year: number, month: number): string {
  return `/status/${year}-${month}?sig=${sign(year, month)}`;
}

export function statusSignatureOk(year: number, month: number, sig: string | null | undefined): boolean {
  if (!sig) return false;
  const expected = Buffer.from(sign(year, month));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
