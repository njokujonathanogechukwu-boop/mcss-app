import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/shell";
import { ContactsForm } from "./contacts-form";

export const dynamic = "force-dynamic";

export default async function ContactsImportPage() {
  await requirePermission("import:run");
  return (
    <>
      <PageHeader
        title="Update contact details from a workbook"
        description="Phone numbers, addresses and emergency contacts, matched to the publishers already on file. You see every change before anything is saved."
        back={{ href: "/import", label: "Import" }}
      />
      <div className="max-w-5xl">
        <ContactsForm />
      </div>
    </>
  );
}
