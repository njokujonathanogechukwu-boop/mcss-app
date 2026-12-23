import "server-only";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { readSession, type SessionPayload } from "@/lib/session";
import { can, canUser, homeFor, type Permission } from "@/lib/rbac";
import { isSchoolAssistant } from "@/lib/school-assistants";

/** The session, with whether he is a school assistant read fresh for this request. */
export async function currentSession(): Promise<SessionPayload | null> {
  const session = await readSession();
  if (!session) return null;
  // Someone whose role already opens the school needs no lookup.
  if (can(session.role, "school:write")) return session;
  return { ...session, schoolAssistant: await isSchoolAssistant(session.userId) };
}

export async function getCurrentUser(): Promise<SessionPayload | null> {
  return currentSession();
}

/** Use in every page and server action that touches congregation data. */
export async function requireUser(): Promise<SessionPayload> {
  const session = await currentSession();
  if (!session) redirect("/login");
  return session;
}

export async function requirePermission(permission: Permission): Promise<SessionPayload> {
  const session = await requireUser();
  if (!canUser(session, permission)) redirect(`${homeFor(session.role)}?denied=1`);
  return session;
}

/** For server actions: returns an error object instead of redirecting. */
export async function guard(permission: Permission) {
  const session = await currentSession();
  if (!session) return { ok: false as const, error: "Your session has ended. Sign in again." };
  if (!canUser(session, permission)) {
    return { ok: false as const, error: "Your account cannot perform this action." };
  }
  return { ok: true as const, session };
}

export async function recordAudit(
  actorId: string | null,
  action: string,
  entity: string,
  entityId: string | null,
  summary: string,
) {
  try {
    await prisma.auditLog.create({
      data: { actorId, action, entity, entityId, summary },
    });
  } catch {
    // An audit write must never break the operation it is recording.
  }
}
