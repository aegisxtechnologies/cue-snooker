import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { connection } from 'next/server';
import './globals.css';
import './cue-board.css';

// Inter is the phone app's typeface too.
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Every page is rendered per request, so each one carries that request's script nonce (src/middleware.ts). A page built ahead
  // of time would have scripts without the nonce, and the security policy would block them.
  await connection();
  return (
    <html lang="en">
      <body className={`${inter.variable} ${jetBrainsMono.variable} font-sans`}>
        {children}
      </body>
    </html>
  );
}
