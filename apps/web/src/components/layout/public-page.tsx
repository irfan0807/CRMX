import Link from 'next/link';

/** A plain page that anyone can open without signing in. */
export function PublicPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="container flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center space-x-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground">CX</span>
            <span className="text-xl font-bold">Super CRM</span>
          </Link>
          <Link href="/login" className="text-sm font-medium hover:text-primary">Sign In</Link>
        </div>
      </header>
      <main className="container max-w-2xl flex-1 space-y-4 py-12">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {children}
      </main>
    </div>
  );
}

/** Legal text comes from the company running CRMX. Until it is set, this says so. */
export function LegalPage({ title, url }: { title: string; url?: string }) {
  return (
    <PublicPage title={title}>
      {url ? (
        <p>
          Read the current version at{' '}
          <a href={url} className="text-primary underline" rel="noopener noreferrer">{new URL(url).hostname}</a>.
        </p>
      ) : (
        <p className="text-muted-foreground">
          This document has not been published here yet. Ask the company that gave you access to CRMX for a copy.
        </p>
      )}
    </PublicPage>
  );
}
