"use client";

import { useActionState, useState } from "react";
import { saveGroupContact, type ContactState } from "./actions";

type Contact = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
};

/** One publisher's contact details: read at a glance, opened to correct. */
export function ContactCard({ token, contact }: { token: string; contact: Contact }) {
  const [state, action, pending] = useActionState<ContactState, FormData>(saveGroupContact.bind(null, token), {});
  const [open, setOpen] = useState(false);
  const missing = [
    !contact.phone && "phone",
    !contact.address && "address",
    !contact.emergencyContactName && "emergency contact",
  ].filter(Boolean) as string[];

  const field = (name: keyof Contact, label: string, type = "text", placeholder?: string) => (
    <label className="grid gap-0.5 text-xs text-ink-soft">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={(contact[name] as string | null) ?? ""}
        placeholder={placeholder}
        className="field-input text-sm"
      />
    </label>
  );

  return (
    <li className="rounded border border-rule bg-surface">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="min-w-0">
          <span className="block font-medium text-ink">{contact.name}</span>
          <span className="block truncate text-xs text-ink-soft">
            {contact.phone ?? "No phone"}
            {contact.emergencyContactName ? ` · Emergency: ${contact.emergencyContactName}` : ""}
          </span>
          {missing.length > 0 && (
            <span className="mt-0.5 block text-xs text-clay">Missing: {missing.join(", ")}</span>
          )}
          {state.ok && state.publisherId === contact.id && <span className="mt-0.5 block text-xs text-pine">Saved ✓</span>}
        </span>
        <span className="shrink-0 text-xs text-pine">{open ? "Close" : "Update"}</span>
      </button>

      {open && (
        <form action={action} className="grid gap-3 border-t border-rule px-4 py-3 sm:grid-cols-2">
          <input type="hidden" name="publisherId" value={contact.id} />
          {field("phone", "Phone number", "tel", "08012345678")}
          {field("email", "Email (optional)", "email")}
          <div className="sm:col-span-2">{field("address", "Home address")}</div>
          {field("emergencyContactName", "Emergency contact name")}
          {field("emergencyContactPhone", "Emergency contact phone or email", "text")}
          {state.error && state.publisherId === contact.id && (
            <p className="text-xs text-clay sm:col-span-2">{state.error}</p>
          )}
          <div className="flex items-center gap-2 sm:col-span-2">
            <button
              disabled={pending}
              className="rounded bg-pine px-3 py-1.5 text-sm font-medium text-white hover:bg-pine-dark disabled:opacity-50"
            >
              {pending ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-ink-soft hover:text-ink">
              Cancel
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
