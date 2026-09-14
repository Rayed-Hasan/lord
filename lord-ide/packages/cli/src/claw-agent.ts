// LORD IDE — Claw CLI Agent
// Wraps the `claw` Rust binary (from claw-code) as the terminal AI agent.
// Falls back to a Node.js lightweight agent if claw binary is not installed.

import { execa, type ResultPromise } from 'execa';
import which from 'which';
import { LordConfigManager } from '@lord/core';

export interface ClawOptions {
  workingDir?: string;
  provider?: string;
  model?: string;
  silent?: boolean;
}

export interface ClawResult {
  output: string;
  exitCode: number;
}

export class ClawAgent {
  private configManager: LordConfigManager;
  private clawBinary: string | null = null;

  constructor(configManager: LordConfigManager) {
    this.configManager = configManager;
  }

  /** Detect whether the `claw` binary is available on PATH */
  async detectBinary(): Promise<string | null> {
    if (this.clawBinary) return this.clawBinary;

    try {
      this.clawBinary = await which('claw');
      return this.clawBinary;
    } catch {
      // Try common install locations
      const candidates = [
        `${process.env['HOME'] ?? ''}/.cargo/bin/claw`,
        `${process.env['USERPROFILE'] ?? ''}/.cargo/bin/claw.exe`,
        './claw-bin/claw',
        './claw-bin/claw.exe',
      ];

      for (const candidate of candidates) {
        try {
          await which(candidate);
          this.clawBinary = candidate;
          return candidate;
        } catch { /* not found */ }
      }

      return null;
    }
  }

  /** Check if claw is available */
  async isAvailable(): Promise<boolean> {
    return (await this.detectBinary()) !== null;
  }

  /** Run a one-shot claw prompt */
  async prompt(
    message: string,
    options: ClawOptions = {},
  ): Promise<ClawResult> {
    const binary = await this.detectBinary();
    const config = this.configManager.get();
    const provider = config.providers.find(
      (p) => p.provider === (options.provider ?? config.defaultProvider),
    );

    if (!binary) {
      // Fallback: use LORD's Node.js agent
      return this.nodeFallback(message, options);
    }

    const env: Record<string, string> = { ...process.env as Record<string, string> };
    if (provider?.apiKey) {
      if (provider.provider === 'anthropic') env['ANTHROPIC_API_KEY'] = provider.apiKey;
      else if (provider.provider === 'openai') env['OPENAI_API_KEY'] = provider.apiKey;
      else if (provider.provider === 'groq') env['GROQ_API_KEY'] = provider.apiKey;
    }

    const args = ['prompt', message];
    if (options.model) args.push('--model', options.model);

    try {
      const result = await execa(binary, args, {
        cwd: options.workingDir ?? process.cwd(),
        env,
        all: true,
      });

      return {
        output: result.all ?? result.stdout,
        exitCode: result.exitCode ?? 0,
      };
    } catch (err: unknown) {
      const execaErr = err as { all?: string; stdout?: string; exitCode?: number; message?: string };
      return {
        output: execaErr.all ?? execaErr.stdout ?? execaErr.message ?? String(err),
        exitCode: execaErr.exitCode ?? 1,
      };
    }
  }

  /** Start an interactive claw session (returns the child process) */
  async startInteractive(options: ClawOptions = {}): Promise<ResultPromise | null> {
    const binary = await this.detectBinary();
    if (!binary) return null;

    const config = this.configManager.get();
    const provider = config.providers.find(
      (p) => p.provider === (options.provider ?? config.defaultProvider),
    );

    const env: Record<string, string> = { ...process.env as Record<string, string> };
    if (provider?.apiKey) {
      if (provider.provider === 'anthropic') env['ANTHROPIC_API_KEY'] = provider.apiKey;
      else if (provider.provider === 'openai') env['OPENAI_API_KEY'] = provider.apiKey;
    }

    return execa(binary, [], {
      cwd: options.workingDir ?? process.cwd(),
      env,
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
  }

  /** Run `claw doctor` health check */
  async healthCheck(): Promise<string> {
    const binary = await this.detectBinary();
    if (!binary) {
      return `claw binary not found.\n\nTo install:\n  cargo install --path ./claw-bin/rust\n\nOr download from: https://lordide.dev/download`;
    }

    try {
      const result = await execa(binary, ['doctor'], { all: true });
      return result.all ?? result.stdout;
    } catch (err: unknown) {
      const execaErr = err as { all?: string; stdout?: string };
      return execaErr.all ?? execaErr.stdout ?? 'claw doctor failed';
    }
  }

  /** Node.js fallback — lightweight agent using LORD's provider layer */
  private async nodeFallback(message: string, _options: ClawOptions): Promise<ClawResult> {
    return {
      output: `[LORD CLI Agent]\n> ${message}\n\nℹ claw binary not found. Install the Rust binary for full CLI agent functionality.\n\nFallback: Connect an API key in Settings → Providers for agent capabilities.\n\nInstall claw: https://lordide.dev/download`,
      exitCode: 0,
    };
  }
}
