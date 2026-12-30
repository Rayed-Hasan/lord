import type { DapLaunchPreset, LanguageContribution, ToolInstallGuidance } from './types.js';

const YAML_SCHEMA_RULES: NonNullable<LanguageContribution['schemas']> = [
  { id: 'kubernetes', match: { fileNames: ['kustomization.yaml', 'kustomization.yml'] }, schema: 'kubernetes', priority: 100 },
  { id: 'helm-chart', match: { fileNames: ['Chart.yaml', 'Chart.yml'] }, schema: 'helm-chart', priority: 95 },
  { id: 'helm-values', match: { fileNames: ['values.yaml', 'values.yml'], projectFiles: ['Chart.yaml'] }, schema: 'helm-values', priority: 90 },
  { id: 'compose', match: { fileNames: ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml'] }, schema: 'compose', priority: 80 },
  { id: 'github-actions', match: { fileNames: ['.github/workflows/*.yml', '.github/workflows/*.yaml'], extensions: ['.yml', '.yaml'], contains: ['jobs:'] }, schema: 'github-actions', priority: 70 },
  { id: 'gitlab-ci', match: { fileNames: ['.gitlab-ci.yml', '.gitlab-ci.yaml'] }, schema: 'gitlab-ci', priority: 70 },
  { id: 'kubernetes-manifest', match: { extensions: ['.yaml', '.yml'], contains: ['apiVersion:', 'kind:'] }, schema: 'kubernetes', priority: 60 },
];

export const LANGUAGE_CONTRIBUTIONS: LanguageContribution[] = [
  {
    id: 'typescript',
    name: 'TypeScript / JavaScript',
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'],
    monacoLanguage: 'typescript',
    textMateScope: 'source.ts',
    treeSitterGrammar: 'typescript',
    parsingStrategy: ['monarch', 'lsp', 'regex-extractor'],
    lsp: {
      command: 'typescript-language-server',
      args: ['--stdio'],
      fileTypes: ['typescript', 'javascript'],
      installGuidance: {
        binary: 'typescript-language-server',
        summary: 'Install TypeScript Language Server globally via npm/pnpm.',
        commands: ['npm install -g typescript-language-server typescript'],
      },
    },
    dap: {
      id: 'node-inspect',
      command: 'node',
      args: ['--inspect-brk=9229'],
      fileTypes: ['typescript', 'javascript'],
      configuration: { type: 'node', request: 'launch' },
      launchPresets: [
        {
          id: 'node-current-script',
          name: 'Node: Run current script',
          adapterId: 'node-inspect',
          command: 'node',
          args: ['--inspect-brk=9229'],
          request: 'launch',
          launchConfig: { program: '${file}', cwd: '.' },
        },
      ],
    },
    tasks: [
      { id: 'typecheck', label: 'Typecheck', kind: 'build', command: 'pnpm', args: ['typecheck'], requiresApproval: false },
      { id: 'test', label: 'Test', kind: 'test', command: 'pnpm', args: ['test'], requiresApproval: false },
    ],
  },
  {
    id: 'python',
    name: 'Python',
    extensions: ['.py', '.pyi'],
    monacoLanguage: 'python',
    textMateScope: 'source.python',
    treeSitterGrammar: 'python',
    parsingStrategy: ['monarch', 'lsp', 'regex-extractor'],
    lsp: {
      command: 'pyright-langserver',
      args: ['--stdio'],
      fileTypes: ['python'],
      installGuidance: {
        binary: 'pyright-langserver',
        summary: 'Install Pyright language server via npm or pipx.',
        commands: ['npm install -g pyright', 'pip install pyright'],
      },
    },
    dap: {
      id: 'debugpy',
      command: 'python',
      args: ['-m', 'debugpy.adapter'],
      fileTypes: ['python'],
      configuration: { type: 'python', request: 'launch' },
      installGuidance: {
        binary: 'python',
        summary: 'Install debugpy in your Python environment.',
        commands: ['python -m pip install debugpy'],
      },
      launchPresets: [
        {
          id: 'python-current-file',
          name: 'Python: Debug current file',
          adapterId: 'debugpy',
          command: 'python',
          args: ['-m', 'debugpy.adapter'],
          request: 'launch',
          launchConfig: { program: '${file}', console: 'integratedTerminal', justMyCode: true },
        },
        {
          id: 'python-pytest',
          name: 'Python: Debug pytest',
          adapterId: 'debugpy',
          command: 'python',
          args: ['-m', 'debugpy.adapter'],
          request: 'launch',
          launchConfig: { module: 'pytest', args: ['-v'], justMyCode: true },
        },
      ],
    },
    tasks: [
      { id: 'test', label: 'Test', kind: 'test', command: 'pytest', args: [], requiresApproval: false },
    ],
  },
  {
    id: 'rust',
    name: 'Rust',
    extensions: ['.rs'],
    monacoLanguage: 'rust',
    textMateScope: 'source.rust',
    treeSitterGrammar: 'rust',
    parsingStrategy: ['monarch', 'lsp'],
    lsp: {
      command: 'rust-analyzer',
      args: [],
      fileTypes: ['rust'],
      installGuidance: {
        binary: 'rust-analyzer',
        summary: 'Install rust-analyzer via rustup.',
        commands: ['rustup component add rust-analyzer'],
      },
    },
    dap: {
      id: 'lldb-dap',
      command: 'lldb-dap',
      args: [],
      fileTypes: ['rust'],
      configuration: { type: 'lldb', request: 'launch' },
      installGuidance: {
        binary: 'lldb-dap',
        summary: 'Install LLVM/LLDB with lldb-dap on PATH.',
        commands: ['winget install LLVM.LLVM', 'brew install llvm'],
      },
      launchPresets: [
        {
          id: 'rust-cargo-binary',
          name: 'Rust: Debug target binary',
          adapterId: 'lldb-dap',
          command: 'lldb-dap',
          args: [],
          request: 'launch',
          launchConfig: { program: './target/debug/app', args: [] },
        },
      ],
    },
    tasks: [
      { id: 'check', label: 'Check', kind: 'build', command: 'cargo', args: ['check'], requiresApproval: false },
      { id: 'test', label: 'Test', kind: 'test', command: 'cargo', args: ['test'], requiresApproval: false },
    ],
  },
  {
    id: 'go',
    name: 'Go',
    extensions: ['.go'],
    monacoLanguage: 'go',
    textMateScope: 'source.go',
    treeSitterGrammar: 'go',
    parsingStrategy: ['monarch', 'lsp'],
    lsp: {
      command: 'gopls',
      args: [],
      fileTypes: ['go'],
      installGuidance: {
        binary: 'gopls',
        summary: 'Install gopls via go install.',
        commands: ['go install golang.org/x/tools/gopls@latest'],
      },
    },
    dap: {
      id: 'delve-dap',
      command: 'dlv',
      args: ['dap'],
      fileTypes: ['go'],
      configuration: { type: 'go', request: 'launch', mode: 'debug' },
      installGuidance: {
        binary: 'dlv',
        summary: 'Install Delve (dlv) via go install.',
        commands: ['go install github.com/go-delve/delve/cmd/dlv@latest'],
      },
      launchPresets: [
        {
          id: 'go-debug-package',
          name: 'Go: Debug package',
          adapterId: 'delve-dap',
          command: 'dlv',
          args: ['dap'],
          request: 'launch',
          launchConfig: { mode: 'debug', program: '.' },
        },
        {
          id: 'go-debug-test',
          name: 'Go: Debug tests',
          adapterId: 'delve-dap',
          command: 'dlv',
          args: ['dap'],
          request: 'launch',
          launchConfig: { mode: 'test', program: '.' },
        },
      ],
    },
    tasks: [
      { id: 'test', label: 'Test', kind: 'test', command: 'go', args: ['test', './...'], requiresApproval: false },
    ],
  },
  {
    id: 'c-family',
    name: 'C / C++',
    extensions: ['.c', '.h', '.cpp', '.hpp', '.cc', '.cxx'],
    monacoLanguage: 'cpp',
    textMateScope: 'source.c',
    treeSitterGrammar: 'c',
    parsingStrategy: ['monarch', 'lsp'],
    lsp: {
      command: 'clangd',
      args: [],
      fileTypes: ['c', 'cpp'],
      installGuidance: {
        binary: 'clangd',
        summary: 'Install clangd via LLVM or your OS package manager.',
        commands: ['winget install LLVM.LLVM', 'brew install llvm'],
      },
    },
    tasks: [
      { id: 'build', label: 'Build', kind: 'build', command: 'cmake', args: ['--build', 'build'], requiresApproval: false },
    ],
  },
  {
    id: 'terraform',
    name: 'Terraform / OpenTofu (HCL)',
    fileNames: ['*.tf', '*.tfvars', '*.tofu'],
    extensions: ['.tf', '.tfvars', '.hcl', '.tofu'],
    monacoLanguage: 'hcl',
    textMateScope: 'source.hcl',
    treeSitterGrammar: 'hcl',
    parsingStrategy: ['monarch', 'lsp', 'regex-extractor'],
    lsp: {
      command: 'terraform-ls',
      args: ['serve'],
      fileTypes: ['terraform', 'terraform-vars', 'hcl'],
      initializationOptions: { experimentalFeaturesEnabled: { validateOnSave: true } },
      installGuidance: {
        binary: 'terraform-ls',
        summary: 'Install HashiCorp terraform-ls and ensure it is on PATH.',
        commands: ['winget install Hashicorp.TerraformLS', 'brew install hashicorp/tap/terraform-ls'],
        docsUrl: 'https://github.com/hashicorp/terraform-ls',
      },
    },
    schemas: [
      { id: 'terraform', match: { extensions: ['.tf', '.tfvars'] }, schema: 'terraform', priority: 100 },
      { id: 'opentofu', match: { extensions: ['.tf', '.tfvars', '.tofu'], projectFiles: ['tofu.tfstate', 'OpenTofu'] }, schema: 'opentofu', priority: 90 },
    ],
    tasks: [
      { id: 'fmt', label: 'Format', kind: 'lint', command: 'terraform', args: ['fmt', '-recursive'], requiresApproval: false },
      { id: 'validate', label: 'Validate', kind: 'validate', command: 'terraform', args: ['validate'], requiresApproval: false },
      { id: 'plan', label: 'Plan', kind: 'plan', command: 'terraform', args: ['plan', '-input=false'], requiresApproval: true },
    ],
    notes: 'terraform-ls is the supported language server. OpenTofu uses the same HCL surface where compatible; validate provider/backend-specific behavior per workspace.',
  },
  {
    id: 'yaml',
    name: 'YAML (Kubernetes / Helm / Compose / CI)',
    extensions: ['.yaml', '.yml'],
    monacoLanguage: 'yaml',
    textMateScope: 'source.yaml',
    treeSitterGrammar: 'yaml',
    parsingStrategy: ['monarch', 'yaml-ast', 'lsp'],
    lsp: {
      command: 'yaml-language-server',
      args: ['--stdio'],
      fileTypes: ['yaml'],
      initializationOptions: { schemas: YAML_SCHEMA_RULES },
      installGuidance: {
        binary: 'yaml-language-server',
        summary: 'Install yaml-language-server globally via npm.',
        commands: ['npm install -g yaml-language-server'],
      },
    },
    schemas: YAML_SCHEMA_RULES,
    formatter: { id: 'prettier-yaml', command: 'prettier', args: ['--write'] },
    codeActions: ['yaml.fix-indent', 'yaml.sort-keys'],
  },
  {
    id: 'dockerfile',
    name: 'Dockerfile',
    fileNames: ['Dockerfile', 'Dockerfile.*', '*.Dockerfile', 'Containerfile'],
    extensions: ['.dockerfile'],
    monacoLanguage: 'dockerfile',
    textMateScope: 'source.dockerfile',
    treeSitterGrammar: 'dockerfile',
    parsingStrategy: ['monarch', 'lsp'],
    lsp: {
      command: 'docker-langserver',
      args: ['--stdio'],
      fileTypes: ['dockerfile'],
      installGuidance: {
        binary: 'docker-langserver',
        summary: 'Install dockerfile-language-server-nodejs globally via npm.',
        commands: ['npm install -g dockerfile-language-server-nodejs'],
      },
    },
    tasks: [
      { id: 'build', label: 'Docker build', kind: 'build', command: 'docker', args: ['build', '-t', 'lord-service', '.'], requiresApproval: true },
    ],
    notes: 'The dockerfile-language-server-nodejs command is commonly published as docker-langserver; validate the local install before relying on diagnostics.',
  },
  {
    id: 'bash',
    name: 'Bash',
    extensions: ['.sh', '.bash'],
    monacoLanguage: 'shell',
    textMateScope: 'source.shell',
    treeSitterGrammar: 'bash',
    parsingStrategy: ['monarch', 'lsp'],
    lsp: {
      command: 'bash-language-server',
      args: ['start'],
      fileTypes: ['shellscript', 'bash'],
      installGuidance: {
        binary: 'bash-language-server',
        summary: 'Install bash-language-server (and optionally shellcheck) globally.',
        commands: ['npm install -g bash-language-server'],
      },
    },
    tasks: [
      { id: 'lint', label: 'ShellCheck', kind: 'lint', command: 'shellcheck', args: [], requiresApproval: false },
    ],
    notes: 'Command execution remains behind explicit terminal/task runner controls.',
  },
  {
    id: 'powershell',
    name: 'PowerShell',
    extensions: ['.ps1', '.psm1', '.psd1'],
    monacoLanguage: 'powershell',
    textMateScope: 'source.powershell',
    treeSitterGrammar: 'powershell',
    parsingStrategy: ['monarch', 'lsp'],
    lsp: {
      command: 'pwsh',
      args: ['-NoProfile', '-Command', 'Import-Module PowerShellEditorServices; Start-EditorServices -Stdio -LogLevel Normal'],
      fileTypes: ['powershell'],
      installGuidance: {
        binary: 'pwsh',
        summary: 'Install PowerShell 7+ and the PowerShellEditorServices module.',
        commands: ['winget install Microsoft.PowerShell', 'Install-Module PowerShellEditorServices -Scope CurrentUser'],
      },
    },
    tasks: [
      { id: 'lint', label: 'PSScriptAnalyzer', kind: 'lint', command: 'pwsh', args: ['-Command', 'Invoke-ScriptAnalyzer'], requiresApproval: false },
    ],
    notes: 'PowerShell Editor Services is the supported LSP implementation; command execution stays behind explicit runner controls.',
  },
  {
    id: 'rego',
    name: 'Rego / OPA',
    extensions: ['.rego'],
    monacoLanguage: 'rego',
    textMateScope: 'source.rego',
    treeSitterGrammar: 'rego',
    parsingStrategy: ['monarch', 'lsp'],
    lsp: {
      command: 'regal',
      args: ['language-server'],
      fileTypes: ['rego'],
      initializationOptions: { enable: ['lint', 'format', 'completion', 'hover', 'definition'] },
      installGuidance: {
        binary: 'regal',
        summary: 'Install Regal for Rego LSP, linting, and formatting.',
        commands: ['go install github.com/styrainc/regal@latest', 'brew install styrainc/packages/regal'],
      },
    },
    formatter: { id: 'regal-format', command: 'regal', args: ['fmt'] },
    codeActions: ['rego.lint', 'rego.format'],
    tasks: [
      { id: 'lint', label: 'Regal lint', kind: 'lint', command: 'regal', args: ['lint'], requiresApproval: false },
      { id: 'test', label: 'OPA test', kind: 'test', command: 'opa', args: ['test', '.'], requiresApproval: false },
    ],
  },
  {
    id: 'sql',
    name: 'SQL',
    extensions: ['.sql'],
    monacoLanguage: 'sql',
    textMateScope: 'source.sql',
    treeSitterGrammar: 'sql',
    parsingStrategy: ['monarch', 'lsp', 'regex-extractor'],
    lsp: {
      command: 'sqls',
      args: [],
      fileTypes: ['sql'],
      initializationOptions: { dialect: 'generic' },
      installGuidance: {
        binary: 'sqls',
        summary: 'Install sqls via go install.',
        commands: ['go install github.com/sqls-server/sqls@latest'],
      },
    },
    notes: 'Dialect-aware completion requires an optional SQLs configuration or database connection; connections are permissioned and not enabled by default.',
  },
  {
    id: 'promql',
    name: 'PromQL',
    extensions: ['.promql', '.promql.tpl'],
    fileNames: ['*.promql'],
    monacoLanguage: 'promql',
    textMateScope: 'source.promql',
    treeSitterGrammar: 'promql',
    parsingStrategy: ['monarch', 'lsp', 'regex-extractor'],
    lsp: {
      command: 'promql-langserver',
      args: [],
      fileTypes: ['promql'],
      installGuidance: {
        binary: 'promql-langserver',
        summary: 'Install promql-langserver via go install.',
        commands: ['go install github.com/prometheus-community/promql-langserver@latest'],
      },
    },
    notes: 'Parser/highlighting and completion are the first supported layer; verify promql-langserver maintenance for each release.',
  },
  {
    id: 'logql',
    name: 'LogQL',
    extensions: ['.logql'],
    fileNames: ['*.logql'],
    monacoLanguage: 'logql',
    textMateScope: 'source.logql',
    treeSitterGrammar: 'logql',
    parsingStrategy: ['monarch', 'regex-extractor'],
    notes: 'No mature LogQL LSP is assumed. LORD uses Monarch grammar/highlighting plus regex-extractor graph links and optional Loki-aware validation.',
  },
  {
    id: 'json',
    name: 'JSON',
    extensions: ['.json'],
    monacoLanguage: 'json',
    textMateScope: 'source.json',
    schemas: [
      { id: 'package-json', match: { fileNames: ['package.json'] }, schema: 'package-json', priority: 100 },
      { id: 'tsconfig', match: { fileNames: ['tsconfig.json', 'tsconfig.*.json'] }, schema: 'tsconfig', priority: 100 },
    ],
  },
  {
    id: 'markdown',
    name: 'Markdown',
    extensions: ['.md', '.markdown'],
    monacoLanguage: 'markdown',
    textMateScope: 'text.html.markdown',
  },
];

export function languageContribution(id: string): LanguageContribution | undefined {
  return LANGUAGE_CONTRIBUTIONS.find((lang) => lang.id === id);
}

function extensionOf(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

function baseName(fileName: string): string {
  return fileName.split(/[\\/]/).pop() ?? fileName;
}

function matchesPattern(target: string, pattern: string): boolean {
  const value = target.toLowerCase();
  if (!pattern.includes('*')) return value === pattern.toLowerCase();
  const regex = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i');
  return regex.test(value);
}

function matchesFileNamePattern(filePath: string, pattern: string): boolean {
  const full = filePath.replace(/\\/g, '/').toLowerCase();
  const base = baseName(full);
  const target = pattern.includes('/') ? full : base;
  return matchesPattern(target, pattern);
}

export function detectLanguageContribution(filePath: string): LanguageContribution | undefined {
  const name = baseName(filePath).toLowerCase();
  const ext = extensionOf(name);
  for (const lang of LANGUAGE_CONTRIBUTIONS) {
    if (lang.fileNames?.some((p) => matchesFileNamePattern(filePath, p))) return lang;
    if (lang.extensions?.includes(ext)) return lang;
  }
  return undefined;
}

export function detectMonacoLanguage(filePath: string): string {
  return detectLanguageContribution(filePath)?.monacoLanguage ?? 'plaintext';
}

export function resolveYamlSchema(filePath: string, content = '', projectFiles: string[] = []): string | undefined {
  const lang = detectLanguageContribution(filePath);
  if (!lang?.schemas) return undefined;
  const name = baseName(filePath);
  const rules = [...lang.schemas].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  for (const rule of rules) {
    const fileNameMatch = rule.match.fileNames?.some((p) => matchesFileNamePattern(filePath, p));
    const extMatch = rule.match.extensions?.includes(extensionOf(name));
    const containsMatch = rule.match.contains?.every((needle) => content.includes(needle));
    const projectMatch = !rule.match.projectFiles?.length || rule.match.projectFiles.some((p) => projectFiles.includes(p));
    if ((fileNameMatch || extMatch) && containsMatch !== false && projectMatch) {
      return rule.schema;
    }
  }
  return undefined;
}

export function listDapLaunchPresets(): Array<DapLaunchPreset & { languageId: string; languageName: string }> {
  const presets: Array<DapLaunchPreset & { languageId: string; languageName: string }> = [];
  for (const lang of LANGUAGE_CONTRIBUTIONS) {
    for (const preset of lang.dap?.launchPresets ?? []) {
      const guidance = preset.installGuidance ?? lang.dap?.installGuidance;
      presets.push({
        ...preset,
        ...(guidance ? { installGuidance: guidance } : {}),
        languageId: lang.id,
        languageName: lang.name,
      });
    }
  }
  return presets;
}

export function getLspInstallGuidance(languageOrFile: string): ToolInstallGuidance | undefined {
  const direct = languageContribution(languageOrFile);
  if (direct?.lsp?.installGuidance) return direct.lsp.installGuidance;
  const byFile = detectLanguageContribution(languageOrFile);
  return byFile?.lsp?.installGuidance;
}
