import type {Metadata} from 'next';
import {Inter, Geist, Geist_Mono} from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-inter',
});

const geist = Geist({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-geist',
});

const geistMono = Geist_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-geist-mono',
});

export const metadata: Metadata = {
  title: 'FinMotion Studio',
  description: 'Turn verified financial filings and economic data into 9:16 explainer Reels.',
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en" className={`${inter.variable} ${geist.variable} ${geistMono.variable}`}>
      <body className="bg-paper-bg text-text-primary font-body antialiased selection:bg-cobalt-tint selection:text-on-cobalt-tint">
        {children}
      </body>
    </html>
  );
}
