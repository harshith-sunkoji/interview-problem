import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/components/AuthProvider';

export const metadata: Metadata = {
  title: 'Stop-Loss Claims Monitor',
  description: 'Specific stop-loss spend tracking, claim versioning, and deductible alerts.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans text-[#1A133A]">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
