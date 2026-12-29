// LORD IDE — Monaco ↔ LSP bridge
// Registers hover, completion, and definition providers that proxy to /api/lsp,
// plus Monarch tokenizers for the operational languages without built-in grammars.

import type { Monaco } from '@monaco-editor/react';
import type * as monacoNs from 'monaco-editor';

export interface LspRequestContext {
  filePath?: string;
  workspaceRoot?: string;
}

export type LspContextProvider = () => LspRequestContext;

const LSP_LANGUAGES = [
  'typescript',
  'javascript',
  'python',
  'rust',
  'go',
  'cpp',
  'c',
  'hcl',
  'yaml',
  'dockerfile',
  'shell',
  'powershell',
  'rego',
  'sql',
  'promql',
  'logql',
  'json',
  'markdown',
] as const;

async function lspCall(
  action: 'hover' | 'completion' | 'definition',
  model: monacoNs.editor.ITextModel,
  position: monacoNs.Position,
  getCtx: LspContextProvider,
): Promise<unknown> {
  const ctx = getCtx();
  const filePath = ctx.filePath ?? model.uri.path.replace(/^\//, '');
  const res = await fetch('/api/lsp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      filePath,
      line: position.lineNumber - 1,
      character: position.column - 1,
      ...(ctx.workspaceRoot ? { workspaceRoot: ctx.workspaceRoot } : {}),
    }),
  });
  const data = (await res.json()) as { ok?: boolean; available?: boolean; result?: unknown };
  if (!data.ok || !data.available) return null;
  return data.result ?? null;
}

function toRange(
  monaco: Monaco,
  span: { start: { line: number; character: number }; end: { line: number; character: number } },
): monacoNs.IRange {
  return {
    startLineNumber: span.start.line + 1,
    startColumn: span.start.character + 1,
    endLineNumber: span.end.line + 1,
    endColumn: span.end.character + 1,
  };
}

export function registerLspProviders(monaco: Monaco, getCtx: LspContextProvider): monacoNs.IDisposable[] {
  const disposables: monacoNs.IDisposable[] = [];

  for (const language of LSP_LANGUAGES) {
    disposables.push(
      monaco.languages.registerHoverProvider(language, {
        provideHover: async (model: monacoNs.editor.ITextModel, position: monacoNs.Position) => {
          const result = (await lspCall('hover', model, position, getCtx)) as {
            contents?: unknown;
            range?: { start: { line: number; character: number }; end: { line: number; character: number } };
          } | null;
          if (!result?.contents) return null;
          return {
            contents: result.contents as monacoNs.IMarkdownString[],
            ...(result.range ? { range: toRange(monaco, result.range) } : {}),
          };
        },
      }),
    );

    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, {
        provideCompletionItems: async (model: monacoNs.editor.ITextModel, position: monacoNs.Position) => {
          const result = (await lspCall('completion', model, position, getCtx)) as {
            items?: Array<{
              label: string;
              kind?: number;
              insertText?: string;
              detail?: string;
              documentation?: string;
              sortText?: string;
              filterText?: string;
              range?: { start: { line: number; character: number }; end: { line: number; character: number } };
            }>;
          } | null;
          const items = result?.items ?? [];
          return {
            suggestions: items.map((item) => ({
              label: item.label,
              kind: item.kind ?? monaco.languages.CompletionItemKind.Text,
              insertText: item.insertText ?? item.label,
              detail: item.detail,
              documentation: item.documentation,
              sortText: item.sortText,
              filterText: item.filterText,
              range: item.range ? toRange(monaco, item.range) : undefined,
            })),
          };
        },
      }),
    );

    disposables.push(
      monaco.languages.registerDefinitionProvider(language, {
        provideDefinition: async (model: monacoNs.editor.ITextModel, position: monacoNs.Position) => {
          const result = (await lspCall('definition', model, position, getCtx)) as
            | Array<{ uri: string; range: { start: { line: number; character: number }; end: { line: number; character: number } } }>
            | { uri: string; range: { start: { line: number; character: number }; end: { line: number; character: number } } }
            | null;
          const locations = Array.isArray(result) ? result : result ? [result] : [];
          return locations.map((loc) => ({
            uri: monaco.Uri.parse(loc.uri),
            range: toRange(monaco, loc.range),
          }));
        },
      }),
    );
  }

  return disposables;
}

// ─── Monarch grammars for operational languages ──────────────────────────────

export function registerOperationalGrammars(monaco: Monaco): void {
  const define = (id: string, language: monacoNs.languages.IMonarchLanguage) => {
    if (!monaco.languages.getLanguages().some((l: monacoNs.languages.ILanguageExtensionPoint) => l.id === id)) {
      monaco.languages.register({ id });
    }
    monaco.languages.setMonarchTokensProvider(id, language);
  };

  define('hcl', {
    defaultToken: '',
    tokenPostfix: '.hcl',
    keywords: ['resource', 'data', 'provider', 'variable', 'output', 'locals', 'module', 'terraform', 'backend', 'provisioner', 'dynamic', 'lifecycle'],
    tokenizer: {
      root: [
        [/[{}[\]()=,:]/, 'delimiter'],
        [/[A-Za-z_][A-Za-z0-9_-]*/, { cases: { '@keywords': 'keyword', '@default': 'identifier' } }],
        [/"(?:[^"\\]|\\.)*"/, 'string'],
        [/<<-?([A-Za-z_][A-Za-z0-9_]*)/, { token: 'string', next: '@heredoc.$1' }],
        [/#.*$/, 'comment'],
        [/[0-9]+(\.[0-9]+)?/, 'number'],
        [/[A-Za-z_][A-Za-z0-9_]*(?=\s*=)/, 'type.identifier'],
      ],
    },
  });

  define('dockerfile', {
    defaultToken: '',
    tokenPostfix: '.dockerfile',
    keywords: ['FROM', 'RUN', 'CMD', 'ENTRYPOINT', 'COPY', 'ADD', 'WORKDIR', 'ENV', 'ARG', 'EXPOSE', 'USER', 'VOLUME', 'LABEL', 'HEALTHCHECK', 'SHELL', 'STOPSIGNAL', 'ONBUILD'],
    tokenizer: {
      root: [
        [/^\s*#.*$/, 'comment'],
        [/^(FROM|RUN|CMD|ENTRYPOINT|COPY|ADD|WORKDIR|ENV|ARG|EXPOSE|USER|VOLUME|LABEL|HEALTHCHECK|SHELL|STOPSIGNAL|ONBUILD)(?=\s)/, 'keyword'],
        [/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/, 'string'],
        [/[${}]/, 'delimiter.bracket'],
        [/\b\d+\b/, 'number'],
        [/[A-Za-z_./-]+/, 'identifier'],
      ],
    },
  });

  define('rego', {
    defaultToken: '',
    tokenPostfix: '.rego',
    keywords: ['package', 'import', 'default', 'else', 'if', 'every', 'some', 'not', 'in', 'with', 'as', 'contains', 'true', 'false', 'null'],
    tokenizer: {
      root: [
        [/#[^\n]*/, 'comment'],
        [/"(?:[^"\\]|\\.)*"/, 'string'],
        [/\b(package|import|default|else|if|every|some|not|in|with|as)\b/, 'keyword'],
        [/\b(true|false|null)\b/, 'constant'],
        [/[{}[\](),.:]/, 'delimiter'],
        [/[a-zA-Z_][a-zA-Z0-9_]*/, 'identifier'],
        [/\d+(\.\d+)?/, 'number'],
      ],
    },
  });

  define('promql', {
    defaultToken: '',
    tokenPostfix: '.promql',
    keywords: ['sum', 'avg', 'min', 'max', 'count', 'rate', 'irate', 'increase', 'histogram_quantile', 'topk', 'bottomk', 'by', 'without', 'offset', 'and', 'or', 'unless', 'bool', 'on', 'ignoring', 'group_left', 'group_right'],
    tokenizer: {
      root: [
        [/#.*$/, 'comment'],
        [/"(?:[^"\\]|\\.)*"|`[^`]*`/, 'string'],
        [/\b(sum|avg|min|max|count|rate|irate|increase|histogram_quantile|topk|bottomk|by|without|offset|and|or|unless|bool|on|ignoring|group_left|group_right)\b/, 'keyword'],
        [/[a-zA-Z_:][a-zA-Z0-9_:]*/, 'type.identifier'],
        [/[{}[\](),]/, 'delimiter'],
        [/\d+(\.\d+)?(e[+-]?\d+)?/i, 'number'],
        [/==|!=|<=|>=|=~|!~/, 'operator'],
      ],
    },
  });

  define('logql', {
    defaultToken: '',
    tokenPostfix: '.logql',
    keywords: ['sum', 'count', 'rate', 'bytes_rate', 'avg', 'max', 'min', 'topk', 'bottomk', 'by', 'without', 'group_left', 'group_right', 'on', 'ignoring', 'unwrap', 'line_format', 'label_format', 'pattern', 'json', 'logfmt', 'regexp', 'duration', 'bool'],
    tokenizer: {
      root: [
        [/#.*$/, 'comment'],
        [/"(?:[^"\\]|\\.)*"|`[^`]*`/, 'string'],
        [/\b(sum|count|rate|bytes_rate|avg|max|min|topk|bottomk|by|without|group_left|group_right|on|ignoring|unwrap|line_format|label_format|pattern|json|logfmt|regexp|duration|bool)\b/, 'keyword'],
        [/[a-zA-Z_:][a-zA-Z0-9_:]*/, 'type.identifier'],
        [/[{}[\](),|]/, 'delimiter'],
        [/\d+(\.\d+)?(ns|us|µs|ms|s|m|h|d|w|y)?/, 'number'],
      ],
    },
  });

  define('powershell', {
    defaultToken: '',
    tokenPostfix: '.powershell',
    keywords: ['function', 'param', 'begin', 'process', 'end', 'if', 'elseif', 'else', 'switch', 'foreach', 'for', 'while', 'do', 'until', 'try', 'catch', 'finally', 'throw', 'return', 'break', 'continue', 'class', 'enum', 'using', 'namespace', 'in', 'notin'],
    tokenizer: {
      root: [
        [/<#[\s\S]*?#>/, 'comment'],
        [/#.*$/, 'comment'],
        [/"(?:[^"`]|`.)*"|'(?:[^']|'')*'/, 'string'],
        [/\$(\w+)/, 'variable'],
        [/\$\{[^}]+\}/, 'variable'],
        [/\b(function|param|begin|process|end|if|elseif|else|switch|foreach|for|while|do|until|try|catch|finally|throw|return|break|continue|class|enum|using|namespace)\b/, 'keyword'],
        [/[{}[\]();,|]/, 'delimiter'],
        [/\d+(\.\d+)?/, 'number'],
        [/[A-Za-z_][A-Za-z0-9_-]*/, 'identifier'],
      ],
    },
  });

  define('sql', {
    defaultToken: '',
    tokenPostfix: '.sql',
    keywords: ['SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'DROP', 'ALTER', 'INDEX', 'VIEW', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'ON', 'GROUP', 'BY', 'ORDER', 'HAVING', 'LIMIT', 'OFFSET', 'AS', 'AND', 'OR', 'NOT', 'NULL', 'IN', 'EXISTS', 'BETWEEN', 'LIKE', 'IS', 'DISTINCT', 'UNION', 'ALL', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'WITH', 'RETURNING'],
    tokenizer: {
      root: [
        [/--.*$/, 'comment'],
        [/\/\*[\s\S]*?\*\//, 'comment'],
        [/'(?:[^']|'')*'/, 'string'],
        [/"(?:[^"]|"")*"/, 'string'],
        [/\b(SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|DROP|ALTER|INDEX|VIEW|JOIN|LEFT|RIGHT|INNER|OUTER|ON|GROUP|BY|ORDER|HAVING|LIMIT|OFFSET|AS|AND|OR|NOT|NULL|IN|EXISTS|BETWEEN|LIKE|IS|DISTINCT|UNION|ALL|CASE|WHEN|THEN|ELSE|END|WITH|RETURNING)\b/i, 'keyword'],
        [/\b\d+(\.\d+)?\b/, 'number'],
        [/[A-Za-z_][A-Za-z0-9_.]*/, 'identifier'],
        [/[{}[\](),.;*]/, 'delimiter'],
      ],
    },
  });
}
