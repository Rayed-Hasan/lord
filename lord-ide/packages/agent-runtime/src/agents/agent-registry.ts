// LORD IDE — Agent Registry
// Central registry of all available agents

import type { AgentType, ProviderConfig } from '@lord/core';
import { BaseAgent } from './base-agent.js';
import { ArchitectAgent } from './architect-agent.js';
import { CodeAgent } from './code-agent.js';
import { TestAgent } from './test-agent.js';
import { DevOpsAgent } from './devops-agent.js';
import { ResearchAgent } from './research-agent.js';

export interface AgentDefinition {
  type: AgentType;
  name: string;
  description: string;
  color: string;
  icon: string;
  tags: string[];
}

export const AGENT_DEFINITIONS: AgentDefinition[] = [
  {
    type: 'architect',
    name: 'Architect',
    description: 'System design, planning, tech decisions, and scaffolding.',
    color: '#c8a97e',
    icon: 'Layers',
    tags: ['design', 'planning', 'architecture', 'specs'],
  },
  {
    type: 'code',
    name: 'Code',
    description: 'Write, refactor, explain, and fix code in any language.',
    color: '#7fb0d4',
    icon: 'Code2',
    tags: ['coding', 'refactor', 'debug', 'review'],
  },
  {
    type: 'test',
    name: 'Test',
    description: 'Generate tests, Playwright e2e flows, and Testcontainer setups.',
    color: '#4ec994',
    icon: 'FlaskConical',
    tags: ['testing', 'playwright', 'containers', 'coverage'],
  },
  {
    type: 'devops',
    name: 'DevOps',
    description: 'CI/CD, Docker, Kubernetes, and cloud infrastructure.',
    color: '#f97316',
    icon: 'Server',
    tags: ['docker', 'ci/cd', 'kubernetes', 'cloud'],
  },
  {
    type: 'research',
    name: 'Research',
    description: 'Web search, API docs, library research, and code examples.',
    color: '#a78bfa',
    icon: 'Globe',
    tags: ['search', 'apis', 'docs', 'libraries'],
  },
];

/** Create an agent instance by type */
export function createAgent(
  type: AgentType,
  providerConfig: ProviderConfig,
  workspaceRoot?: string,
): BaseAgent {
  switch (type) {
    case 'architect': return new ArchitectAgent(providerConfig, workspaceRoot);
    case 'code': return new CodeAgent(providerConfig, workspaceRoot);
    case 'test': return new TestAgent(providerConfig, workspaceRoot);
    case 'devops': return new DevOpsAgent(providerConfig, workspaceRoot);
    case 'research': return new ResearchAgent(providerConfig, workspaceRoot);
    default:
      throw new Error(`Unknown agent type: ${type}`);
  }
}

/** Get agent metadata without creating an instance */
export function getAgentDefinition(type: AgentType): AgentDefinition | undefined {
  return AGENT_DEFINITIONS.find((a) => a.type === type);
}
