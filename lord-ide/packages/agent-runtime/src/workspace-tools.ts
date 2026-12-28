// LORD IDE — Workspace Tools for Autonomous Agents (@lord/agent-runtime)
// Exposes safe, workspace-scoped file reading, directory listing, Rust-accelerated
// search, and non-destructive proposed edits (review/apply) to AgentRuntime.

import { readdir, readFile, stat, writeFile } from 'fs/promises';
import { join, relative, resolve } from 'path';
import {
  extractSearchReplaceBlocks,
  fastApply,
  resolvePathInsideRoot,
  rustSearchWorkspace,
  slowApply,
} from '@lord/core';

export interface ProposedWorkspaceEdit {
  id: string;
  path: string;
  originalContent: string;
  proposedContent: string;
  engine: 'fast' | 'slow';
  applied: boolean;
}

export interface ParsedToolInvocation {
  name: string;
  args: Record<string, unknown>;
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.next',
  '.git',
  '.turbo',
  'dist',
  'target',
  'extracted',
  'graphify-out',
  'obsidian-vault',
]);

/** Safe workspace file, search, and edit-proposal operations rooted at `workspaceRoot`. */
export class WorkspaceTools {
  public readonly root: string;

  constructor(workspaceRoot: string) {
    this.root = resolve(workspaceRoot);
  }

  public resolveSafe(relOrAbs: string): string {
    return resolvePathInsideRoot(this.root, relOrAbs);
  }

  public async readFile(relPath: string, maxChars = 24_000): Promise<string> {
    const full = this.resolveSafe(relPath);
    const info = await stat(full);
    if (info.size > 512_000) {
      throw new Error(`File ${relPath} is ${info.size} bytes (exceeds 512KB agent read limit)`);
    }
    const text = await readFile(full, 'utf8');
    if (text.length <= maxChars) return text;
    return `${text.slice(0, maxChars)}\n... [truncated ${text.length - maxChars} chars]`;
  }

  public async listDir(relDir = '.'): Promise<Array<{ name: string; path: string; type: 'folder' | 'file' }>> {
    const full = this.resolveSafe(relDir);
    const entries = await readdir(full, { withFileTypes: true });
    return entries
      .filter((e) => !IGNORED_DIRS.has(e.name))
      .map((e) => ({
        name: e.name,
        path: relDir === '.' ? e.name : `${relDir}/${e.name}`.replace(/\\/g, '/'),
        type: e.isDirectory() ? ('folder' as const) : ('file' as const),
      }))
      .sort((a, b) => (a.type !== b.type ? (a.type === 'folder' ? -1 : 1) : a.name.localeCompare(b.name)));
  }

  public async searchWorkspace(
    query: string,
    limit = 40,
  ): Promise<Array<{ file: string; line: number; text: string }>> {
    const q = query.trim();
    if (!q) return [];
    const rust = await rustSearchWorkspace(this.root, q, limit).catch(() => null);
    if (rust) return rust.matches;

    const matches: Array<{ file: string; line: number; text: string }> = [];
    const walk = async (dir: string): Promise<void> => {
      if (matches.length >= limit) return;
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (matches.length >= limit) break;
        if (IGNORED_DIRS.has(entry.name)) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else {
          const info = await stat(full).catch(() => null);
          if (!info || info.size > 300_000) continue;
          const text = await readFile(full, 'utf8').catch(() => '');
          const lines = text.split('\n');
          const lq = q.toLowerCase();
          for (let i = 0; i < lines.length; i++) {
            if (lines[i]!.toLowerCase().includes(lq)) {
              matches.push({
                file: relative(this.root, full).replace(/\\/g, '/'),
                line: i + 1,
                text: lines[i]!.trim().slice(0, 140),
              });
              if (matches.length >= limit) break;
            }
          }
        }
      }
    };
    await walk(this.root);
    return matches;
  }

  /** Compute a proposed edit (Fast Apply for ORIGINAL/UPDATED or SEARCH/REPLACE, Slow Apply fallback). */
  public async proposeEdit(
    relPath: string,
    patchOrContent: string,
  ): Promise<ProposedWorkspaceEdit> {
    const full = this.resolveSafe(relPath);
    const originalContent = await readFile(full, 'utf8').catch(() => '');
    const blocks = extractSearchReplaceBlocks(patchOrContent);
    let proposedContent = patchOrContent;
    let engine: 'fast' | 'slow' = 'slow';

    if (blocks.length > 0 && originalContent.length > 0) {
      const fast = fastApply(originalContent, blocks);
      if (fast.failed.length === 0) {
        proposedContent = fast.newContent;
        engine = 'fast';
      } else {
        proposedContent = slowApply(originalContent, patchOrContent).newContent;
      }
    } else if (originalContent.length > 0) {
      const codeMatch = /```[a-zA-Z0-9_-]*\n([\s\S]*?)```/.exec(patchOrContent);
      const clean = codeMatch ? codeMatch[1]! : patchOrContent;
      proposedContent = slowApply(originalContent, clean).newContent;
    }

    return {
      id: `${relPath}:${Date.now()}`,
      path: relPath,
      originalContent,
      proposedContent,
      engine,
      applied: false,
    };
  }

  public async applyEdit(relPath: string, content: string): Promise<void> {
    const full = this.resolveSafe(relPath);
    await writeFile(full, content, 'utf8');
  }
}

/** Parse `<lord_tool name="...">JSON</lord_tool>` blocks emitted by an agent turn. */
export function parseToolInvocations(text: string): ParsedToolInvocation[] {
  const calls: ParsedToolInvocation[] = [];
  const regex = /<lord_tool\s+name="([^"]+)"\s*>([\s\S]*?)<\/lord_tool>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const name = match[1]!.trim();
    const rawBody = match[2]!.trim();
    try {
      const args = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
      calls.push({ name, args });
    } catch {
      calls.push({ name, args: { raw: rawBody } });
    }
  }
  return calls;
}
