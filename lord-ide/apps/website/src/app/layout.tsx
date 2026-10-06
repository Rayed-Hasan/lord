import type { Metadata } from 'next';
import { Outfit, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const outfit = Outfit({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  title: 'LORD IDE — The Agent-First Coding IDE',
  description:
    'Layer of Orchestrated Rational Development. The IDE where agents do the work. Built-in AI agents, massive MCP hub, Playwright testing, Testcontainers, and a free CLI agent — all in one.',
  keywords: ['IDE', 'AI coding', 'agent IDE', 'developer tools', 'MCP', 'Playwright', 'Testcontainers'],
  openGraph: {
    title: 'LORD IDE — The Agent-First Coding IDE',
    description: 'The IDE where agents do the work.',
    url: 'https://lordide.dev',
    siteName: 'LORD IDE',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'LORD IDE',
    description: 'The agent-first coding IDE. Built different.',
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark scroll-smooth">
      <body className={`${outfit.variable} ${jetbrainsMono.variable} font-sans bg-[#070707] text-[#d4d4d4] antialiased selection:bg-[#c8a97e]/25 selection:text-white`}>
        {children}
      </body>
    </html>
  );
}
