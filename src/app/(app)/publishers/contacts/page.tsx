import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import { displayName, formatDate } from "@/lib/format";
import { ensureGroupTokens } from "@/lib/group-reports";
import { requestOrigin } from "@/lib/self-service";
import { addressed, waHref } from "@/lib/reminders";
import { PageHeader, Section, DataTable, Th, Td } from "@/components/shell";
import { Button } from "@/components/ui";
import { ContactRequestCard } from "./contact-request-card";
import { CircuitOverseerForm } from "./circuit-overseer-form";
import { loadCircuitOverseer } from "@/lib/circuit-overseer";

export const dynamic = "force-dynamic";

type Member = {
  id: string; firstName: string; lastName: string;
  phone: string | null; address: string | null; emergencyContactName: string | null;
};

const gaps = (m: Member) => [
  !m.phone && "phone",
  !m.address && "address",
  !m.emergencyContactName && "emergency contact",
].filter(Boolean) as string[];

/**
 * How complete the contact and emergency details are, group by group, with
 * each group's update link and a message ready to send to its overseer.
 */
export default async function ContactsSummaryPage() {
  await requirePermission("publisher:write");

  const person = { firstName: true, middleName: true, lastName: true, gender: true, phone: true, email: true } as const;
  const groups = await prisma.serviceGroup.findMany({
    where: { active: true },
    orderBy: [{ number: "asc" }, { id: "asc" }],
    select: {
      id: true, number: true, name: true,
      overseer: { select: person },
      assistant: { select: person },
      members: {
        where: { status: { in: ["ACTIVE", "IRREGULAR", "INACTIVE"] } },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        select: { id: true, firstName: true, middleName: true, lastName: true, phone: true, address: true, emergencyContactName: true },
      },
    },
  });
  const unassigned = await prisma.publisher.findMany({
    where: { groupId: null, status: { in: ["ACTIVE", "IRREGULAR", "INACTIVE"] } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: { id: true, firstName: true, middleName: true, lastName: true, phone: true, address: true, emergencyContactName: true },
  });

  const [tokens, origin, co] = await Promise.all([ensureGroupTokens(groups.map((g) => g.id)), requestOrigin(), loadCircuitOverseer()]);

  const rows = groups.map((g) => {
    const missing = g.members.filter((m) => gaps(m).length > 0);
    const count = (field: keyof Member) => g.members.filter((m) => !m[field]).length;
    const token = tokens.get(g.id);
    const reportLink = token && origin ? `${origin}/group/${token}` : null;
    const link = reportLink ? `${reportLink}/contacts` : null;
    const who = addressed(g.overseer) ?? "Brother";
    const title = `Group ${g.number} — ${g.name}`;
    const list = missing.slice(0, 25).map((m) => `• ${displayName(m)} (${gaps(m).join(", ")})`).join("\n");
    const message = [
      `Good day ${who},`,
      "",
      `Please help us keep the contact and emergency details for ${title} up to date.`,
      missing.length
        ? `${missing.length} of ${g.members.length} publishers still have details missing:\n${list}${missing.length > 25 ? `\n…and ${missing.length - 25} more` : ""}`
        : `All ${g.members.length} publishers have their details on file; please check that they are still correct.`,
      "",
      link ? `You can update them here:\n${link}` : "",
      "",
      "This page holds private details, so please do not share the link. Thank you.",
    ].filter((line, i, all) => !(line === "" && all[i - 1] === "")).join("\n").trim();
    return {
      g, title, missing, link, reportLink, message,
      noPhone: count("phone"), noAddress: count("address"), noEmergency: count("emergencyContactName"),
      wa: waHref(g.overseer?.phone, message) ?? waHref(g.assistant?.phone, message),
    };
  });

  // One message for the overseers' general group: every group's contacts link.
  const general = [
    "Good day brothers,",
    "",
    "Please help us keep the contact and emergency details of the publishers in your groups up to date. Each link below opens your group's page, where you can correct phone numbers, addresses and emergency contacts.",
    "",
    ...rows.map((r) => [
      `*${r.title}*${r.g.overseer ? ` (${addressed(r.g.overseer) ?? displayName(r.g.overseer)})` : ""}`,
      r.missing.length ? `${r.missing.length} of ${r.g.members.length} with details missing` : `All ${r.g.members.length} complete; please check they are still correct`,
      r.link ?? "(link not available)",
      "",
    ].join("\n")),
    "These pages hold private details, so please use only your own group's link and do not share it. Thank you.",
  ].join("\n");

  const total = rows.reduce((n, r) => n + r.g.members.length, 0) + unassigned.length;
  const incomplete = rows.reduce((n, r) => n + r.missing.length, 0) + unassigned.filter((m) => gaps(m).length).length;

  return (
    <>
      <PageHeader
        title="Contact details summary"
        description={`${total - incomplete} of ${total} publishers have phone, address and emergency contact on file. Send each overseer his group's update link to fill in the rest.`}
        back={{ href: "/publishers", label: "Publishers" }}
        actions={
          <>
            <a href="/api/exports/emergency-contacts?format=xlsx">
              <Button variant="secondary" size="sm">Emergency contacts (Excel)</Button>
            </a>
            <a href="/api/exports/emergency-contacts?format=pdf">
              <Button variant="secondary" size="sm">Emergency contacts (PDF)</Button>
            </a>
            <Link href="/import/contacts">
              <Button variant="secondary" size="sm">Import contact details</Button>
            </Link>
          </>
        }
      />

      <Section
        title="Circuit overseer"
        description={co?.updatedAt
          ? `Printed at the top of the emergency contact list. Last updated ${formatDate(new Date(co.updatedAt))}.`
          : "Not on file yet. Once saved, his details print at the top of the emergency contact list, with his wife as his emergency contact."}
      >
        <div className="max-w-3xl">
          <CircuitOverseerForm value={co} />
        </div>
      </Section>

      <Section title="By group" description="Publishers on the roll and inactive publishers, as on the overseer's update page.">
        <DataTable>
          <thead>
            <tr>
              <Th>Group</Th>
              <Th>Overseer</Th>
              <Th align="right">Publishers</Th>
              <Th align="right">No phone</Th>
              <Th align="right">No address</Th>
              <Th align="right">No emergency contact</Th>
              <Th align="right">Complete</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const done = r.g.members.length - r.missing.length;
              return (
                <tr key={r.g.id} className="hover:bg-paper">
                  <Td>
                    <Link href={`/groups/${r.g.id}`} className="font-medium hover:text-pine hover:underline">{r.title}</Link>
                  </Td>
                  <Td className="text-ink-soft">{r.g.overseer ? displayName(r.g.overseer) : "Not assigned"}</Td>
                  <Td align="right">{r.g.members.length}</Td>
                  <Td align="right" className={r.noPhone ? "text-clay" : "text-ink-faint"}>{r.noPhone}</Td>
                  <Td align="right" className={r.noAddress ? "text-clay" : "text-ink-faint"}>{r.noAddress}</Td>
                  <Td align="right" className={r.noEmergency ? "text-clay" : "text-ink-faint"}>{r.noEmergency}</Td>
                  <Td align="right" className={r.missing.length ? "text-ink" : "text-pine"}>
                    {done}/{r.g.members.length}{r.missing.length ? "" : " ✓"}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      </Section>

      <Section
        title="Group links"
        description="Each group has two private links: the overseer's page, where he reads back over his group's reports and sends the missing ones, and the contacts update page, where he corrects phone, address and emergency contact. Send them only to that group's overseer or his assistant."
      >
        <div className="mb-4">
          <ContactRequestCard
            title="General message to all overseers"
            meta={`Every group's contacts update link in one message · ${incomplete} publisher${incomplete === 1 ? "" : "s"} with details missing`}
            message={general}
            link={null}
            reportLink={null}
            waHref={null}
            complete={incomplete === 0}
          />
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((r) => (
            <div key={r.g.id} className="grid gap-2">
              <ContactRequestCard
                title={r.title}
                meta={`${r.g.overseer ? displayName(r.g.overseer) : "No overseer assigned"} · ${
                  r.missing.length ? `${r.missing.length} with details missing` : "all complete"
                }`}
                message={r.message}
                link={r.link}
                reportLink={r.reportLink}
                waHref={r.wa}
                complete={r.missing.length === 0 && r.g.members.length > 0}
              />
              {r.missing.length > 0 && (
                <details className="rounded border border-rule bg-surface px-4 py-2 text-sm">
                  <summary className="cursor-pointer text-xs text-ink-soft hover:text-pine">
                    Who is missing details ({r.missing.length})
                  </summary>
                  <ul className="mt-2 divide-y divide-rule">
                    {r.missing.map((m) => (
                      <li key={m.id} className="flex justify-between gap-3 py-1.5">
                        <Link href={`/publishers/${m.id}`} className="hover:text-pine hover:underline">{displayName(m)}</Link>
                        <span className="text-xs text-clay">{gaps(m).join(", ")}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          ))}
        </div>
      </Section>

      {unassigned.length > 0 && (
        <Section
          title="Not in a group"
          description="No overseer's link reaches these publishers. Put them in a group, or update their records yourself."
        >
          <ul className="divide-y divide-rule rounded border border-rule bg-surface">
            {unassigned.map((m) => (
              <li key={m.id} className="flex justify-between gap-3 px-4 py-2 text-sm">
                <Link href={`/publishers/${m.id}`} className="hover:text-pine hover:underline">{displayName(m)}</Link>
                <span className={`text-xs ${gaps(m).length ? "text-clay" : "text-pine"}`}>
                  {gaps(m).length ? gaps(m).join(", ") : "complete"}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
