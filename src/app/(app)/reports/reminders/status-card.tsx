"use client";

import { useState } from "react";

/**
 * The month's reporting status for the congregation's general group: how many
 * are still to report in each group. It can carry a link to a page listing,
 * group by group, who is yet to submit (names only, nothing of what anyone
 * reported). Copy it, or open WhatsApp with it filled in and choose the chat.
 */
export function StatusCard({ message, link }: { message: string; link: string | null }) {
  const [copied, setCopied] = useState(false);
  const [withLink, setWithLink] = useState(true);

  const text = withLink && link ? `${message}\n\nSee who is yet to submit in each group:\n${link}` : message;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard access can be refused; the text is on screen to copy by hand.
    }
  };

  return (
    <div className="rounded border border-rule bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-ink">Status for the general group</p>
          <p className="mt-0.5 text-xs text-ink-faint">
            {withLink && link
              ? "Counts, with a link to the names of those yet to submit in each group. No hours or studies are shown."
              : "Counts only, no names."}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={copy}
            className="rounded bg-pine px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-pine-dark"
          >
            {copied ? "Copied" : "Copy status"}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noopener"
            className="rounded border border-rule-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-paper"
          >
            WhatsApp
          </a>
        </div>
      </div>
      {link && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <label className="flex items-center gap-1.5 text-ink-soft">
            <input type="checkbox" checked={withLink} onChange={(e) => setWithLink(e.target.checked)} />
            Add the link listing who is yet to submit
          </label>
          <a href={link} target="_blank" rel="noopener" className="text-pine hover:underline">
            Open that page
          </a>
        </div>
      )}
      <pre className="mt-3 whitespace-pre-wrap break-words rounded bg-paper p-3 font-sans text-sm text-ink">{text}</pre>
    </div>
  );
}
