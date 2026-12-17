import { LegalDocumentPage } from '@/components/marketing/legal/LegalDocumentPage';
import { LegalHoldingPage } from '@/components/marketing/legal/LegalHoldingPage';
import type { LegalDocumentId } from '@/lib/marketing/legal';
import { loadLegalDocument } from '@/lib/marketing/legal-loader';

/**
 * The page body for a legal document: the holding page while its status is
 * `pending`, the document once it is `published`.
 *
 * `loadLegalDocument()` checks every document and throws on a problem, which
 * fails the build. It is called for a pending document too, on purpose.
 *
 * A Server Component. It must stay one: the loader is server-only.
 */
export function LegalPage({ id }: { id: LegalDocumentId }) {
  const loaded = loadLegalDocument(id);

  return loaded.status === 'published' ? (
    <LegalDocumentPage id={id} html={loaded.html} contents={loaded.contents} />
  ) : (
    <LegalHoldingPage id={id} />
  );
}
