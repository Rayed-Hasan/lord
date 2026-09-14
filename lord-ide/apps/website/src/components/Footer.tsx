import React from 'react';

const LINKS = {
  Product: [
    { label: 'Features', href: '#features' },
    { label: 'Download', href: '#download' },
    { label: 'Changelog', href: 'https://github.com/lordide/lord-ide/releases' },
    { label: 'Roadmap', href: 'https://github.com/lordide/lord-ide/projects' },
  ],
  Developers: [
    { label: 'Documentation', href: 'https://docs.lordide.dev' },
    { label: 'GitHub', href: 'https://github.com/lordide/lord-ide' },
    { label: 'Contributing', href: 'https://github.com/lordide/lord-ide/blob/main/CONTRIBUTING.md' },
    { label: 'Agent Skills', href: 'https://docs.lordide.dev/skills' },
  ],
  Community: [
    { label: 'Discord', href: 'https://discord.gg/lordide' },
    { label: 'Twitter / X', href: 'https://x.com/lordide' },
    { label: 'Issues', href: 'https://github.com/lordide/lord-ide/issues' },
    { label: 'Discussions', href: 'https://github.com/lordide/lord-ide/discussions' },
  ],
};

export function Footer() {
  return (
    <footer className="border-t border-[#111] py-16 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-10 mb-12">
          {/* Brand */}
          <div>
            <div className="text-xl font-bold tracking-widest text-gradient mb-3">LORD IDE</div>
            <p className="text-[12px] text-[#444] leading-relaxed">
              Layer of Orchestrated Rational Development.
              The agent-first coding IDE.
            </p>
            <p className="text-[11px] text-[#333] mt-3">MIT Licensed · Open Source</p>
          </div>

          {/* Link columns */}
          {Object.entries(LINKS).map(([heading, links]) => (
            <div key={heading}>
              <h4 className="text-[11px] font-semibold text-[#555] uppercase tracking-widest mb-4">{heading}</h4>
              <ul className="space-y-2">
                {links.map(({ label, href }) => (
                  <li key={label}>
                    <a
                      href={href}
                      target={href.startsWith('http') ? '_blank' : undefined}
                      rel={href.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className="text-[13px] text-[#444] hover:text-[#d4d4d4] transition-colors"
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="border-t border-[#111] pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[12px] text-[#333]">
          <span>© 2025 LORD IDE Team. Released under the MIT License.</span>
          <span>
            Built on{' '}
            <a href="https://github.com/voideditor/void" className="hover:text-[#555] transition-colors" target="_blank" rel="noopener noreferrer">Void</a>
            {' · '}
            <a href="https://github.com/zed-industries/zed" className="hover:text-[#555] transition-colors" target="_blank" rel="noopener noreferrer">Zed</a>
            {' · '}
            <a href="https://playwright.dev" className="hover:text-[#555] transition-colors" target="_blank" rel="noopener noreferrer">Playwright</a>
            {' · '}
            <a href="https://testcontainers.com" className="hover:text-[#555] transition-colors" target="_blank" rel="noopener noreferrer">Testcontainers</a>
          </span>
        </div>
      </div>
    </footer>
  );
}
