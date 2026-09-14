// LORD IDE — Config manager
// Persists user configuration to ~/.lord-ide/config.json

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { homedir } from 'os';
import type { LordConfig } from '../types/index.js';
import { safeJsonParse, deepClone } from '../utils/index.js';
import { DEFAULT_MODELS } from '../constants/index.js';

export const DEFAULT_CONFIG: LordConfig = {
  defaultProvider: 'lord-free',
  providers: [
    {
      provider: 'lord-free',
      model: DEFAULT_MODELS['lord-free'] ?? 'lord-v1',
    },
  ],
  mcpServers: [],
  telemetryEnabled: false,
  autoUpdateEnabled: true,
  theme: 'dark',
};

export class LordConfigManager {
  private readonly configPath: string;
  private config: LordConfig;

  constructor(configDir?: string) {
    const dir = configDir ?? join(homedir(), '.lord-ide');
    this.configPath = join(dir, 'config.json');
    this.config = deepClone(DEFAULT_CONFIG);
    this.load();
  }

  private load(): void {
    if (!existsSync(this.configPath)) {
      try {
        this.save();
      } catch {
        // Read-only filesystem (e.g. restricted env) — keep in-memory defaults
      }
      return;
    }
    try {
      const raw = readFileSync(this.configPath, 'utf-8');
      const parsed = safeJsonParse<LordConfig>(raw);
      if (parsed) {
        this.config = { ...deepClone(DEFAULT_CONFIG), ...parsed };
      }
    } catch {
      // Corrupt config — fall back to defaults
      this.config = deepClone(DEFAULT_CONFIG);
    }
  }

  save(): void {
    const dir = dirname(this.configPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf-8');
  }

  get(): LordConfig {
    return deepClone(this.config);
  }

  set(updates: Partial<LordConfig>): void {
    this.config = { ...this.config, ...updates };
    try {
      this.save();
    } catch {
      // Persist failures shouldn't crash the IDE session
    }
  }

  getDefaultProvider() {
    return this.config.providers.find((p) => p.provider === this.config.defaultProvider);
  }
}
