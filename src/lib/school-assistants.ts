import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * The accounts helping the Life and Ministry overseer with the scheduling. An
 * assistant keeps his own role (an elder stays an elder) and gains the school
 * on top of it: he can read and plan it as the overseer does. Held as one
 * congregation setting, so it needs no change to the database, and read on
 * every request, so adding or removing someone takes effect at once.
 */
export const SCHOOL_ASSISTANTS_KEY = "school:assistants";

export async function loadSchoolAssistants(): Promise<string[]> {
  const row = await prisma.congregationSetting.findUnique({ where: { key: SCHOOL_ASSISTANTS_KEY } });
  if (!row) return [];
  try {
    const parsed: unknown = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export async function isSchoolAssistant(userId: string): Promise<boolean> {
  return (await loadSchoolAssistants()).includes(userId);
}

export async function saveSchoolAssistants(ids: string[]) {
  const value = JSON.stringify([...new Set(ids)]);
  await prisma.congregationSetting.upsert({
    where: { key: SCHOOL_ASSISTANTS_KEY },
    update: { value },
    create: { key: SCHOOL_ASSISTANTS_KEY, value },
  });
}
