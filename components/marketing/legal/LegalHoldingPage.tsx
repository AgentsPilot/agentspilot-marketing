import { Section, Shell, Lede, GhostCta } from '@/components/marketing/home/primitives';
import { holdingCopy, legalDocuments, type LegalDocumentId } from '@/lib/marketing/legal';

/**
 * The shared page for a legal document whose status is `pending`.
 *
 * It renders inside the marketing layout's `<main>`, so it is an `<article>`
 * with the document title as the page's only `<h1>`. The heading uses the
 * section-heading scale from `primitives.tsx` rather than the hero scale, which
 * is sized for the homepage's opening line.
 *
 * A Server Component: no `'use client'`, so the page that renders it can
 * export `metadata` and is prerendered at build time.
 */
export function LegalHoldingPage({ id }: { id: LegalDocumentId }) {
  const doc = legalDocuments[id];
  const headingId = `${doc.id}-title`;

  return (
    <Section tone="canvas">
      <Shell>
        <article aria-labelledby={headingId} className="max-w-[56ch]">
          <h1
            id={headingId}
            className="font-display text-[clamp(32px,5.2vw,64px)] font-semibold leading-[1.02] tracking-[-0.045em]"
          >
            {doc.title}
          </h1>

          <Lede className="mt-6 text-ink-2">{holdingCopy.body}</Lede>

          {holdingCopy.contactEmail ? (
            <Lede className="mt-4 text-ink-2">
              {holdingCopy.contactLead}{' '}
              <a
                href={`mailto:${holdingCopy.contactEmail}`}
                className="font-semibold text-accent underline underline-offset-4 hover:text-accent-hover"
              >
                {holdingCopy.contactEmail}
              </a>
              .
            </Lede>
          ) : null}

          <div className="mt-10">
            <GhostCta href="/">{holdingCopy.homeLabel}</GhostCta>
          </div>
        </article>
      </Shell>
    </Section>
  );
}
