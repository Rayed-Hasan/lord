import React from 'react';
import { Check, X, Minus } from 'lucide-react';

type CellValue = boolean | 'partial' | string;

const ROWS: { feature: string; cursor: CellValue; kiro: CellValue; void: CellValue; devin: CellValue; lord: CellValue }[] = [
  { feature: 'Agent-first architecture',  cursor: false,     kiro: 'partial', void: 'partial', devin: true,     lord: true },
  { feature: 'Free built-in AI',          cursor: false,     kiro: false,     void: false,     devin: false,    lord: true },
  { feature: 'BYOA (any provider)',        cursor: 'partial', kiro: false,     void: false,     devin: false,    lord: true },
  { feature: 'CLI agent in terminal',      cursor: false,     kiro: false,     void: false,     devin: true,     lord: true },
  { feature: 'MCP hub (pre-configured)',   cursor: false,     kiro: 'partial', void: false,     devin: false,    lord: true },
  { feature: 'Playwright core',            cursor: false,     kiro: false,     void: false,     devin: false,    lord: true },
  { feature: 'Testcontainers core',        cursor: false,     kiro: false,     void: false,     devin: false,    lord: true },
  { feature: '1,400+ public API registry', cursor: false,    kiro: false,     void: false,     devin: false,    lord: true },
  { feature: 'Agent skills / macros',      cursor: 'partial', kiro: true,     void: false,     devin: false,    lord: true },
  { feature: 'Open source core',           cursor: false,     kiro: false,     void: true,      devin: false,    lord: true },
  { feature: 'Desktop app (Win/Mac/Linux)', cursor: true,    kiro: false,     void: true,      devin: false,    lord: true },
];

function Cell({ value }: { value: CellValue }) {
  if (value === true) return <Check size={15} className="text-[#4ec994] mx-auto" aria-label="Yes" />;
  if (value === false) return <X size={15} className="text-[#3a3a3a] mx-auto" aria-label="No" />;
  if (value === 'partial') return <Minus size={15} className="text-[#f97316] mx-auto" aria-label="Partial" />;
  return <span className="text-[12px] text-[#666]">{value}</span>;
}

export function ComparisonTable() {
  return (
    <section className="py-24 px-6">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-12">
          <h2 className="text-4xl font-bold mb-4">
            How LORD <span className="text-gradient">stacks up.</span>
          </h2>
          <p className="text-[#858585] text-lg">A direct comparison against the tools developers use today.</p>
        </div>

        <div className="rounded-xl border border-[#1a1a1a] overflow-hidden">
          <table className="w-full text-[13px]" role="table" aria-label="IDE feature comparison">
            <thead>
              <tr className="border-b border-[#1a1a1a] bg-[#0d0d0d]">
                <th className="text-left px-5 py-3 font-medium text-[#555] w-48">Feature</th>
                {['Cursor', 'Kiro', 'Void', 'Devin', 'LORD'].map((name) => (
                  <th
                    key={name}
                    className={`px-4 py-3 font-semibold text-center ${name === 'LORD' ? 'text-[#c8a97e]' : 'text-[#555]'}`}
                    scope="col"
                  >
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row, i) => (
                <tr
                  key={row.feature}
                  className={`border-b border-[#111] ${i % 2 === 0 ? 'bg-[#080808]' : 'bg-[#0a0a0a]'}`}
                >
                  <td className="px-5 py-3 text-[#858585]">{row.feature}</td>
                  <td className="px-4 py-3 text-center"><Cell value={row.cursor} /></td>
                  <td className="px-4 py-3 text-center"><Cell value={row.kiro} /></td>
                  <td className="px-4 py-3 text-center"><Cell value={row.void} /></td>
                  <td className="px-4 py-3 text-center"><Cell value={row.devin} /></td>
                  <td className="px-4 py-3 text-center bg-[#c8a97e08] border-l border-[#c8a97e15]">
                    <Cell value={row.lord} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-[#333] mt-3 text-center">
          ✓ Yes · — Partial · ✗ No · Based on publicly available information as of 2025
        </p>
      </div>
    </section>
  );
}
