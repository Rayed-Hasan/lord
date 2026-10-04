// LORD IDE — Plugin User Config Expansion (Phase 7.9)
// `${user_config.key}` template variables in plugin manifests: commands, MCP
// server args/env, and defaults are expanded from user-provided config with
// optional defaults (`${user_config.key:-fallback}`). ZCode userConfig
// expansion in plugin.json inspired.

import type { PluginManifest } from '../manifest/index.js';

const REFERENCE = /\$\{user_config\.([\w-]+)(?::-([^}]*))?\}/g;

export class MissingConfigError extends Error {
  constructor(public readonly key: string) {
    super(`Missing required user config: ${user_config_placeholder(key)} — set it in the plugin's settings`);
    this.name = 'MissingConfigError';
  }
}

function user_config_placeholder(key: string): string {
  return `\${user_config.${key}}`;
}

/**
 * Expand every `${user_config.key}` reference in a string.
 * - `key:-default` uses the default when unset/empty.
 * - A required key (no default) that is unset throws MissingConfigError.
 * - `strict: false` replaces missing keys with an empty string instead.
 */
export function expandUserConfig(
  value: string,
  config: Record<string, string>,
  options: { strict?: boolean } = {},
): string {
  const strict = options.strict ?? true;
  return value.replace(REFERENCE, (_match, key: string, fallback: string | undefined) => {
    const provided = config[key];
    if (provided !== undefined && provided !== '') return provided;
    if (fallback !== undefined) return fallback;
    if (!strict) return '';
    throw new MissingConfigError(key);
  });
}

/** Collect all `${user_config.*}` keys referenced anywhere in the manifest. */
export function collectConfigKeys(manifest: PluginManifest): string[] {
  const keys = new Set<string>();
  const scan = (text: string): void => {
    for (const match of text.matchAll(REFERENCE)) keys.add(match[1]!);
  };

  for (const command of manifest.contributes.commands ?? []) {
    scan(command.prompt);
    if (command.description) scan(command.description);
  }
  for (const server of manifest.contributes.mcpServers ?? []) {
    scan(server.command);
    for (const arg of server.args ?? []) scan(arg);
    for (const value of Object.values(server.env ?? {})) scan(value);
  }
  // Manifest fields that may embed references too
  if (manifest.description) scan(manifest.description);
  return [...keys];
}

export interface ExpandedManifest {
  manifest: PluginManifest;
  /** Keys that were requested by references but missing from config. */
  missing: string[];
}

/**
 * Produce a copy of the manifest with all `${user_config.*}` references
 * expanded. With `strict: false`, missing keys expand to '' and are reported
 * in `missing` for the settings UI to surface.
 */
export function expandManifest(
  manifest: PluginManifest,
  config: Record<string, string>,
  options: { strict?: boolean } = {},
): ExpandedManifest {
  const strict = options.strict ?? false;
  const missing = new Set<string>();

  const expand = (text: string): string => {
    try {
      return expandUserConfig(text, config, { strict });
    } catch (err) {
      if (err instanceof MissingConfigError) {
        missing.add(err.key);
        throw err;
      }
      throw err;
    }
  };

  // Non-strict path: catch per-reference misses without aborting.
  const expandLenient = (text: string): string =>
    text.replace(REFERENCE, (_m, key: string, fallback: string | undefined) => {
      const provided = config[key];
      if (provided !== undefined && provided !== '') return provided;
      if (fallback !== undefined) return fallback;
      missing.add(key);
      return '';
    });

  const apply = strict ? expand : expandLenient;

  const contributes = manifest.contributes;
  const expanded: PluginManifest = {
    ...manifest,
    contributes: {
      ...contributes,
      commands: (contributes.commands ?? []).map((command) => ({
        ...command,
        prompt: apply(command.prompt),
        ...(command.description !== undefined ? { description: apply(command.description) } : {}),
      })),
      mcpServers: (contributes.mcpServers ?? []).map((server) => ({
        ...server,
        command: apply(server.command),
        ...(server.args !== undefined ? { args: server.args.map(apply) } : {}),
        ...(server.env !== undefined
          ? { env: Object.fromEntries(Object.entries(server.env).map(([k, v]) => [k, apply(v)])) }
          : {}),
      })),
    },
  };

  return { manifest: expanded, missing: [...missing] };
}
