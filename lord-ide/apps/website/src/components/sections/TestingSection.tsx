import React from 'react';
import { FlaskConical, Container, Globe } from 'lucide-react';

export function TestingSection() {
  return (
    <section id="testing" className="py-24 px-6 bg-[#050505]">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-16">
          <h2 className="text-4xl font-bold mb-4">
            Testing that <span className="text-gradient">actually runs.</span>
          </h2>
          <p className="text-[#858585] text-lg max-w-xl mx-auto">
            Not a plugin. Not an add-on. LORD's testing layer is a core runtime — Playwright and Testcontainers fully integrated from day one.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {/* Playwright */}
          <div className="rounded-xl border border-[#1a1a1a] bg-[#0d0d0d] p-6">
            <div className="w-10 h-10 rounded-xl bg-[#4ec99415] flex items-center justify-center mb-5">
              <Globe size={20} color="#4ec994" strokeWidth={1.5} />
            </div>
            <h3 className="text-[16px] font-semibold text-[#d4d4d4] mb-3">Microsoft Playwright</h3>
            <ul className="space-y-2 text-[13px] text-[#666]">
              {[
                'Visual trace viewer built in',
                'Record-and-playback browser flows',
                'Chromium, Firefox, WebKit',
                'Agent generates tests from natural language',
                'Screenshots & video on failure',
                'CI-ready out of the box',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="text-[#4ec994] shrink-0">›</span> {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Testcontainers Node */}
          <div className="rounded-xl border border-[#1a1a1a] bg-[#0d0d0d] p-6">
            <div className="w-10 h-10 rounded-xl bg-[#7fb0d415] flex items-center justify-center mb-5">
              <Container size={20} color="#7fb0d4" strokeWidth={1.5} />
            </div>
            <h3 className="text-[16px] font-semibold text-[#d4d4d4] mb-3">Testcontainers · Node.js</h3>
            <ul className="space-y-2 text-[13px] text-[#666]">
              {[
                'PostgreSQL, Redis, MongoDB, MySQL',
                'Generic container support',
                'Automatic teardown after tests',
                'Vitest + Jest integration helpers',
                'Pre-built stack presets (web-app, api-only, etc.)',
                'Works locally and in CI',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="text-[#7fb0d4] shrink-0">›</span> {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Testcontainers .NET */}
          <div className="rounded-xl border border-[#1a1a1a] bg-[#0d0d0d] p-6">
            <div className="w-10 h-10 rounded-xl bg-[#a78bfa15] flex items-center justify-center mb-5">
              <FlaskConical size={20} color="#a78bfa" strokeWidth={1.5} />
            </div>
            <h3 className="text-[16px] font-semibold text-[#d4d4d4] mb-3">Testcontainers · .NET</h3>
            <ul className="space-y-2 text-[13px] text-[#666]">
              {[
                'xUnit, NUnit, MSTest support',
                'Agent generates test class scaffolds',
                'SQL Server, PostgreSQL, Redis',
                'RabbitMQ, MongoDB, MySQL',
                'IAsyncLifetime fixtures',
                'NuGet install commands generated',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="text-[#a78bfa] shrink-0">›</span> {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Code sample */}
        <div className="mt-10 rounded-xl border border-[#1a1a1a] bg-[#080808] overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-[#1a1a1a] bg-[#0d0d0d]">
            <span className="w-2 h-2 rounded-full bg-[#4ec994]" />
            <span className="text-[11px] font-mono text-[#555]">integration/db.test.ts</span>
          </div>
          <pre className="px-6 py-5 text-[12px] font-mono text-[#888] leading-6 overflow-x-auto">
            <span className="text-[#7fb0d4]">import</span> {`{ startPostgres, getPostgresUrl } `}
            <span className="text-[#7fb0d4]">from</span>{' '}
            <span className="text-[#4ec994]">'@lord/testing/testcontainers'</span>{`;

`}
            <span className="text-[#c8a97e]">describe</span>{`('User repository', () => {
  `}
            <span className="text-[#7fb0d4]">let</span>{` pg: StartedPostgreSqlContainer;

  `}
            <span className="text-[#c8a97e]">beforeAll</span>{`(async () => {
    pg = `}<span className="text-[#7fb0d4]">await</span>{` `}
            <span className="text-[#4ec994]">startPostgres</span>
            {`({ database: 'app_test' });
  });

  `}
            <span className="text-[#c8a97e]">it</span>
            {`('creates and retrieves a user', async () => {
    `}
            <span className="text-[#7fb0d4]">const</span>
            {` url = `}
            <span className="text-[#4ec994]">getPostgresUrl</span>
            {`(pg);
    `}
            <span className="text-[#555]">// real postgres, real queries</span>
            {`
    `}
            <span className="text-[#c8a97e]">expect</span>
            {`(url).toMatch(/^postgres/);
  });
});`}
          </pre>
        </div>
      </div>
    </section>
  );
}
