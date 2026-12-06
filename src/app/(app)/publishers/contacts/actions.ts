"use server";

import { revalidatePath } from "next/cache";
import { guard, recordAudit } from "@/lib/auth";
import {
  CIRCUIT_OVERSEER_FIELDS, EMPTY_CIRCUIT_OVERSEER, saveCircuitOverseer, type CircuitOverseer,
} from "@/lib/circuit-overseer";

export type CircuitOverseerState = { ok?: string; error?: string };

/** Saves, or with "clear" removes, the circuit overseer's details. */
export async function saveCircuitOverseerDetails(
  _prev: CircuitOverseerState,
  formData: FormData,
): Promise<CircuitOverseerState> {
  const auth = await guard("publisher:write");
  if (!auth.ok) return { error: auth.error };

  if (formData.get("intent") === "clear") {
    await saveCircuitOverseer(null);
    await recordAudit(auth.session.userId, "deleted", "CircuitOverseer", null, "Removed the circuit overseer's contact details");
    revalidatePath("/publishers/contacts");
    return { ok: "Removed." };
  }

  const value: CircuitOverseer = { ...EMPTY_CIRCUIT_OVERSEER, updatedAt: new Date().toISOString() };
  for (const f of CIRCUIT_OVERSEER_FIELDS) {
    value[f] = String(formData.get(f) ?? "").trim().replace(/\s+/g, " ").slice(0, 300);
  }
  // Several emails may be given, separated by commas, semicolons or spaces.
  const emails = value.email.split(/[\s,;]+/).filter(Boolean);
  const bad = emails.find((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
  if (bad) return { error: `"${bad}" does not look like an email address.` };
  value.email = [...new Set(emails)].join(", ");
  // Several phone numbers may be given too, separated by commas, semicolons or slashes.
  for (const f of ["phone", "wifePhone"] as const) {
    const numbers = value[f].split(/\s*[,;/]\s*/).map((n) => n.trim()).filter(Boolean);
    const badPhone = numbers.find((n) => n.replace(/\D/g, "").length < 7);
    if (badPhone) return { error: `"${badPhone}" does not look like a phone number.` };
    value[f] = [...new Set(numbers)].join(", ");
  }
  if (!value.name) return { error: "Enter the circuit overseer's name." };
  if (!value.phone && !value.email) return { error: "Enter at least a phone number or an email." };

  await saveCircuitOverseer(value);
  await recordAudit(auth.session.userId, "updated", "CircuitOverseer", null, "Updated the circuit overseer's contact details");
  revalidatePath("/publishers/contacts");
  return { ok: "Saved. It will print at the top of the emergency contact list." };
}
