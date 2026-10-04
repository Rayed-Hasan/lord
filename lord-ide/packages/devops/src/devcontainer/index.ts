// LORD IDE — Dev Containers (Phase 6.10)
// Configure and launch development containers: presets for common stacks,
// validation, and `devcontainer.json` generation. Zed dev_container inspired.

export interface DevContainerConfig {
  name: string;
  image?: string;
  build?: {
    dockerfile: string;
    context?: string;
    args?: Record<string, string>;
  };
  features?: Record<string, Record<string, unknown>>;
  forwardPorts?: number[];
  postCreateCommand?: string;
  remoteUser?: string;
  containerEnv?: Record<string, string>;
  customizations?: Record<string, unknown>;
}

export const DEVCONTAINER_PRESETS: Record<string, DevContainerConfig> = {
  node: {
    name: 'LORD — Node.js',
    image: 'mcr.microsoft.com/devcontainers/typescript-node:20',
    features: {
      'ghcr.io/devcontainers/features/git:1': {},
      'ghcr.io/devcontainers/features/github-cli:1': {},
    },
    forwardPorts: [3000, 5173],
    postCreateCommand: 'pnpm install',
    remoteUser: 'node',
  },
  python: {
    name: 'LORD — Python',
    image: 'mcr.microsoft.com/devcontainers/python:3.12',
    features: {
      'ghcr.io/devcontainers/features/common-utils:2': {},
    },
    forwardPorts: [8000, 8888],
    postCreateCommand: 'pip install -r requirements.txt',
    remoteUser: 'vscode',
  },
  rust: {
    name: 'LORD — Rust',
    image: 'mcr.microsoft.com/devcontainers/rust:1',
    features: {
      'ghcr.io/devcontainers/features/rust:1': {},
    },
    forwardPorts: [8080],
    postCreateCommand: 'cargo build',
    remoteUser: 'vscode',
  },
  go: {
    name: 'LORD — Go',
    image: 'mcr.microsoft.com/devcontainers/go:1.23',
    features: {
      'ghcr.io/devcontainers/features/docker-in-docker:2': {},
    },
    forwardPorts: [8080],
    postCreateCommand: 'go mod download',
    remoteUser: 'vscode',
  },
  fullstack: {
    name: 'LORD — Fullstack',
    image: 'mcr.microsoft.com/devcontainers/typescript-node:20',
    features: {
      'ghcr.io/devcontainers/features/docker-in-docker:2': {},
      'ghcr.io/devcontainers/features/node:1': {},
      'ghcr.io/devcontainers/features/python:1': {},
    },
    forwardPorts: [3000, 5173, 5432],
    postCreateCommand: 'pnpm install && docker compose up -d',
    remoteUser: 'node',
  },
};

/** Instantiate a preset with overrides. Throws on unknown preset ids. */
export function buildDevcontainer(
  presetId: keyof typeof DEVCONTAINER_PRESETS | string,
  overrides: Partial<DevContainerConfig> = {},
): DevContainerConfig {
  const preset = DEVCONTAINER_PRESETS[presetId];
  if (!preset) {
    throw new Error(`Unknown devcontainer preset: ${presetId} (available: ${Object.keys(DEVCONTAINER_PRESETS).join(', ')})`);
  }
  return {
    ...preset,
    ...overrides,
    features: { ...preset.features, ...overrides.features },
    containerEnv: { ...preset.containerEnv, ...overrides.containerEnv },
    customizations: { ...preset.customizations, ...overrides.customizations },
  };
}

/** Return a list of problems (empty = valid). */
export function validateDevcontainer(config: DevContainerConfig): string[] {
  const problems: string[] = [];
  if (!config.name || config.name.trim().length === 0) {
    problems.push('name is required');
  }
  if (!config.image && !config.build) {
    problems.push("either 'image' or 'build.dockerfile' is required");
  }
  if (config.build && !config.build.dockerfile) {
    problems.push('build.dockerfile is required when using build');
  }
  for (const port of config.forwardPorts ?? []) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      problems.push(`invalid forwarded port: ${port}`);
    }
  }
  return problems;
}

/** Serialize to `devcontainer.json` content (with $schema, 2-space indent). */
export function toDevcontainerJson(config: DevContainerConfig): string {
  const doc: Record<string, unknown> = {
    $schema: 'https://containers.dev/implementors/json_schema/devcontainer.schema.json',
    name: config.name,
  };
  if (config.image) doc['image'] = config.image;
  if (config.build) {
    doc['build'] = {
      dockerfile: config.build.dockerfile,
      ...(config.build.context ? { context: config.build.context } : {}),
      ...(config.build.args ? { args: config.build.args } : {}),
    };
  }
  if (config.features && Object.keys(config.features).length > 0) doc['features'] = config.features;
  if (config.forwardPorts?.length) doc['forwardPorts'] = config.forwardPorts;
  if (config.postCreateCommand) doc['postCreateCommand'] = config.postCreateCommand;
  if (config.remoteUser) doc['remoteUser'] = config.remoteUser;
  if (config.containerEnv && Object.keys(config.containerEnv).length > 0) doc['containerEnv'] = config.containerEnv;
  if (config.customizations && Object.keys(config.customizations).length > 0) doc['customizations'] = config.customizations;
  return JSON.stringify(doc, null, 2) + '\n';
}
