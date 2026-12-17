import type { Metadata } from 'next';
import { LegalPage } from '@/components/marketing/legal/LegalPage';
import { legalMetadata } from '@/lib/marketing/legal';

// Static, or the build fails: the document is read and checked at build time only.
export const dynamic = 'error';

export const metadata: Metadata = legalMetadata('privacy');

export default function PrivacyPage() {
  return <LegalPage id="privacy" />;
}
