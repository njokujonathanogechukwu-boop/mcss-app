import ExcelJS from "exceljs";
import { normalizePhone } from "@/lib/phone";
import { nameKey } from "@/lib/import-reports";

/**
 * Reads a contacts workbook such as the congregation's emergency-contacts
 * sheet: any worksheet, any number of header rows (a sheet laid out group by
 * group repeats its header under each group's banner). A header row is one
 * with a name column and a phone column; the rows under it are read until the
 * next header. When the same person appears on more than one sheet, the first
 * value found for each field is kept and the later sheets fill the gaps.
 *
 * It never touches the database: matching to publishers happens in the action.
 */

/** The contact details a workbook can update on a publisher's record. */
export const CONTACT_FIELDS = ["phone", "address", "emergencyContactName", "emergencyContactPhone"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

export type ContactRow = {
  name: string;
  /** The group the sheet files them under, when it says. */
  group: number | null;
  phone: string | null;
  address: string | null;
  emergencyContactName: string | null;
  /** A phone number or an email address, as the sheet's column allows either. */
  emergencyContactPhone: string | null;
  /** "C/O …": reached through someone else, so no number of their own. */
  careOf: string | null;
};

type Field = "name" | "group" | "phone" | "altPhone" | "address" | "emName" | "emContact";

const HEADERS: Record<Field, string[]> = {
  name: ["name", "publishername", "fullname", "publisher"],
  group: ["group", "groupno", "groupnumber", "servicegroup"],
  phone: ["phonenumber", "phone", "mobile", "phoneno", "telephone"],
  altPhone: ["contactnumber", "othernumber", "alternativenumber", "altphone"],
  address: ["address", "homeaddress", "residentialaddress"],
  emName: ["nameofemergencycontact", "emergencycontact", "emergencycontactname", "nextofkin"],
  emContact: [
    "emergencycontactphoneemail", "emergencycontactphone", "emergencycontactnumber",
    "emergencyphone", "nextofkinphone", "emergencycontactemail",
  ],
};

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return "";
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) return value.richText.map((r) => r.text).join("");
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("result" in value && value.result != null) return String(value.result);
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return "";
  }
  return String(value);
}

/** The columns a header row names, or null when the row is not a header. */
function headerMap(cells: string[]): Partial<Record<Field, number>> | null {
  const map: Partial<Record<Field, number>> = {};
  cells.forEach((cell, i) => {
    const key = norm(cell);
    if (!key) return;
    for (const field of Object.keys(HEADERS) as Field[]) {
      if (map[field] === undefined && HEADERS[field].includes(key)) {
        map[field] = i;
        break;
      }
    }
  });
  return map.name !== undefined && (map.phone !== undefined || map.emName !== undefined) ? map : null;
}

const clean = (v: string | undefined) => {
  const t = (v ?? "").replace(/\s+/g, " ").trim();
  return t && !/^(nil|none|n\/a|na|-+)$/i.test(t) ? t : null;
};

/** "JOHN  DOE" → "John Doe"; names already in mixed case are left alone. */
export function tidyName(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim();
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

export async function parseContactsWorkbook(buffer: ArrayBuffer): Promise<{ rows: ContactRow[]; sheets: string[] }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const byPerson = new Map<string, ContactRow>();
  const order: string[] = [];
  const sheets: string[] = [];

  for (const ws of wb.worksheets) {
    let map: Partial<Record<Field, number>> | null = null;
    let used = false;
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const cells: string[] = [];
      for (let c = 1; c <= Math.max(ws.columnCount, 1); c++) cells.push(cellText(row.getCell(c).value));

      const header = headerMap(cells);
      if (header) {
        map = header;
        continue;
      }
      if (!map) continue;
      const at = (f: Field) => (map![f] === undefined ? undefined : cells[map![f]!]);
      const name = clean(at("name"));
      // A banner such as "GROUP 2 | GROUP 2 | GROUP 2" repeats one value across the row.
      if (!name || /^group\s*\d+$/i.test(name) || !/[a-z]/i.test(name)) continue;

      const groupDigits = (at("group") ?? "").match(/\d+/);
      const phoneRaw = clean(at("phone"));
      const altRaw = clean(at("altPhone"));
      const careOf = [phoneRaw, altRaw].map((v) => v?.match(/^c\s*\/\s*o\.?\s*(.+)$/i)?.[1]).find(Boolean) ?? null;
      const asPhone = (v: string | null) => {
        if (!v || /^c\s*\/\s*o/i.test(v)) return null;
        const n = normalizePhone(v);
        return n && /\d{7,}/.test(n.replace(/\D/g, "")) ? n : null;
      };
      const em = clean(at("emContact"));

      const found: ContactRow = {
        name: tidyName(name),
        group: groupDigits ? Number(groupDigits[0]) : null,
        phone: asPhone(phoneRaw) ?? asPhone(altRaw),
        address: clean(at("address")),
        emergencyContactName: clean(at("emName")) ? tidyName(clean(at("emName"))!) : null,
        emergencyContactPhone: em ? (em.includes("@") ? em : normalizePhone(em)) : null,
        careOf: careOf ? tidyName(careOf.trim()) : null,
      };
      used = true;

      const key = nameKey(found.name);
      const seen = byPerson.get(key);
      if (!seen) {
        byPerson.set(key, found);
        order.push(key);
      } else {
        // The first sheet's value stands; a later sheet only fills what is missing.
        for (const f of ["group", "phone", "address", "emergencyContactName", "emergencyContactPhone", "careOf"] as const) {
          if (seen[f] == null && found[f] != null) (seen as Record<string, unknown>)[f] = found[f];
        }
      }
    }
    if (used) sheets.push(ws.name);
  }

  return { rows: order.map((k) => byPerson.get(k)!), sheets };
}
