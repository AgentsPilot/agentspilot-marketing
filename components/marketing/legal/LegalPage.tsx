import { LegalDocumentPage } from '@/components/marketing/legal/LegalDocumentPage';
import { LegalHoldingPage } from '@/components/marketing/legal/LegalHoldingPage';
import type { LegalDocumentId } from '@/lib/marketing/legal';
import { loadLegalDocument } from '@/lib/marketing/legal-loader';

/**
 * The page body for a legal document: the holding page while its status is
 * `pending`, the document once it is `published`, and the document marked as
 * a draft for a `preview` result (only while the draft preview exists).
 *
 * `loadLegalDocument()` checks every document and throws on a problem, which
 * fails the build. It is called for a pending document too, on purpose.
 *
 * A Server Component. It must stay one: the loader is server-only.
 */
export function LegalPage({ id }: { id: LegalDocumentId }) {
  const loaded = loadLegalDocument(id);

  switch (loaded.status) {
    case 'pending':
      return <LegalHoldingPage id={id} />;
    case 'published':
      return <LegalDocumentPage id={id} html={loaded.html} contents={loaded.contents} />;
    case 'preview':
      return <LegalDocumentPage id={id} html={loaded.html} contents={loaded.contents} isPreview />;
    default: {
      // Exhaustive on purpose: a status nobody handled must not fall through
      // into a branch that renders HTML. A new status fails to compile here.
      const unhandled: never = loaded;
      void unhandled;
      throw new Error('Legal page: unhandled document status');
    }
  }
}
