import { PublicPage } from '@/components/layout/public-page';

export const metadata = { title: 'Security' };

export default function SecurityPage() {
  return (
    <PublicPage title="Security">
      <ul className="list-disc space-y-2 pl-5">
        <li>Each company&apos;s records are kept apart from every other company&apos;s.</li>
        <li>What a person can see and do depends on the role their administrator gives them.</li>
        <li>Passwords are stored only as a one-way hash, and repeated wrong attempts are slowed down.</li>
        <li>Signing out, changing a password or leaving the company ends a person&apos;s sessions.</li>
        <li>Changes to people, pay and access are recorded in an audit log that administrators can read.</li>
      </ul>
    </PublicPage>
  );
}
