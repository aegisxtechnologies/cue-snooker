import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const dmSans = DM_Sans({ 
  subsets: ['latin'], 
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetBrainsMono = JetBrains_Mono({ 
  subsets: ['latin'], 
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

// A staging or preview deployment asks search engines to skip it (next.config.mjs sends the same instruction as a header).
const keepOutOfSearch = process.env.APP_ENV === 'staging' || process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'development';

export const metadata: Metadata = {
  title: 'CueCloud — Snooker Management',
  description: 'CueCloud runs your snooker club: tables, bills, staff and daily reports in one place.',
  ...(keepOutOfSearch ? { robots: { index: false, follow: false } } : {}),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${dmSans.variable} ${jetBrainsMono.variable} font-sans`}>
        {children}
      </body>
    </html>
  );
}
