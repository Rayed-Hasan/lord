export * from './types.js';
export * from './contributions.js';
export * from './process-manager.js';
export * from './dap.js';

import type { LanguageContribution } from './types.js';
import { LANGUAGE_CONTRIBUTIONS } from './contributions.js';

export interface LanguageContributionFormat extends LanguageContribution {
  schemaVersion: 1;
}

export const LANGUAGE_CONTRIBUTION_FORMAT_VERSION = 1;

export function toLanguageContributionFormat(lang: LanguageContribution): LanguageContributionFormat {
  return { ...lang, schemaVersion: LANGUAGE_CONTRIBUTION_FORMAT_VERSION };
}

export function listLanguageContributions(): LanguageContributionFormat[] {
  return LANGUAGE_CONTRIBUTIONS.map(toLanguageContributionFormat);
}
