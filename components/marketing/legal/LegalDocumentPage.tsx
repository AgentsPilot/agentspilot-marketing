import { Section, Shell } from '@/components/marketing/home/primitives';
import { LegalDraftNotice } from '@/components/marketing/legal/LegalDraftNotice';
import { formatLegalDate, legalDocuments, type LegalDocumentId } from '@/lib/marketing/legal';
// A type only: it is erased, so the server-only loader is not imported here.
import type { LegalContentsEntry } from '@/lib/marketing/legal-loader';

/*
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY EVERY STYLE IS A SELECTOR ON THE WRAPPER
 *
 * The document's HTML comes from the Markdown renderer, which writes no class
 * names. So the body is styled from outside, with child selectors on the one
 * wrapper element. Nothing depends on Tailwind finding a class inside a
 * Markdown file or inside the renderer.
 *
 * ⚠️ EVERY CLASS BELOW IS A COMPLETE LITERAL. Tailwind only emits a rule for a
 * class it can read in the source as written. A class assembled from pieces
 * compiles, renders, and has no rule behind it.
 *
 * ⚠️ THE LIST RULES ARE NOT DECORATION. Tailwind's base styles remove list
 * markers. Without `list-decimal` and `list-disc` here, numbered clauses lose
 * their numbers, and the text refers to clauses by number.
 * ─────────────────────────────────────────────────────────────────────────────
 */
const BODY_CLASSES = [
  // Measure and wrapping: no sideways scroll from a long address or word.
  'mt-10 min-w-0 max-w-[72ch] break-words text-[17px] leading-[1.65] text-ink',
  '[&>*:first-child]:mt-0',

  // Headings and paragraphs.
  '[&_h2]:mt-12 [&_h2]:font-display [&_h2]:text-[clamp(24px,2.6vw,32px)] [&_h2]:font-semibold [&_h2]:leading-[1.15] [&_h2]:tracking-[-0.03em]',
  '[&_h3]:mt-8 [&_h3]:font-display [&_h3]:text-xl [&_h3]:font-semibold [&_h3]:leading-tight [&_h3]:tracking-[-0.02em]',
  '[&_h4]:mt-6 [&_h4]:font-semibold',
  '[&_p]:mt-4 [&_strong]:font-semibold',

  // List markers, restored.
  '[&_ol]:mt-4 [&_ol]:list-decimal [&_ol]:pl-7',
  '[&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ul_ul]:list-[circle]',
  '[&_li]:mt-2 [&_li>p]:mt-2 [&_li>ol]:mt-2 [&_li>ul]:mt-2',
  '[&_ol>li]:marker:font-semibold [&_ol>li]:marker:text-ink',

  // Each table scrolls inside its own region; the page does not.
  '[&_[data-legal-table]]:mt-6 [&_[data-legal-table]]:overflow-x-auto [&_[data-legal-table]]:rounded-lg [&_[data-legal-table]]:border [&_[data-legal-table]]:border-line',
  '[&_[data-legal-table]:focus-visible]:outline [&_[data-legal-table]:focus-visible]:outline-2 [&_[data-legal-table]:focus-visible]:outline-offset-2 [&_[data-legal-table]:focus-visible]:outline-accent',
  '[&_table]:w-full [&_table]:min-w-[36rem] [&_table]:border-collapse [&_table]:text-[15px] [&_table]:leading-[1.5]',
  '[&_th]:bg-sunk [&_th]:px-4 [&_th]:py-3 [&_th]:text-left [&_th]:align-bottom [&_th]:font-semibold',
  '[&_td]:border-t [&_td]:border-line [&_td]:px-4 [&_td]:py-3 [&_td]:align-top',

  // Inline code, rules, links.
  '[&_code]:rounded [&_code]:bg-sunk [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.9em] [&_code]:[overflow-wrap:anywhere]',
  '[&_hr]:my-10 [&_hr]:border-line',
  '[&_a]:font-medium [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-4 [&_a]:[overflow-wrap:anywhere] [&_a:hover]:text-accent-hover',

  // Print: black on white, full width, tables unrolled, no orphaned headings.
  'print:max-w-none print:text-black print:[&_a]:text-black',
  'print:[&_[data-legal-table]]:overflow-visible print:[&_table]:min-w-0',
  'print:[&_h2]:break-after-avoid print:[&_h3]:break-after-avoid print:[&_tr]:break-inside-avoid',
].join(' ');

const LINK_CLASSES = 'font-medium text-accent underline underline-offset-4 hover:text-accent-hover';

/** A contents list is worth its space from this many sections up. */
const MIN_CONTENTS_ENTRIES = 3;

/**
 * The page for a legal document whose status is `published`, and, while the
 * draft preview exists, for a `pending` one shown as a draft (`isPreview`).
 *
 * It renders inside the marketing layout's `<main>`, so it is an `<article>`,
 * and the title from the registry is the page's only `<h1>`: the document's
 * own headings start at level 2.
 *
 * `html` must come from `loadLegalDocument()` and nowhere else, from a
 * `published` or a `preview` result. That function hands either over only
 * after its check has passed, which is what makes the one
 * `dangerouslySetInnerHTML` below safe: the check refuses raw HTML, and the
 * text is read from the repo at build time, never from a request.
 *
 * A Server Component with no client-side JavaScript of its own.
 */
export function LegalDocumentPage({
  id,
  html,
  contents,
  isPreview = false,
}: {
  id: LegalDocumentId;
  html: string;
  /** Level-2 headings, as plain text. */
  contents: LegalContentsEntry[];
  /** The document is a draft: show the notice. Temporary, removed with the draft preview. */
  isPreview?: boolean;
}) {
  const doc = legalDocuments[id];
  const headingId = `${doc.id}-title`;
  const contentsId = `${doc.id}-contents`;
  const showsEffectiveDate = doc.effectiveDate !== null && doc.effectiveDate !== doc.lastUpdated;

  return (
    <Section tone="canvas" className="print:bg-white print:py-0 print:text-black">
      <Shell>
        <article aria-labelledby={headingId}>
          <h1
            id={headingId}
            className="font-display text-[clamp(32px,5.2vw,64px)] font-semibold leading-[1.02] tracking-[-0.045em]"
          >
            {doc.title}
          </h1>

          {doc.lastUpdated ? (
            <p className="mt-6 flex flex-wrap gap-x-6 gap-y-1 text-[15px] text-ink-2 print:text-black">
              <span>
                Last updated: <time dateTime={doc.lastUpdated}>{formatLegalDate(doc.lastUpdated)}</time>
              </span>
              {showsEffectiveDate && doc.effectiveDate ? (
                <span>
                  Effective: <time dateTime={doc.effectiveDate}>{formatLegalDate(doc.effectiveDate)}</time>
                </span>
              ) : null}
            </p>
          ) : null}

          {isPreview ? <LegalDraftNotice /> : null}

          {contents.length >= MIN_CONTENTS_ENTRIES ? (
            <nav aria-labelledby={contentsId} className="mt-10 max-w-[72ch] border-y border-line py-6 print:hidden">
              <h2 id={contentsId} className="font-display text-xl font-semibold leading-tight tracking-[-0.02em]">
                Contents
              </h2>
              {/* No markers: the section labels carry their own numbers. */}
              <ol className="mt-4 space-y-2 text-[17px] leading-[1.5]">
                {contents.map(entry => (
                  <li key={entry.id}>
                    <a href={`#${entry.id}`} className={LINK_CLASSES}>
                      {entry.label}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}

          <div data-legal-body className={BODY_CLASSES} dangerouslySetInnerHTML={{ __html: html }} />
        </article>
      </Shell>
    </Section>
  );
}
