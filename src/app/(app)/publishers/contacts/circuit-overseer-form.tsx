"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/ui";
import { saveCircuitOverseerDetails, type CircuitOverseerState } from "./actions";

type Value = {
  circuit: string; name: string; phone: string; email: string;
  wifeName: string; wifePhone: string; address: string;
};

const FIELDS: { name: keyof Value; label: string; placeholder?: string; wide?: boolean }[] = [
  { name: "name", label: "Circuit overseer", placeholder: "Full name" },
  { name: "circuit", label: "Circuit", placeholder: "e.g. NG-FCT-3" },
  { name: "phone", label: "Phone numbers", placeholder: "Separate several with commas" },
  { name: "email", label: "Emails", placeholder: "Separate several with commas" },
  { name: "wifeName", label: "Wife's name" },
  { name: "wifePhone", label: "Wife's phone numbers", placeholder: "Separate several with commas" },
  { name: "address", label: "Address", wide: true },
];

export function CircuitOverseerForm({ value }: { value: Value | null }) {
  const [state, action] = useActionState<CircuitOverseerState, FormData>(saveCircuitOverseerDetails, {});
  return (
    <form action={action} className="grid gap-3 rounded border border-rule bg-surface p-4 sm:grid-cols-2">
      {FIELDS.map((f) => (
        <div key={f.name} className={f.wide ? "sm:col-span-2" : ""}>
          <label htmlFor={`co-${f.name}`} className="field-label">{f.label}</label>
          <input
            id={`co-${f.name}`}
            name={f.name}
            defaultValue={value?.[f.name] ?? ""}
            placeholder={f.placeholder}
            className="field-input"
            type={f.name.toLowerCase().includes("phone") ? "tel" : "text"}
          />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton size="sm" pendingLabel="Saving…">Save details</SubmitButton>
        {value && (
          <button
            type="submit"
            name="intent"
            value="clear"
            formNoValidate
            onClick={(e) => { if (!confirm("Remove the circuit overseer's details?")) e.preventDefault(); }}
            className="text-xs text-ink-soft hover:text-clay"
          >
            Remove
          </button>
        )}
        {state.ok && <span className="text-xs text-pine">{state.ok}</span>}
        {state.error && <span className="text-xs text-clay">{state.error}</span>}
      </div>
    </form>
  );
}
