"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { guard, recordAudit } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { loadSchoolAssistants, saveSchoolAssistants } from "@/lib/school-assistants";

export type AssistantsState = { ok?: string; error?: string };

/**
 * Sets who helps the Life and Ministry overseer with the scheduling. Only an
 * account whose own role opens the school may choose: an assistant cannot add
 * more assistants.
 */
export async function setSchoolAssistants(_prev: AssistantsState, formData: FormData): Promise<AssistantsState> {
  const auth = await guard("school:write");
  if (!auth.ok) return { error: auth.error };
  if (!can(auth.session.role, "school:write")) {
    return { error: "Only the Life and Ministry overseer or the secretary can choose the assistants." };
  }

  const wanted = formData.getAll("userId").map(String).filter(Boolean);
  const users = await prisma.user.findMany({
    where: { id: { in: wanted }, active: true },
    select: { id: true, name: true, role: true },
  });
  // Those whose role already opens the school need no place on the list.
  const chosen = users.filter((u) => !can(u.role, "school:write"));

  const before = new Set(await loadSchoolAssistants());
  await saveSchoolAssistants(chosen.map((u) => u.id));
  const added = chosen.filter((u) => !before.has(u.id)).map((u) => u.name);
  const removedCount = [...before].filter((id) => !chosen.some((u) => u.id === id)).length;
  await recordAudit(
    auth.session.userId, "updated", "SchoolAssistants", null,
    `Set the school assistants to ${chosen.length ? chosen.map((u) => u.name).join(", ") : "nobody"}`,
  );
  revalidatePath("/school", "layout");
  return {
    ok: chosen.length
      ? `Saved. ${chosen.length} assistant${chosen.length === 1 ? "" : "s"}${added.length ? `; added ${added.join(", ")}` : ""}${removedCount ? `; removed ${removedCount}` : ""}.`
      : "Saved. No assistants.",
  };
}
