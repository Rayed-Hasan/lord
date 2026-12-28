import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  AgentRuntime,
  parseToolInvocations,
  WorkspaceTools,
  type ProposedWorkspaceEdit,
} from '../src/index.js';

describe('Agent-to-workspace loop & MCP wiring', () => {
  it('reads, lists, searches, and proposes/applies edits safely inside workspaceRoot', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-ws-'));
    try {
      writeFileSync(join(dir, 'app.ts'), 'export const port = 3000;\n', 'utf8');
      const tools = new WorkspaceTools(dir);

      expect(await tools.readFile('app.ts')).toContain('port = 3000');
      const entries = await tools.listDir('.');
      expect(entries.map((e) => e.name)).toContain('app.ts');

      const hits = await tools.searchWorkspace('3000', 10);
      expect(hits.some((h) => h.file === 'app.ts')).toBe(true);

      const proposed = await tools.proposeEdit(
        'app.ts',
        '<<<<<<< ORIGINAL\nexport const port = 3000;\n=======\nexport const port = 4000;\n>>>>>>> UPDATED',
      );
      expect(proposed.engine).toBe('fast');
      expect(proposed.proposedContent).toContain('port = 4000');
      expect(proposed.applied).toBe(false);

      // Verify original file wasn't mutated until applyEdit
      expect(await tools.readFile('app.ts')).toContain('port = 3000');
      await tools.applyEdit('app.ts', proposed.proposedContent);
      expect(await tools.readFile('app.ts')).toContain('port = 4000');

      await expect(tools.readFile('../outside.txt')).rejects.toThrow(/Access denied/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses <lord_tool> invocations', () => {
    const calls = parseToolInvocations(
      'Checking file:\n<lord_tool name="read_file">{"path":"src/index.ts"}</lord_tool>\n<lord_tool name="mcp_call">{"serverId":"git","toolName":"status","arguments":{}}</lord_tool>',
    );
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual({ name: 'read_file', args: { path: 'src/index.ts' } });
    expect(calls[1]?.name).toBe('mcp_call');
  });

  it('injects real context file contents and exposes MCP tools in AgentRuntime', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-rt-'));
    const rt = new AgentRuntime();
    try {
      writeFileSync(join(dir, 'config.ts'), 'export const SECRET_FLAG = "xyz-999";\n', 'utf8');
      vi.spyOn(rt.mcpPool, 'listAllTools').mockResolvedValue({
        git: [{ name: 'git_status', description: 'Show git status' }],
      });
      const callSpy = vi.spyOn(rt.mcpPool, 'callTool').mockResolvedValue({ branch: 'main' });

      const session = rt.createSession('code', 'lord-free');
      const proposed: ProposedWorkspaceEdit[] = [];

      // Exercise executeToolCall via sendMessage or direct prompt assembly
      const msg = await rt.sendMessage(session.id, 'Summarize config.ts', {
        workspaceRoot: dir,
        activeFilePath: 'config.ts',
        onProposedEdit: (e) => proposed.push(e),
      });

      expect(msg.role).toBe('assistant');
      const userTurn = session.messages.find((m) => m.role === 'user');
      expect(userTurn?.content).toContain('SECRET_FLAG = "xyz-999"');
      expect(rt.mcpPool.listAllTools).toHaveBeenCalled();
      expect(callSpy).not.toHaveBeenCalled();
    } finally {
      await rt.dispose();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
