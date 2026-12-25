import "server-only";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { displayName, formatDate } from "@/lib/format";
import type { CircuitOverseer } from "@/lib/circuit-overseer";
import { newDoc, text, textRight, rule, band, wrap, INK, SOFT, PINE } from "@/lib/pdf/kit";

/**
 * The congregation's emergency contact list: every publisher on the roll, group
 * by group, with phone, address and emergency contact — the layout the
 * congregation keeps it in, as a workbook or a printable PDF.
 */

type Person = {
  name: string;
  phone: string;
  address: string;
  emergencyName: string;
  emergencyContact: string;
  inactive: boolean;
};
type Group = { title: string; people: Person[] };

export async function loadEmergencyContacts(groupId?: string | null): Promise<Group[]> {
  const rows = await prisma.publisher.findMany({
    where: { status: { in: ["ACTIVE", "IRREGULAR", "INACTIVE"] }, ...(groupId ? { groupId } : {}) },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      firstName: true, middleName: true, lastName: true, status: true, phone: true, email: true, address: true,
      emergencyContactName: true, emergencyContactPhone: true,
      group: { select: { number: true, name: true } },
    },
  });
  const groups = new Map<string, { order: number; title: string; people: Person[] }>();
  for (const r of rows) {
    const key = r.group ? String(r.group.number) : "none";
    const named = r.group?.name && r.group.name.trim().toLowerCase() !== `group ${r.group.number}` ? ` — ${r.group.name}` : "";
    if (!groups.has(key)) {
      groups.set(key, {
        order: r.group?.number ?? 9999,
        title: r.group ? `Group ${r.group.number}${named}` : "No group",
        people: [],
      });
    }
    groups.get(key)!.people.push({
      name: displayName(r),
      phone: [r.phone, r.email].filter(Boolean).join(" · "),
      address: r.address ?? "",
      emergencyName: r.emergencyContactName ?? "",
      emergencyContact: r.emergencyContactPhone ?? "",
      inactive: r.status === "INACTIVE",
    });
  }
  return [...groups.values()].sort((a, b) => a.order - b.order).map(({ title, people }) => ({ title, people }));
}

/** The circuit overseer as one row of the list: him, then his wife as the emergency contact. */
function coCells(co: CircuitOverseer) {
  return [
    co.circuit ? `${co.name} (Circuit ${co.circuit})` : co.name,
    [co.phone, co.email].filter(Boolean).join(" · "),
    co.address,
    co.wifeName ? `${co.wifeName} (wife)` : "",
    co.wifePhone,
  ];
}

const COLUMNS = ["S/N", "Name", "Phone / email", "Address", "Emergency contact", "Emergency phone / email"];

export async function emergencyContactsXlsx(groups: Group[], co: CircuitOverseer | null = null): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Maitama Congregation Secretary System";
  const ws = wb.addWorksheet("Emergency Contacts", {
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  ws.columns = [
    { width: 6 }, { width: 28 }, { width: 22 }, { width: 44 }, { width: 28 }, { width: 28 },
  ];

  const title = ws.addRow([`Emergency Contacts — Maitama Congregation · ${formatDate(new Date())}`]);
  title.font = { bold: true, size: 14 };
  ws.mergeCells(title.number, 1, title.number, COLUMNS.length);
  ws.addRow([]);

  const thin = { style: "thin" as const, color: { argb: "FFC7CCC7" } };
  if (co) {
    const banner = ws.addRow(["CIRCUIT OVERSEER"]);
    ws.mergeCells(banner.number, 1, banner.number, COLUMNS.length);
    banner.font = { bold: true, color: { argb: "FFFFFFFF" } };
    banner.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF7A5C2E" } };
    const head = ws.addRow(COLUMNS.map((c) => c.toUpperCase()));
    head.font = { bold: true, size: 9 };
    head.eachCell((c) => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F4F2" } };
      c.border = { top: thin, bottom: thin, left: thin, right: thin };
    });
    const row = ws.addRow(["", ...coCells(co)]);
    row.alignment = { vertical: "top", wrapText: true };
    row.eachCell({ includeEmpty: true }, (c) => { c.border = { top: thin, bottom: thin, left: thin, right: thin }; });
    row.getCell(3).numFmt = "@";
    row.getCell(6).numFmt = "@";
    ws.addRow([]);
  }
  for (const g of groups) {
    const banner = ws.addRow([`${g.title.toUpperCase()} · ${g.people.length}`]);
    ws.mergeCells(banner.number, 1, banner.number, COLUMNS.length);
    banner.font = { bold: true, color: { argb: "FFFFFFFF" } };
    banner.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F6E52" } };

    const head = ws.addRow(COLUMNS.map((c) => c.toUpperCase()));
    head.font = { bold: true, size: 9 };
    head.eachCell((c) => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F4F2" } };
      c.border = { top: thin, bottom: thin, left: thin, right: thin };
    });

    g.people.forEach((p, i) => {
      const row = ws.addRow([
        i + 1, p.inactive ? `${p.name} (inactive)` : p.name, p.phone, p.address, p.emergencyName, p.emergencyContact,
      ]);
      row.alignment = { vertical: "top", wrapText: true };
      row.eachCell({ includeEmpty: true }, (c) => {
        c.border = { top: thin, bottom: thin, left: thin, right: thin };
      });
      // Numbers stay text, so a leading 0 is never dropped.
      row.getCell(3).numFmt = "@";
      row.getCell(6).numFmt = "@";
    });
    ws.addRow([]);
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}

export async function emergencyContactsPdf(groups: Group[], co: CircuitOverseer | null = null): Promise<Uint8Array> {
  const doc = await newDoc("landscape");
  const L = 32;
  const R = doc.width - 32;
  const top = doc.height - 40;
  let y = top;
  let page = 1;

  // Column left edges and widths across the landscape page.
  const widths = [24, 140, 110, 210, 130, 0];
  widths[5] = R - L - widths.slice(0, 5).reduce((a, b) => a + b, 0);
  const xs = widths.map((_, i) => L + widths.slice(0, i).reduce((a, b) => a + b, 0));

  const footer = () => {
    text(doc, `Emergency contacts · Maitama Congregation · printed ${formatDate(new Date())} · confidential`, L, 22, {
      size: 7, color: SOFT,
    });
    textRight(doc, `Page ${page}`, R, 22, { size: 7, color: SOFT });
  };
  const header = () => {
    band(doc, L, y - 5, R - L, 15);
    COLUMNS.forEach((c, i) => text(doc, c, xs[i] + 3, y, { size: 7, bold: true, color: SOFT }));
    y -= 12;
  };
  const newPage = () => {
    footer();
    doc.page = doc.pdf.addPage([doc.width, doc.height]);
    page++;
    y = top;
  };

  text(doc, "Emergency Contacts", L, y, { size: 15, bold: true });
  textRight(doc, "Maitama Congregation", R, y, { size: 9, color: PINE, bold: true });
  y -= 10;
  rule(doc, L, R, y, 1, INK);
  y -= 20;

  const drawRow = (cells: string[], heading: string) => {
    const lines = cells.map((c, k) => (c ? wrap(doc.regular, c, 7.5, widths[k] - 6) : [""]));
    const height = Math.max(...lines.map((l) => l.length)) * 9 + 5;
    if (y - height < 40) {
      newPage();
      text(doc, `${heading} (continued)`, L, y, { size: 9, bold: true, color: PINE });
      y -= 14;
      header();
    }
    lines.forEach((l, k) => l.forEach((line, n) => text(doc, line, xs[k] + 3, y - n * 9, { size: 7.5 })));
    y -= height - 4;
    rule(doc, L, R, y + 2, 0.3);
    y -= 6;
  };

  if (co) {
    text(doc, "Circuit overseer", L, y, { size: 10, bold: true, color: PINE });
    y -= 14;
    header();
    drawRow(["", ...coCells(co)], "Circuit overseer");
    y -= 12;
  }

  for (const g of groups) {
    if (y < 110) newPage();
    text(doc, `${g.title} · ${g.people.length}`, L, y, { size: 10, bold: true, color: PINE });
    y -= 14;
    header();

    g.people.forEach((p, i) => {
      const cells = [
        String(i + 1),
        p.inactive ? `${p.name} (inactive)` : p.name,
        p.phone,
        p.address,
        p.emergencyName,
        p.emergencyContact,
      ];
      drawRow(cells, g.title);
    });
    y -= 12;
  }
  footer();
  return doc.pdf.save();
}
