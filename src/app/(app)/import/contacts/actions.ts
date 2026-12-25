"use server";

import { displayName } from "@/lib/format";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { guard, recordAudit } from "@/lib/auth";
import { matchPublisher } from "@/lib/import-reports";
import { CONTACT_FIELDS, parseContactsWorkbook, type ContactField } from "@/lib/import-contacts";
import { normalizePhone } from "@/lib/phone";


export type ContactChange = {
  publisherId: string;
  name: string;
  /** The name as the sheet spells it, when it differs. */
  sheetName: string | null;
  groupNow: number | null;
  groupSheet: number | null;
  status: string;
  fields: { field: ContactField; now: string | null; sheet: string }[];
  careOf: string | null;
};

export type ContactsState = {
  error?: string;
  ok?: string;
  preview?: {
    sheets: string[];
    read: number;
    changes: ContactChange[];
    unchanged: number;
    unmatched: { name: string; group: number | null; ambiguous: boolean }[];
  };
};

/**
 * Reads the workbook and sets each name beside the publisher it matches, with
 * every contact field where the sheet has a value that differs from the
 * record. Nothing is written.
 */
export async function previewContacts(_prev: ContactsState, formData: FormData): Promise<ContactsState> {
  const auth = await guard("import:run");
  if (!auth.ok) return { error: auth.error };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the contacts workbook (.xlsx)." };
  if (file.size > 5_000_000) return { error: "That file is over 5 MB." };

  let parsed: Awaited<ReturnType<typeof parseContactsWorkbook>>;
  try {
    parsed = await parseContactsWorkbook(await file.arrayBuffer());
  } catch {
    return { error: "Could not read that file. Save it as .xlsx and try again." };
  }
  if (parsed.rows.length === 0) {
    return { error: "No rows were found. The sheet needs a header row with a NAME column and a PHONE column." };
  }

  const publishers = await prisma.publisher.findMany({
    select: {
      id: true, firstName: true, middleName: true, lastName: true, status: true,
      phone: true, address: true, emergencyContactName: true, emergencyContactPhone: true,
      group: { select: { number: true } },
    },
  });

  const changes: ContactChange[] = [];
  const unmatched: NonNullable<ContactsState["preview"]>["unmatched"] = [];
  let unchanged = 0;
  const taken = new Set<string>();

  for (const row of parsed.rows) {
    const m = matchPublisher(row.name, publishers);
    if (!m.publisher || taken.has(m.publisher.id)) {
      unmatched.push({ name: row.name, group: row.group, ambiguous: m.ambiguous || Boolean(m.publisher) });
      continue;
    }
    const p = m.publisher;
    taken.add(p.id);
    const fields: ContactChange["fields"] = [];
    for (const field of CONTACT_FIELDS) {
      const sheet = row[field];
      if (!sheet) continue;
      const now = p[field];
      const same = (now ?? "").replace(/\s+/g, " ").trim().toLowerCase() === sheet.toLowerCase();
      if (!same) fields.push({ field, now, sheet });
    }
    const fullName = displayName(p);
    if (fields.length === 0) {
      unchanged++;
      continue;
    }
    changes.push({
      publisherId: p.id,
      name: fullName,
      sheetName: fullName.toLowerCase() === row.name.toLowerCase() ? null : row.name,
      groupNow: p.group?.number ?? null,
      groupSheet: row.group,
      status: p.status,
      fields,
      careOf: row.careOf,
    });
  }

  changes.sort((a, b) => (a.groupNow ?? 999) - (b.groupNow ?? 999) || a.name.localeCompare(b.name));
  return { preview: { sheets: parsed.sheets, read: parsed.rows.length, changes, unchanged, unmatched } };
}

/**
 * Writes the contact details chosen on the preview. `fill` mode only fills a
 * field that is empty on the record; `replace` writes the sheet's value over
 * what is there. A field the sheet leaves empty is never cleared.
 */
export async function commitContacts(_prev: ContactsState, formData: FormData): Promise<ContactsState> {
  const auth = await guard("import:run");
  if (!auth.ok) return { error: auth.error };

  let picked: { publisherId: string; field: ContactField; value: string }[];
  try {
    picked = JSON.parse(String(formData.get("changes") ?? "[]"));
  } catch {
    return { error: "The preview was lost. Read the file again." };
  }
  const mode = formData.get("mode") === "replace" ? "replace" : "fill";
  picked = picked.filter(
    (c) => typeof c?.publisherId === "string" && CONTACT_FIELDS.includes(c.field) && typeof c.value === "string" && c.value.trim(),
  );
  if (picked.length === 0) return { error: "Nothing was chosen to update." };

  const ids = [...new Set(picked.map((c) => c.publisherId))];
  const current = await prisma.publisher.findMany({
    where: { id: { in: ids } },
    select: { id: true, phone: true, address: true, emergencyContactName: true, emergencyContactPhone: true },
  });
  const byId = new Map(current.map((p) => [p.id, p]));

  const updates = new Map<string, Partial<Record<ContactField, string>>>();
  for (const c of picked) {
    const p = byId.get(c.publisherId);
    if (!p) continue;
    if (mode === "fill" && p[c.field]?.trim()) continue;
    const raw = c.value.replace(/\s+/g, " ").trim().slice(0, c.field === "address" ? 300 : 120);
    const value = c.field === "phone" || (c.field === "emergencyContactPhone" && !raw.includes("@")) ? normalizePhone(raw) ?? raw : raw;
    updates.set(c.publisherId, { ...(updates.get(c.publisherId) ?? {}), [c.field]: value });
  }
  if (updates.size === 0) {
    return { ok: "Nothing to change: every chosen field already has a value on the record. Choose “Replace” to overwrite." };
  }

  await prisma.$transaction(
    [...updates.entries()].map(([id, data]) => prisma.publisher.update({ where: { id }, data })),
  );
  const fieldCount = [...updates.values()].reduce((t, d) => t + Object.keys(d).length, 0);
  await recordAudit(
    auth.session.userId, "imported", "Publisher", null,
    `Updated ${fieldCount} contact detail${fieldCount === 1 ? "" : "s"} for ${updates.size} publisher${updates.size === 1 ? "" : "s"} from a contacts workbook`,
  );
  revalidatePath("/publishers", "layout");
  return {
    ok: `Updated ${fieldCount} contact detail${fieldCount === 1 ? "" : "s"} for ${updates.size} publisher${updates.size === 1 ? "" : "s"}.`,
  };
}
