import { LegalPage } from '@/components/layout/public-page';
import { PRIVACY_URL } from '@/lib/site';

export const metadata = { title: 'Privacy Policy' };

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" url={PRIVACY_URL} />;
}
