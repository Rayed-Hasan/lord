export interface LanguageSchemaRule {
  id: string;
  match: {
    fileNames?: string[];
    extensions?: string[];
    contains?: string[];
    projectFiles?: string[];
  };
  schema: string;
  priority?: number;
}

export interface LanguageFormatter {
  id: string;
  command?: string;
  args?: string[];
}

export interface LanguageTaskProfile {
  id: string;
  label: string;
  kind: 'build' | 'test' | 'run' | 'lint' | 'validate' | 'plan';
  command: string;
  args: string[];
  requiresApproval?: boolean;
}

export interface ToolInstallGuidance {
  binary: string;
  summary: string;
  commands: string[];
  docsUrl?: string;
}

export interface DapLaunchPreset {
  id: string;
  name: string;
  adapterId: string;
  command: string;
  args: string[];
  request: 'launch' | 'attach';
  launchConfig: Record<string, unknown>;
  installGuidance?: ToolInstallGuidance;
}

export interface LanguageDapAdapter {
  id: string;
  command: string;
  args: string[];
  fileTypes?: string[];
  configuration?: Record<string, unknown>;
  installGuidance?: ToolInstallGuidance;
  launchPresets?: DapLaunchPreset[];
}

export type ParsingStrategy = 'monarch' | 'yaml-ast' | 'lsp' | 'regex-extractor';

export interface LanguageContribution {
  id: string;
  name: string;
  fileNames?: string[];
  extensions?: string[];
  monacoLanguage?: string;
  textMateScope?: string;
  /** Advisory grammar name; LORD uses Monarch + LSP + yaml-ast rather than native Tree-sitter bindings. */
  treeSitterGrammar?: string;
  parsingStrategy?: ParsingStrategy[];
  lsp?: {
    command: string;
    args: string[];
    fileTypes?: string[];
    initializationOptions?: Record<string, unknown>;
    installGuidance?: ToolInstallGuidance;
  };
  schemas?: LanguageSchemaRule[];
  formatter?: LanguageFormatter;
  codeActions?: string[];
  tasks?: LanguageTaskProfile[];
  dap?: LanguageDapAdapter;
  notes?: string;
}
