import type { Metadata } from 'next';
import { LegalHoldingPage } from '@/components/marketing/legal/LegalHoldingPage';
import { legalMetadata } from '@/lib/marketing/legal';

export const metadata: Metadata = legalMetadata('privacy');

export default function PrivacyPage() {
  return <LegalHoldingPage id="privacy" />;
}
