import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Providers } from './providers';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: {
    default: 'Super CRM - Enterprise Company Management',
    template: '%s | Super CRM',
  },
  description: 'Production-grade enterprise CRM for running a company end-to-end',
  keywords: ['CRM', 'HR Management', 'Payroll', 'Employee Management', 'Enterprise'],
  authors: [{ name: 'CRMX Team' }],
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
