"use server";

import { displayName } from "@/lib/format";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/auth";
import { groupByToken, groupTitle } from "@/lib/group-reports";
import { normalizePhone } from "@/lib/phone";

export type ContactState = { publisherId?: string; ok?: string; error?: string };

/**
 * One publisher's contact details, kept up to date by their group overseer
 * through the group's own link. The token is the only authority, so the
 * publisher must be in that group, and only the contact fields can change.
 */
export async function saveGroupContact(
  token: string,
  _prev: ContactState,
  formData: FormData,
): Promise<ContactState> {
  const publisherId = String(formData.get("publisherId") ?? "");
  const group = await groupByToken(token);
  if (!group) return { publisherId, error: "This link is no longer valid. Ask the secretary for a new one." };

  const publisher = await prisma.publisher.findFirst({
    where: { id: publisherId, groupId: group.id, status: { in: ["ACTIVE", "IRREGULAR", "INACTIVE"] } },
    select: { id: true, firstName: true, middleName: true, lastName: true },
  });
  if (!publisher) return { publisherId, error: "That publisher is not in this group." };

  const text = (name: string, max: number) => {
    const v = String(formData.get(name) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
    return v || null;
  };
  const phone = normalizePhone(text("phone", 40));
  const emergencyRaw = text("emergencyContactPhone", 120);
  const emergencyContactPhone = emergencyRaw && !emergencyRaw.includes("@") ? normalizePhone(emergencyRaw) : emergencyRaw;
  const email = text("email", 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { publisherId, error: "That email address does not look right." };

  await prisma.publisher.update({
    where: { id: publisher.id },
    data: {
      phone,
      email,
      address: text("address", 300),
      emergencyContactName: text("emergencyContactName", 120),
      emergencyContactPhone,
    },
  });
  await recordAudit(
    null, "updated", "Publisher", publisher.id,
    `${groupTitle(group)} overseer updated the contact details of ${displayName(publisher)} through the group link`,
  );
  revalidatePath(`/group/${token}/contacts`);
  revalidatePath(`/publishers/${publisher.id}`);
  return { publisherId, ok: "Saved." };
}
