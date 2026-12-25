import { displayName } from "@/lib/format";
import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { groupByToken, groupTitle } from "@/lib/group-reports";
import { ContactCard } from "./contact-card";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Group contact details",
  robots: { index: false, follow: false },
};

/**
 * The group's contact and emergency details, for the overseer to keep up to
 * date. Behind the same link as the group's reports; the token is the whole
 * authority, and only this group's publishers are shown.
 */
export default async function GroupContactsPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const group = await groupByToken(token);
  const members = group
    ? await prisma.publisher.findMany({
        where: { groupId: group.id, status: { in: ["ACTIVE", "IRREGULAR", "INACTIVE"] } },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        select: {
          id: true, firstName: true, middleName: true, lastName: true, phone: true, email: true, address: true,
          emergencyContactName: true, emergencyContactPhone: true,
        },
      })
    : [];
  const incomplete = members.filter((m) => !m.phone || !m.address || !m.emergencyContactName).length;

  return (
    <main className="min-h-screen bg-paper px-4 py-10">
      <div className="mx-auto grid max-w-2xl gap-6">
        <header className="grid gap-1 text-center">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">Maitama Congregation</p>
          <h1 className="font-serif text-2xl text-ink">Contact and emergency details</h1>
          {group && <p className="text-sm text-ink-soft">{groupTitle(group)}</p>}
        </header>

        {!group ? (
          <div className="rounded border border-clay/40 bg-clay-light px-6 py-8 text-center">
            <p className="font-serif text-lg text-clay">This link is not valid</p>
            <p className="mt-1 text-sm text-ink-soft">The link may have been replaced. Please contact the secretary for a new one.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <Link href={`/group/${token}`} className="text-pine hover:underline">← Field service reports</Link>
              <span className={incomplete ? "text-clay" : "text-pine"}>
                {incomplete ? `${incomplete} of ${members.length} with details missing` : `All ${members.length} complete ✓`}
              </span>
            </div>
            <p className="text-xs text-ink-faint">
              Tap a name to correct their phone, address or emergency contact. Changes go straight to the
              congregation&rsquo;s records. These details are private: please do not share this page.
            </p>
            <ul className="grid gap-2">
              {members.map((m) => (
                <ContactCard
                  key={m.id}
                  token={token}
                  contact={{
                    id: m.id,
                    name: displayName(m),
                    phone: m.phone,
                    email: m.email,
                    address: m.address,
                    emergencyContactName: m.emergencyContactName,
                    emergencyContactPhone: m.emergencyContactPhone,
                  }}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
