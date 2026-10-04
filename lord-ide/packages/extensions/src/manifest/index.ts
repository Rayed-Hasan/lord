// LORD IDE — Plugin Manifest System (Phase 7.1)
// Unified `plugin.json` definition for skills, commands, MCP servers, and
// user configuration — one manifest drives everything a plugin contributes.
// ZCode CONTEXT.md plugin manifest spec inspired.

export type PluginContributionKind = 'skills' | 'commands' | 'mcpServers' | 'themes' | 'keybindings';

export interface PluginSkillContribution {
  /** Skill id (matches the SKILL.md folder name). */
  id: string;
  /** Optional override for the skill's display name. */
  name?: string;
}

export interface PluginCommandContribution {
  /** Slash-command name, e.g. `deploy` → `/deploy`. */
  name: string;
  /** Prompt template sent to the agent. */
  prompt: string;
  description?: string;
}

export interface PluginMcpContribution {
  id: string;
  /** Executable command, e.g. `npx`. */
  command: string;
  args?: string[];
  env?: Record<string, string>;
  category?: string;
}

export interface PluginUserConfigField {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'path';
  required?: boolean;
  default?: string;
  description?: string;
}

export interface PluginManifest {
  /** Unique plugin id, e.g. `lord.browser-use`. */
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  license?: string;
  /** Homepage / repository URL. */
  homepage?: string;
  /** IDE version range this plugin supports, e.g. `>=0.1.0`. */
  engine?: string;
  contributes: {
    skills?: PluginSkillContribution[];
    commands?: PluginCommandContribution[];
    mcpServers?: PluginMcpContribution[];
    themes?: string[];
    keybindings?: string[];
  };
  /** User-configurable settings referenced as `${user_config.key}` (7.9). */
  userConfig?: PluginUserConfigField[];
}

export interface ManifestIssue {
  field: string;
  message: string;
}

const SEMVER = /^\d+\.\d+\.\d+(-[\w.]+)?$/;
const PLUGIN_ID = /^[a-z][\w-]*(\.[a-z][\w-]*)+$/;

/** Validate a manifest, returning every problem found (empty = valid). */
export function validateManifest(manifest: Partial<PluginManifest>): ManifestIssue[] {
  const issues: ManifestIssue[] = [];
  if (!manifest.id || !PLUGIN_ID.test(manifest.id)) {
    issues.push({ field: 'id', message: `invalid plugin id: ${manifest.id ?? '(missing)'} — expected namespaced lowercase (e.g. lord.browser-use)` });
  }
  if (!manifest.name) issues.push({ field: 'name', message: 'name is required' });
  if (!manifest.version || !SEMVER.test(manifest.version)) {
    issues.push({ field: 'version', message: `version must be semver x.y.z (got: ${manifest.version ?? '(missing)'})` });
  }
  if (!manifest.description) issues.push({ field: 'description', message: 'description is required' });

  const contributes = manifest.contributes ?? {};
  const skillIds = new Set<string>();
  for (const skill of contributes.skills ?? []) {
    if (!skill.id) issues.push({ field: 'contributes.skills', message: 'skill entry missing id' });
    else if (skillIds.has(skill.id)) issues.push({ field: 'contributes.skills', message: `duplicate skill id: ${skill.id}` });
    else skillIds.add(skill.id);
  }
  const commandNames = new Set<string>();
  for (const command of contributes.commands ?? []) {
    if (!command.name) issues.push({ field: 'contributes.commands', message: 'command entry missing name' });
    else if (!command.prompt) issues.push({ field: 'contributes.commands', message: `command ${command.name} missing prompt` });
    else if (commandNames.has(command.name)) issues.push({ field: 'contributes.commands', message: `duplicate command: ${command.name}` });
    else commandNames.add(command.name);
  }
  const mcpIds = new Set<string>();
  for (const server of contributes.mcpServers ?? []) {
    if (!server.id || !server.command) {
      issues.push({ field: 'contributes.mcpServers', message: 'mcp server entries require id and command' });
    } else if (mcpIds.has(server.id)) {
      issues.push({ field: 'contributes.mcpServers', message: `duplicate mcp server id: ${server.id}` });
    } else mcpIds.add(server.id);
  }

  const configKeys = new Set<string>();
  for (const field of manifest.userConfig ?? []) {
    if (!field.key) issues.push({ field: 'userConfig', message: 'config field missing key' });
    else if (configKeys.has(field.key)) issues.push({ field: 'userConfig', message: `duplicate config key: ${field.key}` });
    else configKeys.add(field.key);
  }

  return issues;
}

/** Parse + validate JSON text. Throws on malformed JSON or invalid manifest. */
export function parseManifest(json: string): PluginManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (err) {
    throw new Error(`Invalid plugin.json: ${err instanceof Error ? err.message : String(err)}`);
  }
  const manifest = raw as Partial<PluginManifest>;
  const issues = validateManifest(manifest);
  if (issues.length > 0) {
    throw new Error(`Invalid plugin.json:\n${issues.map((i) => `  ${i.field}: ${i.message}`).join('\n')}`);
  }
  return { ...manifest, contributes: manifest.contributes ?? {} } as PluginManifest;
}

/** Non-throwing parse: returns the manifest (or null) plus issues. */
export function tryParseManifest(json: string): { manifest: PluginManifest | null; issues: ManifestIssue[] } {
  try {
    const raw = JSON.parse(json) as Partial<PluginManifest>;
    const issues = validateManifest(raw);
    if (issues.length > 0) return { manifest: null, issues };
    return { manifest: { ...raw, contributes: raw.contributes ?? {} } as PluginManifest, issues: [] };
  } catch (err) {
    return { manifest: null, issues: [{ field: '', message: err instanceof Error ? err.message : String(err) }] };
  }
}

/** Serialize a manifest canonically (stable key order, 2-space indent). */
export function serializeManifest(manifest: PluginManifest): string {
  const ordered: PluginManifest = {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    ...(manifest.author !== undefined ? { author: manifest.author } : {}),
    ...(manifest.license !== undefined ? { license: manifest.license } : {}),
    ...(manifest.homepage !== undefined ? { homepage: manifest.homepage } : {}),
    ...(manifest.engine !== undefined ? { engine: manifest.engine } : {}),
    contributes: manifest.contributes,
    ...(manifest.userConfig !== undefined ? { userConfig: manifest.userConfig } : {}),
  };
  return JSON.stringify(ordered, null, 2) + '\n';
}
