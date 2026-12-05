'use client';

import React, { useEffect, useState } from 'react';
import { X, Settings, Sun, Moon } from 'lucide-react';

export interface IdeSettings {
  theme: 'dark' | 'light';
  provider: 'lord-free' | 'anthropic' | 'openai' | 'google' | 'groq' | 'ollama';
  apiKey: string;
  ollamaUrl: string;
  fontSize: number;
}

const DEFAULT_SETTINGS: IdeSettings = {
  theme: 'dark',
  provider: 'lord-free',
  apiKey: '',
  ollamaUrl: 'http://localhost:11434',
  fontSize: 13,
};

export function loadIdeSettings(): IdeSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem('lord_ide_settings');
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<IdeSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  settings: IdeSettings;
  onChange: (next: IdeSettings) => void;
}) {
  const [draft, setDraft] = useState<IdeSettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings, open]);

  if (!open) return null;

  const save = () => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('lord_ide_settings', JSON.stringify(draft));
      document.documentElement.setAttribute('data-theme', draft.theme);
    }
    onChange(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-popover border border-popover-border rounded-lg shadow-2xl overflow-hidden text-ui-sm"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-header border-b border-border">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <Settings size={14} className="text-brand" />
            <span>LORD IDE Settings & BYOA</span>
          </div>
          <button onClick={onClose} className="text-foreground-subtle hover:text-foreground">
            <X size={15} />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <span className="text-foreground">Color Theme</span>
            <div className="flex gap-1.5">
              {(['dark', 'light'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setDraft((d) => ({ ...d, theme: t }))}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-ui-xs capitalize ${
                    draft.theme === t
                      ? 'bg-brand/15 border-brand text-brand font-medium'
                      : 'bg-surface border-border text-foreground-subtle'
                  }`}
                >
                  {t === 'dark' ? <Moon size={12} /> : <Sun size={12} />}
                  <span>{t}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-ui-xs text-foreground-subtle">Default AI Provider (BYOA)</span>
            <select
              value={draft.provider}
              onChange={(e) => setDraft((d) => ({ ...d, provider: e.target.value as IdeSettings['provider'] }))}
              className="bg-input border border-input-border rounded px-2.5 py-1.5 text-ui-sm text-foreground outline-none"
            >
              <option value="lord-free">LORD Free (Built-in)</option>
              <option value="anthropic">Anthropic (Claude)</option>
              <option value="openai">OpenAI (GPT)</option>
              <option value="google">Google (Gemini)</option>
              <option value="groq">Groq</option>
              <option value="ollama">Ollama (Local / Heretic)</option>
            </select>
          </label>

          {draft.provider !== 'lord-free' && draft.provider !== 'ollama' && (
            <label className="flex flex-col gap-1">
              <span className="text-ui-xs text-foreground-subtle">API Key</span>
              <input
                type="password"
                value={draft.apiKey}
                onChange={(e) => setDraft((d) => ({ ...d, apiKey: e.target.value }))}
                placeholder="sk-..."
                className="bg-input border border-input-border rounded px-2.5 py-1.5 text-ui-sm text-foreground outline-none"
              />
            </label>
          )}

          {draft.provider === 'ollama' && (
            <label className="flex flex-col gap-1">
              <span className="text-ui-xs text-foreground-subtle">Ollama Endpoint</span>
              <input
                type="text"
                value={draft.ollamaUrl}
                onChange={(e) => setDraft((d) => ({ ...d, ollamaUrl: e.target.value }))}
                className="bg-input border border-input-border rounded px-2.5 py-1.5 text-ui-sm text-foreground outline-none"
              />
            </label>
          )}

          <label className="flex items-center justify-between">
            <span className="text-foreground">Editor Font Size</span>
            <input
              type="number"
              min={11}
              max={20}
              value={draft.fontSize}
              onChange={(e) => setDraft((d) => ({ ...d, fontSize: Number(e.target.value) || 13 }))}
              className="w-20 bg-input border border-input-border rounded px-2 py-1 text-ui-sm text-foreground outline-none"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 px-4 py-2.5 bg-header border-t border-border">
          <button
            onClick={onClose}
            className="px-3 py-1 rounded bg-surface hover:bg-surface-hover border border-border text-ui-xs text-foreground"
          >
            Cancel
          </button>
          <button
            onClick={save}
            className="px-3 py-1 rounded bg-primary text-primary-foreground text-ui-xs font-medium"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}
