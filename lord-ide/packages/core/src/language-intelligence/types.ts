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

export interface LanguageDapAdapter {
  id: string;
  command: string;
  args: string[];
  fileTypes?: string[];
  configuration?: Record<string, unknown>;
}

export interface LanguageContribution {
  id: string;
  name: string;
  fileNames?: string[];
  extensions?: string[];
  monacoLanguage?: string;
  textMateScope?: string;
  treeSitterGrammar?: string;
  lsp?: {
    command: string;
    args: string[];
    fileTypes?: string[];
    initializationOptions?: Record<string, unknown>;
  };
  schemas?: LanguageSchemaRule[];
  formatter?: LanguageFormatter;
  codeActions?: string[];
  tasks?: LanguageTaskProfile[];
  dap?: LanguageDapAdapter;
  notes?: string;
}
