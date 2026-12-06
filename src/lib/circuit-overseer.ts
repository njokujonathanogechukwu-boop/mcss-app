import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * The current circuit overseer (and his wife), kept as one congregation
 * setting so it needs no change to the database. Printed at the top of the
 * emergency contact list.
 */
export const CIRCUIT_OVERSEER_KEY = "contacts:circuitOverseer";

export type CircuitOverseer = {
  circuit: string;
  name: string;
  phone: string;
  email: string;
  wifeName: string;
  wifePhone: string;
  address: string;
  updatedAt: string | null;
};

export const CIRCUIT_OVERSEER_FIELDS = ["circuit", "name", "phone", "email", "wifeName", "wifePhone", "address"] as const;

export const EMPTY_CIRCUIT_OVERSEER: CircuitOverseer = {
  circuit: "", name: "", phone: "", email: "", wifeName: "", wifePhone: "", address: "", updatedAt: null,
};

export async function loadCircuitOverseer(): Promise<CircuitOverseer | null> {
  const row = await prisma.congregationSetting.findUnique({ where: { key: CIRCUIT_OVERSEER_KEY } });
  if (!row) return null;
  try {
    const v = JSON.parse(row.value) as Partial<CircuitOverseer>;
    const out = { ...EMPTY_CIRCUIT_OVERSEER };
    for (const f of CIRCUIT_OVERSEER_FIELDS) if (typeof v[f] === "string") out[f] = v[f] as string;
    out.updatedAt = typeof v.updatedAt === "string" ? v.updatedAt : null;
    return out.name ? out : null;
  } catch {
    return null;
  }
}

export async function saveCircuitOverseer(value: CircuitOverseer | null) {
  if (!value || !value.name) {
    await prisma.congregationSetting.deleteMany({ where: { key: CIRCUIT_OVERSEER_KEY } });
    return;
  }
  const json = JSON.stringify(value);
  await prisma.congregationSetting.upsert({
    where: { key: CIRCUIT_OVERSEER_KEY },
    update: { value: json },
    create: { key: CIRCUIT_OVERSEER_KEY, value: json },
  });
}
