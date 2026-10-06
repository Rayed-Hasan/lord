'use client';
import React, { useState, useEffect } from 'react';
import { Menu, X } from 'lucide-react';

const NAV_LINKS = [
  { label: 'Features', href: '#features' },
  { label: 'Agents', href: '#agents' },
  { label: 'MCP Hub', href: '#mcp' },
  { label: 'Testing', href: '#testing' },
  { label: 'Docs', href: 'https://docs.lordide.dev' },
  { label: 'GitHub', href: 'https://github.com/lordide/lord-ide' },
];

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);

  return (
    <header
      className={`fixed top-4 left-0 right-0 z-50 transition-all duration-300 px-4`}
    >
      <nav className={`max-w-5xl mx-auto px-6 h-14 rounded-full flex items-center justify-between border transition-all duration-300 ${
        scrolled
          ? 'bg-[#0f0f11]/85 backdrop-blur-xl border-[#2a2a2e] shadow-2xl shadow-black/80'
          : 'bg-[#121215]/60 backdrop-blur-md border-[#222226]'
      }`} aria-label="Main navigation">
        {/* Logo */}
        <a href="#" className="flex items-center gap-2 group" aria-label="LORD IDE home">
          <span className="text-lg font-bold tracking-widest text-gradient">LORD</span>
          <span className="text-[10px] text-[#6b6b6b] uppercase tracking-wider font-mono">IDE</span>
        </a>

        {/* Desktop links */}
        <div className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              target={link.href.startsWith('http') ? '_blank' : undefined}
              rel={link.href.startsWith('http') ? 'noopener noreferrer' : undefined}
              className="px-3 py-1.5 text-[13px] text-[#858585] hover:text-[#d4d4d4] rounded transition-colors"
            >
              {link.label}
            </a>
          ))}
        </div>

        {/* CTA */}
        <div className="hidden md:flex items-center gap-3">
          <a
            href="#download"
            className="px-4 py-2 text-[13px] font-medium rounded bg-[#c8a97e] text-[#0a0a0a] hover:bg-[#d4b98e] transition-colors"
          >
            Download Free
          </a>
        </div>

        {/* Mobile menu toggle */}
        <button
          className="md:hidden text-[#858585] hover:text-[#d4d4d4] p-1"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </nav>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="md:hidden bg-[#111] border-b border-[#1f1f1f] px-6 py-4 flex flex-col gap-3">
          {NAV_LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="text-[14px] text-[#858585] hover:text-[#d4d4d4] transition-colors py-1"
            >
              {link.label}
            </a>
          ))}
          <a
            href="#download"
            onClick={() => setMenuOpen(false)}
            className="mt-2 px-4 py-2 text-[13px] font-medium rounded bg-[#c8a97e] text-[#0a0a0a] text-center hover:bg-[#d4b98e] transition-colors"
          >
            Download Free
          </a>
        </div>
      )}
    </header>
  );
}
