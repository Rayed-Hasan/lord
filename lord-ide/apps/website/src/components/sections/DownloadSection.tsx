'use client';

import React, { useEffect, useState } from 'react';
import { Download, Monitor, Apple, TerminalSquare } from 'lucide-react';

const GITHUB_RELEASES_BASE = 'https://github.com/Rayed-Hasan/lord/releases/latest/download';

const DOWNLOADS = [
  {
    platform: 'Windows',
    icon: Monitor,
    color: '#7fb0d4',
    releases: [
      { label: 'Windows x64 (Installer)', file: 'LORD-IDE-Setup-0.1.0.exe', size: '~120 MB' },
      { label: 'Windows x64 (Portable)', file: 'LORD-IDE-Setup-0.1.0.zip', size: '~140 MB' },
    ],
  },
  {
    platform: 'macOS',
    icon: Apple,
    color: '#d4d4d4',
    releases: [
      { label: 'macOS Apple Silicon', file: 'LORD-IDE-0.1.0-arm64.dmg', size: '~130 MB' },
      { label: 'macOS Intel', file: 'LORD-IDE-0.1.0-x64.dmg', size: '~130 MB' },
    ],
  },
  {
    platform: 'Linux',
    icon: TerminalSquare,
    color: '#f97316',
    releases: [
      { label: 'AppImage (universal)', file: 'LORD-IDE-0.1.0.AppImage', size: '~140 MB' },
      { label: 'Debian / Ubuntu (.deb)', file: 'LORD-IDE-0.1.0.deb', size: '~120 MB' },
      { label: 'Fedora / RHEL (.rpm)', file: 'LORD-IDE-0.1.0.rpm', size: '~120 MB' },
    ],
  },
];

export function DownloadSection() {
  const [detectedPlatform, setDetectedPlatform] = useState('Windows x64');

  useEffect(() => {
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('mac')) setDetectedPlatform('macOS');
    else if (ua.includes('linux')) setDetectedPlatform('Linux');
    else setDetectedPlatform('Windows x64');
  }, []);
  return (
    <section id="download" className="py-24 px-6 bg-[#050505]">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-14">
          <h2 className="text-4xl font-bold mb-4">
            Download LORD IDE.{' '}
            <span className="text-gradient">It's free.</span>
          </h2>
          <p className="text-[#858585] text-lg max-w-lg mx-auto mb-4">
            Available for Windows, macOS, and Linux. No account required. No subscription.
            Free built-in agents included.
          </p>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#141e2b] border border-[#234267] text-[#7fb0d4] text-xs font-mono">
            <Monitor size={14} /> Auto-detected platform: {detectedPlatform} (Recommended installer highlighted)
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-6 mb-12">
          {DOWNLOADS.map(({ platform, icon: Icon, color, releases }) => (
            <div
              key={platform}
              className="rounded-xl border border-[#1a1a1a] bg-[#0d0d0d] overflow-hidden"
            >
              <div
                className="flex items-center gap-3 px-5 py-4 border-b border-[#1a1a1a]"
                style={{ background: `linear-gradient(90deg, ${color}0d 0%, transparent 100%)` }}
              >
                <Icon size={18} style={{ color }} strokeWidth={1.5} />
                <span className="text-[14px] font-semibold text-[#d4d4d4]">{platform}</span>
              </div>
              <div className="p-4 space-y-2">
                {releases.map(({ label, file, size }) => (
                  <a
                    key={file}
                    href={`${GITHUB_RELEASES_BASE}/${file}`}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-[#1a1a1a] bg-[#080808] hover:border-[#2a2a2a] hover:bg-[#111] transition-colors group"
                    aria-label={`Download ${label}`}
                  >
                    <div className="min-w-0">
                      <div className="text-[12px] text-[#d4d4d4] group-hover:text-white truncate">{label}</div>
                      <div className="text-[10px] text-[#444] font-mono mt-0.5">{file}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] text-[#444]">{size}</span>
                      <Download size={13} className="text-[#555] group-hover:text-[#c8a97e] transition-colors" />
                    </div>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Install via package manager */}
        <div className="rounded-xl border border-[#1a1a1a] bg-[#0d0d0d] p-6">
          <h3 className="text-[14px] font-semibold text-[#d4d4d4] mb-4">Or install via package manager</h3>
          <div className="grid sm:grid-cols-3 gap-3">
            {[
              { label: 'winget (Windows)', cmd: 'winget install LordIDE.LordIDE' },
              { label: 'Homebrew (macOS)', cmd: 'brew install --cask lord-ide' },
              { label: 'Snap (Linux)', cmd: 'snap install lord-ide' },
            ].map(({ label, cmd }) => (
              <div key={label} className="rounded-lg bg-[#080808] border border-[#1a1a1a] p-3">
                <div className="text-[10px] text-[#555] mb-1.5">{label}</div>
                <code className="text-[11px] font-mono text-[#c8a97e]">{cmd}</code>
              </div>
            ))}
          </div>
        </div>

        {/* System requirements */}
        <div className="mt-6 text-center text-[12px] text-[#444]">
          System requirements: 4 GB RAM minimum (8 GB recommended) · Node.js 20+ for full functionality ·
          Docker for Testcontainers · Rust for claw CLI agent
        </div>
      </div>
    </section>
  );
}
