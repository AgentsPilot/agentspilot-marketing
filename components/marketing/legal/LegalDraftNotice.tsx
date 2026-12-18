/**
 * The notice shown above a legal document that is rendered as a draft preview.
 *
 * TEMPORARY: removed with the draft preview, when the documents are published.
 *
 * It is part of the page shell, never text in a document file. Plain
 * server-rendered markup: no control hides it, and it prints (the border and
 * the text carry it, because browsers drop backgrounds in print).
 *
 * ⚠️ Every class is a complete literal, as in `LegalDocumentPage.tsx`.
 */
export function LegalDraftNotice() {
  return (
    <p
      role="note"
      data-legal-draft-notice
      className="mt-6 max-w-[72ch] rounded-lg border-2 border-ink px-4 py-3 text-[15px] font-medium leading-[1.5] text-ink print:border-black print:text-black"
    >
      Draft. This document is under legal review and is not in effect. Text in square brackets has not been
      decided yet.
    </p>
  );
}
