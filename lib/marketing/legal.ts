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
 * @module lib/marketing/legal
 */

import type { Metadata } from 'next';

export type LegalDocumentId = 'privacy' | 'terms';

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

export const legalDocuments: Record<LegalDocumentId, LegalDocument> = {
  privacy: {
    id: 'privacy',
    title: 'Privacy Policy',
    path: '/privacy',
    description: 'The AgentsPilot Privacy Policy.',
    status: 'pending',
    lastUpdated: null,
    effectiveDate: null,
  },
  terms: {
    id: 'terms',
    title: 'Terms of Service',
    path: '/terms',
    description: 'The AgentsPilot Terms of Service.',
    status: 'pending',
    lastUpdated: null,
    effectiveDate: null,
  },
};

/** The support address shown with the legal links and on the legal pages. */
export const supportEmail = 'support@agentspilot.ai';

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
 * Anything that is not `published` is kept out of search results.
 */
export function legalMetadata(id: LegalDocumentId): Metadata {
  const doc = legalDocuments[id];
  const title = `${doc.title} | AgentsPilot`;

  return {
    title,
    description: doc.description,
    robots: doc.status === 'published' ? undefined : { index: false },
    openGraph: {
      title,
      description: doc.description,
      type: 'website',
    },
  };
}
