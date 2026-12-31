'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { Header } from '@/components/layout/header';
import { mayOpen, navItemFor } from '@/components/layout/nav';
import { Sidebar } from '@/components/layout/sidebar';
import { cn } from '@/lib/utils';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading, reloadUser } = useAuthStore();
  const { sidebarCollapsed } = useUIStore();
  // The saved session is read from localStorage after the first render.
  // Until that has happened, isAuthenticated is still its default (false).
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    const unsubscribe = useAuthStore.persist.onFinishHydration(() => setHasHydrated(true));
    setHasHydrated(useAuthStore.persist.hasHydrated());
    return unsubscribe;
  }, []);

  useEffect(() => {
    // Check if user is authenticated, once the saved session has been loaded
    if (hasHydrated && !isLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [hasHydrated, isAuthenticated, isLoading, router]);

  // The menu follows the role as it is now, not as it was at sign-in.
  useEffect(() => {
    if (hasHydrated && isAuthenticated) reloadUser();
  }, [hasHydrated, isAuthenticated, reloadUser]);

  // Show loading state
  if (!hasHydrated || isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  // Don't render anything if not authenticated
  if (!isAuthenticated) {
    return null;
  }

  const page = navItemFor(pathname);
  const allowed = !page || mayOpen(page, user);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar />
      <main
        className={cn(
          'min-h-screen min-w-0 transition-all duration-300',
          sidebarCollapsed ? 'md:ml-[70px]' : 'md:ml-64'
        )}
      >
        {allowed ? children : (
          <>
            <Header title={page?.title} />
            <p className="p-6 text-muted-foreground">Your role does not include this page. If you need it, ask your company&apos;s administrator.</p>
          </>
        )}
      </main>
    </div>
  );
}
