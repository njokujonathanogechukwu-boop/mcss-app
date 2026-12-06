"use client";

import { useState } from "react";

/**
 * One group's request to its overseer to bring the contact details up to
 * date: the message to paste, the group's contacts link, and WhatsApp.
 */
export function ContactRequestCard({
  title, meta, message, link, reportLink, waHref, complete,
}: {
  title: string;
  meta: string;
  message: string;
  link: string | null;
  reportLink: string | null;
  waHref: string | null;
  complete: boolean;
}) {
  const [copied, setCopied] = useState<"" | "text" | "link" | "report">("");
  const copy = async (what: "text" | "link" | "report", value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      setTimeout(() => setCopied(""), 2500);
    } catch {
      // Clipboard access can be refused; the text is on screen to copy by hand.
    }
  };
  const btn = "rounded border border-rule-strong px-2.5 py-1 text-xs text-ink-soft hover:border-pine hover:text-pine";

  return (
    <div className={`rounded border bg-surface p-4 ${complete ? "border-pine/30" : "border-rule"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-ink">{title}</p>
          <p className={`mt-0.5 text-xs ${complete ? "text-pine" : "text-ink-faint"}`}>{meta}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => copy("text", message)}
            className="rounded bg-pine px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-pine-dark"
          >
            {copied === "text" ? "Copied" : "Copy message"}
          </button>
          {waHref && (
            <a href={waHref} target="_blank" rel="noopener noreferrer" className={btn}>
              Open WhatsApp
            </a>
          )}
        </div>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-ink-soft hover:text-pine">Show the message</summary>
        <pre className="mt-2 whitespace-pre-wrap rounded bg-paper/70 p-3 font-sans text-xs leading-relaxed text-ink-soft">
          {message}
        </pre>
      </details>
      {(link || reportLink) && (
        <div className="mt-3 grid gap-2 border-t border-rule pt-3">
          {reportLink && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-28 text-xs text-ink-faint">Overseer&rsquo;s page</span>
              <a href={reportLink} target="_blank" rel="noopener noreferrer" className={btn}>Open</a>
              <button type="button" onClick={() => copy("report", reportLink)} className={btn}>
                {copied === "report" ? "Link copied" : "Copy link"}
              </button>
            </div>
          )}
          {link && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-28 text-xs text-ink-faint">Contacts update</span>
              <a href={link} target="_blank" rel="noopener noreferrer" className={btn}>Open</a>
              <button type="button" onClick={() => copy("link", link)} className={btn}>
                {copied === "link" ? "Link copied" : "Copy link"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
