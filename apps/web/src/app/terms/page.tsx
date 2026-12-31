import { LegalPage } from '@/components/layout/public-page';
import { TERMS_URL } from '@/lib/site';

export const metadata = { title: 'Terms of Service' };

export default function TermsPage() {
  return <LegalPage title="Terms of Service" url={TERMS_URL} />;
}
