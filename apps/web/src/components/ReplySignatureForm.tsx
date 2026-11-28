"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { SIGNATURE_HTML_LIMIT, SIGNATURE_TEXT_LIMIT, signaturePreviewDocument } from "@/lib/reply-signature";

type Labels = Record<"upload" | "html" | "text" | "save" | "saving" | "preview" | "empty" | "invalidFile" | "remove" | "help", string>;

function SaveButton({ labels, invalid }: { labels: Labels; invalid: boolean }) {
  const { pending } = useFormStatus();
  return <button className="tt-button" disabled={pending || invalid} type="submit">{pending ? labels.saving : labels.save}</button>;
}

/** Creates an editable starting point for clients that read only plain text. */
function plainText(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,template,iframe,object").forEach((el) => el.remove());
  doc.querySelectorAll("br").forEach((el) => el.replaceWith("\n"));
  doc.querySelectorAll("td,th").forEach((el) => el.append(" "));
  doc.querySelectorAll("p,div,h1,h2,h3,tr").forEach((el) => el.append("\n"));
  return (doc.body.textContent ?? "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function ReplySignatureForm({ initialHtml, initialText, disabled, action, labels }: {
  initialHtml: string; initialText: string; disabled: boolean; action: (fd: FormData) => Promise<void>; labels: Labels;
}) {
  const [html, setHtml] = useState(initialHtml);
  const [text, setText] = useState(initialText);
  const [error, setError] = useState("");
  return (
    <div className="reply-grid">
      <form action={action} className="tt-form reply-form">
        <label>{labels.upload}<input type="file" accept=".html,.htm,text/html" disabled={disabled} onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          if (!/\.html?$/i.test(file.name) || file.size > SIGNATURE_HTML_LIMIT) { setError(labels.invalidFile); return; }
          try {
            const source = await file.text();
            setHtml(source); setText(plainText(source)); setError("");
          } catch { setError(labels.invalidFile); }
        }} /></label>
        <p className="tt-sub">{labels.help}</p>
        <label>{labels.html}<textarea name="html" rows={6} value={html} maxLength={SIGNATURE_HTML_LIMIT} disabled={disabled} onChange={(event) => { setHtml(event.target.value); setError(""); }} /></label>
        <label>{labels.text}<textarea name="text" rows={6} value={text} maxLength={SIGNATURE_TEXT_LIMIT} disabled={disabled} onChange={(event) => setText(event.target.value)} /></label>
        {error && <p role="alert" className="banner banner-error">{error}</p>}
        {!disabled && <>
          <SaveButton labels={labels} invalid={Boolean(error) || Boolean(html.trim()) !== Boolean(text.trim())} />
          <button type="button" className="tt-button tt-button-ghost" onClick={() => { setHtml(""); setText(""); setError(""); }}>{labels.remove}</button>
        </>}
      </form>
      <div className="reply-preview">
        <p className="reply-preview-label">{labels.preview}</p>
        {html.trim() ? <iframe title={labels.preview} sandbox="" referrerPolicy="no-referrer" srcDoc={signaturePreviewDocument(html)} className="signature-preview" /> : <p className="tt-empty">{labels.empty}</p>}
      </div>
    </div>
  );
}
