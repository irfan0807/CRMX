import { PublicPage } from '@/components/layout/public-page';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata = { title: 'Contact' };

export default function ContactPage() {
  return (
    <PublicPage title="Contact">
      {SUPPORT_EMAIL ? (
        <p>Write to <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary underline">{SUPPORT_EMAIL}</a>.</p>
      ) : (
        <p className="text-muted-foreground">
          If your company already uses CRMX, ask your HR team or administrator. They can reset passwords and change access.
        </p>
      )}
    </PublicPage>
  );
}
