'use client';

import React, { useState } from 'react';
import { Flame, FileCode2, Play, Loader2 } from 'lucide-react';

type HereticProfile = 'default' | 'noslop' | 'nosyco' | 'nohumor' | 'emotions' | 'terse';

export function HereticPanel() {
  const [model, setModel] = useState('Qwen/Qwen3-4B-Instruct-2507');
  const [profile, setProfile] = useState<HereticProfile>('default');
  const [quantization, setQuantization] = useState<'none' | '4bit' | '8bit'>('4bit');
  const [ollamaTag, setOllamaTag] = useState('qwen3-heretic:latest');
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState('Heretic (p-e-w) training-free LLM steering ready.');

  const callHeretic = async (action: string, params: Record<string, unknown> = {}) => {
    setLoading(true);
    try {
      const res = await fetch('/api/heretic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, params }),
      });
      const data = (await res.json()) as unknown;
      setOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setOutput(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-3 flex flex-col gap-3 text-ui-sm">
      <div className="flex items-center gap-2 text-foreground font-medium">
        <Flame size={14} className="text-brand" />
        <span>Heretic Model Lab</span>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-ui-xs text-foreground-subtle">Hugging Face Model / Local Path</span>
        <input
          type="text"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="bg-input border border-input-border rounded-md px-2 py-1 text-ui-xs text-foreground outline-none focus:border-input-border-focused"
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-ui-xs text-foreground-subtle">Profile</span>
          <select
            value={profile}
            onChange={(e) => setProfile(e.target.value as HereticProfile)}
            className="bg-input border border-input-border rounded-md px-2 py-1 text-ui-xs text-foreground outline-none"
          >
            <option value="default">default (uncensored)</option>
            <option value="noslop">noslop</option>
            <option value="nosyco">nosyco</option>
            <option value="nohumor">nohumor</option>
            <option value="emotions">emotions</option>
            <option value="terse">terse</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-ui-xs text-foreground-subtle">Quantization</span>
          <select
            value={quantization}
            onChange={(e) => setQuantization(e.target.value as 'none' | '4bit' | '8bit')}
            className="bg-input border border-input-border rounded-md px-2 py-1 text-ui-xs text-foreground outline-none"
          >
            <option value="4bit">4bit</option>
            <option value="8bit">8bit</option>
            <option value="none">none</option>
          </select>
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <button
          disabled={loading}
          onClick={() => void callHeretic('status')}
          className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-surface hover:bg-surface-hover border border-border text-ui-xs text-foreground"
        >
          <span>Check Heretic CLI Status</span>
          {loading ? <Loader2 size={12} className="animate-spin text-brand" /> : <Play size={12} className="text-brand" />}
        </button>
        <button
          disabled={loading}
          onClick={() => void callHeretic('generateConfig', { profile, quantization })}
          className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-surface hover:bg-surface-hover border border-border text-ui-xs text-foreground"
        >
          <span>Generate config.toml</span>
          <FileCode2 size={12} className="text-brand" />
        </button>
        <button
          disabled={loading}
          onClick={() => void callHeretic('ollamaTarget', { localModelPath: `./${ollamaTag}`, ollamaTag })}
          className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-surface hover:bg-surface-hover border border-border text-ui-xs text-foreground"
        >
          <span>Build Ollama BYOA Target</span>
          <FileCode2 size={12} className="text-brand" />
        </button>
        <button
          disabled={loading}
          onClick={() => void callHeretic('ablate', { model, profile, quantization })}
          className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-brand text-white text-ui-xs font-medium hover:opacity-90 disabled:opacity-50"
        >
          <Flame size={12} />
          <span>Run Heretic Ablation</span>
        </button>
      </div>

      <input
        type="text"
        value={ollamaTag}
        onChange={(e) => setOllamaTag(e.target.value)}
        placeholder="Ollama tag (e.g. qwen3-heretic:latest)"
        className="bg-input border border-input-border rounded-md px-2 py-1 text-ui-xs text-foreground outline-none"
      />

      <pre className="bg-background border border-border rounded-md p-2 text-ui-xs text-foreground-subtle overflow-auto max-h-48 whitespace-pre-wrap break-all">
        {output}
      </pre>
    </div>
  );
}
