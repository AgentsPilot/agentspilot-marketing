/**
 * The legal documents the site publishes, and their state.
 *
 * One entry per document. A document's `status` decides how its page renders
 * and whether search engines may index it:
 *
 *   pending     the holding page is shown, and the page is `noindex`
 *   published   the document text is shown, and the page is indexable
 *
 * The dates belong to the document, not to the build, so they are recorded
 * here and stay `null` until there is a document to date.
 *
 * The site links to these pages by their route literals (`/privacy`,
 * `/terms`), the same way it writes every other internal link.
 *
 * The values live in `legal-registry.json`, so that the build and the
 * standalone check (`npm run verify:legal`) read one registry. This module
 * types them and re-exports them.
 *
 * It stays plain data: client components import from it, so it must never
 * import the file system or the Markdown renderer. Reading and rendering a
 * document is `legal-loader.ts`.
 *
 * @module lib/marketing/legal
 */

import type { Metadata } from 'next';
import { isLegalPreviewEnabled } from './legal-preview';
import registry from './legal-registry.json';

export type LegalDocumentId = 'privacy' | 'terms' | 'dpa' | 'subprocessors';

export type LegalDocumentStatus = 'pending' | 'published';

export interface LegalDocument {
  id: LegalDocumentId;
  /** The page heading and the first part of the tab title. */
  title: string;
  /** The in-site route the page is served at. */
  path: `/${string}`;
  /** The meta description. */
  description: string;
  status: LegalDocumentStatus;
  /** ISO date (YYYY-MM-DD) the text was last changed. `null` while pending. */
  lastUpdated: string | null;
  /** ISO date (YYYY-MM-DD) the text takes effect. `null` while pending. */
  effectiveDate: string | null;
}

/*
 * One cast, here, with the reason recorded.
 *
 * The JSON is data with no type of its own: its `status` and `path` fields are
 * read as plain `string`, and its keys as `string`. `LegalDocument` is the
 * shape we assert it has. The assertion is not left unchecked: the build runs
 * the guard in `legal-markdown.mjs` over these values (status and dates), so a
 * mistyped value in the JSON fails the build rather than rendering.
 */
function readRegistryDocuments(): Record<LegalDocumentId, LegalDocument> {
  return Object.fromEntries(
    Object.entries(registry.documents).map(([id, doc]) => [id, { id, ...doc }])
  ) as unknown as Record<LegalDocumentId, LegalDocument>;
}

/*
 * The two `#__PURE__` marks tell the bundler these calls have no side effect.
 * The sign-in and sign-up pages are client components that import only
 * `supportEmail` from this module; with the marks, they do not carry the
 * whole registry into the browser with it.
 */
export const legalDocuments = /*#__PURE__*/ readRegistryDocuments();

/** The document ids, in registry order. */
export const legalDocumentIds = /*#__PURE__*/ Object.keys(legalDocuments) as LegalDocumentId[];

/** The support address shown with the legal links and on the legal pages. */
export const supportEmail: string = registry.supportEmail;

/**
 * The addresses on the site's own domain that a document may name. An address
 * on that domain that is not in this list fails the build.
 */
export const confirmedMailboxes: readonly string[] = registry.confirmedMailboxes;

/**
 * The site's public origin. A constant, not an environment variable: it is
 * what a published document's canonical address and its in-site links are
 * checked against, and it must not differ between builds.
 */
export const legalSiteOrigin: string = registry.siteOrigin;

/**
 * The copy shown on a document's page while its status is `pending`.
 *
 * `contactEmail` is optional: when it holds an address, the page adds a
 * contact line with a `mailto:` link to it. When it is `null`, no contact
 * line is rendered.
 */
export const holdingCopy: {
  body: string;
  contactLead: string;
  contactEmail: string | null;
  homeLabel: string;
} = {
  body: 'This document is being finalised and will be published at this address.',
  contactLead: 'For questions about this document, write to',
  contactEmail: supportEmail,
  homeLabel: 'Back to the home page',
};

/**
 * Page metadata for a legal document.
 *
 * Anything that is not `published` is kept out of search results. A
 * `published` document also states its canonical address; a pending one has
 * none, because a holding page is not the page to index.
 */
export function legalMetadata(id: LegalDocumentId): Metadata {
  const doc = legalDocuments[id];
  const isPublished = doc.status === 'published';
  // Temporary, removed with the draft preview: a pending document shown as a
  // draft says so in the tab and in a pasted link. Nothing else here changes.
  const isDraftPreview = isLegalPreviewEnabled && doc.status === 'pending';
  const title = `${isDraftPreview ? 'Draft: ' : ''}${doc.title} | AgentsPilot`;

  return {
    title,
    description: doc.description,
    robots: isPublished ? undefined : { index: false },
    openGraph: {
      title,
      description: doc.description,
      type: 'website',
    },
    ...(isPublished
      ? {
          metadataBase: new URL(legalSiteOrigin),
          alternates: { canonical: doc.path },
        }
      : {}),
  };
}

/**
 * Formats a registry date (`YYYY-MM-DD`) for display, e.g. "January 1, 2026".
 *
 * A fixed locale and UTC, so the machine that runs the build cannot move a
 * date or change its form. The month is a word, so the date cannot be read
 * the wrong way round by a day-first or a month-first reader.
 */
export function formatLegalDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}
