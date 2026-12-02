// LORD IDE — CI/CD Pipeline Designer (Phase 6.6)
// Visual-DAG model for CI pipelines: stages with dependencies, validated as
// an acyclic graph, exported to valid GitHub Actions or GitLab CI YAML with
// a dependency-free emitter. ZCode dynamic-workflow visual DAGs inspired.

export interface PipelineStep {
  name: string;
  run: string;
  /** GitHub Action to use (GitHub export only). */
  uses?: string;
  env?: Record<string, string>;
}

export interface PipelineStage {
  id: string;
  name: string;
  /** Stage ids that must complete first. */
  needs: string[];
  /** Container image for the job (GitLab `image`, GitHub `container`). */
  image?: string;
  steps: PipelineStep[];
  /** Only run when this expression is truthy (GitHub `if`). */
  condition?: string;
}

export interface PipelineDefinition {
  name: string;
  /** GitHub-style triggers, e.g. ['push', 'pull_request'] or branch objects. */
  on?: { branches?: string[]; events?: string[] };
  stages: PipelineStage[];
}

export class PipelineValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PipelineValidationError';
  }
}

export class PipelineDAG {
  private readonly stages = new Map<string, PipelineStage>();

  public addStage(stage: PipelineStage): this {
    if (this.stages.has(stage.id)) {
      throw new PipelineValidationError(`Duplicate stage id: ${stage.id}`);
    }
    this.stages.set(stage.id, stage);
    return this;
  }

  public get stagesList(): PipelineStage[] {
    return [...this.stages.values()];
  }

  /** Topologically sorted stage ids. Throws on unknown refs or cycles. */
  public executionOrder(): string[] {
    this.validate();
    const order: string[] = [];
    const visiting = new Set<string>();
    const done = new Set<string>();

    const visit = (id: string): void => {
      if (done.has(id)) return;
      if (visiting.has(id)) {
        throw new PipelineValidationError(`Dependency cycle detected at stage '${id}'`);
      }
      visiting.add(id);
      const stage = this.stages.get(id)!;
      for (const dep of stage.needs) visit(dep);
      visiting.delete(id);
      done.add(id);
      order.push(id);
    };
    for (const id of this.stages.keys()) visit(id);
    return order;
  }

  /** Throws PipelineValidationError on empty/duplicate stages, unknown needs, or cycles. */
  public validate(): void {
    if (this.stages.size === 0) {
      throw new PipelineValidationError('Pipeline has no stages');
    }
    for (const stage of this.stages.values()) {
      if (stage.steps.length === 0) {
        throw new PipelineValidationError(`Stage '${stage.id}' has no steps`);
      }
      for (const dep of stage.needs) {
        if (!this.stages.has(dep)) {
          throw new PipelineValidationError(`Stage '${stage.id}' depends on unknown stage '${dep}'`);
        }
      }
    }
    // cycle detection via DFS
    const visiting = new Set<string>();
    const done = new Set<string>();
    const visit = (id: string): void => {
      if (done.has(id)) return;
      if (visiting.has(id)) {
        throw new PipelineValidationError(`Dependency cycle detected at stage '${id}'`);
      }
      visiting.add(id);
      for (const dep of this.stages.get(id)!.needs) visit(dep);
      visiting.delete(id);
      done.add(id);
    };
    for (const id of this.stages.keys()) visit(id);
  }
}

// ─── YAML emitter (dependency-free) ─────────────────────────────────────────

function yamlScalar(value: string): string {
  if (/^[A-Za-z0-9_][A-Za-z0-9_./@{}=$: -]*$/.test(value) && !/^[\s:$#-]|:$/.test(value) && !value.includes(' #')) {
    return value;
  }
  return JSON.stringify(value);
}

function yamlLines(lines: string[]): string {
  return lines.join('\n') + '\n';
}

/** Emit the DAG as a valid GitHub Actions workflow. */
export function toGitHubActions(
  pipeline: PipelineDefinition,
  options: { runsOn?: string; checkout?: boolean } = {},
): string {
  const dag = new PipelineDAG();
  for (const stage of pipeline.stages) dag.addStage(stage);
  const order = dag.executionOrder();

  const lines: string[] = [`name: ${yamlScalar(pipeline.name)}`, 'on:'];
  const events = pipeline.on?.events ?? ['push', 'pull_request'];
  for (const event of events) {
    if (event === 'push' && pipeline.on?.branches?.length) {
      lines.push(`  push:`, `    branches: [${pipeline.on.branches.map((b) => yamlScalar(b)).join(', ')}]`);
    } else {
      lines.push(`  ${event}:`);
    }
  }
  lines.push('', 'jobs:');

  for (const stageId of order) {
    const stage = pipeline.stages.find((s) => s.id === stageId)!;
    lines.push(`  ${stageId}:`);
    lines.push(`    name: ${yamlScalar(stage.name)}`);
    lines.push(`    runs-on: ${options.runsOn ?? 'ubuntu-latest'}`);
    if (stage.image) lines.push(`    container: ${yamlScalar(stage.image)}`);
    if (stage.needs.length > 0) {
      lines.push(`    needs: [${stage.needs.map((n) => yamlScalar(n)).join(', ')}]`);
    }
    if (stage.condition) lines.push(`    if: ${yamlScalar(stage.condition)}`);
    lines.push('    steps:');
    if (options.checkout !== false) {
      lines.push(`      - name: Checkout`, `        uses: actions/checkout@v4`);
    }
    for (const step of stage.steps) {
      lines.push(`      - name: ${yamlScalar(step.name)}`);
      if (step.uses) lines.push(`        uses: ${yamlScalar(step.uses)}`);
      if (step.run) lines.push(`        run: ${yamlScalar(step.run)}`);
      if (step.env && Object.keys(step.env).length > 0) {
        lines.push(`        env:`);
        for (const [key, value] of Object.entries(step.env)) {
          lines.push(`          ${key}: ${yamlScalar(value)}`);
        }
      }
    }
  }
  return yamlLines(lines);
}

/** Emit the DAG as a valid GitLab CI configuration. */
export function toGitLabCI(
  pipeline: PipelineDefinition,
  options: { unsupportedUses?: 'comment' | 'omit' } = {},
): string {
  const dag = new PipelineDAG();
  for (const stage of pipeline.stages) dag.addStage(stage);
  const order = dag.executionOrder();

  const lines: string[] = ['stages:'];
  for (const stageId of order) lines.push(`  - ${yamlScalar(stageId)}`);
  lines.push('');

  for (const stageId of order) {
    const stage = pipeline.stages.find((s) => s.id === stageId)!;
    lines.push(`${stageId}:`);
    lines.push(`  stage: ${yamlScalar(stageId)}`);
    if (stage.image) lines.push(`  image: ${yamlScalar(stage.image)}`);
    if (stage.needs.length > 0) {
      lines.push(`  needs: [${stage.needs.map((n) => yamlScalar(n)).join(', ')}]`);
    }
    if (stage.condition) lines.push(`  rules:`);
    if (stage.condition) {
      lines.push(`    - if: ${yamlScalar('$' + stage.condition)}`);
    }
    lines.push(`  script:`);
    for (const step of stage.steps) {
      if (step.uses) {
        if ((options.unsupportedUses ?? 'comment') === 'comment') {
          lines.push(`    # uses (unsupported in GitLab): ${step.uses}`);
        }
        continue;
      }
      if (step.env) {
        for (const [key, value] of Object.entries(step.env)) {
          lines.push(`    - export ${key}=${yamlScalar(value)}`);
        }
      }
      if (step.run) lines.push(`    - ${yamlScalar(step.run)}`);
    }
    lines.push('');
  }
  return yamlLines(lines);
}

/** Emit the DAG as a declarative Jenkinsfile. */
export function toJenkinsfile(
  pipeline: PipelineDefinition,
  options: { agent?: string } = {},
): string {
  const dag = new PipelineDAG();
  for (const stage of pipeline.stages) dag.addStage(stage);
  const order = dag.executionOrder();

  const lines: string[] = [
    `// Generated by LORD IDE Pipeline Designer — ${pipeline.name}`,
    'pipeline {',
    `  agent ${options.agent ?? 'any'}`,
    '  stages {',
  ];

  for (const stageId of order) {
    const stage = pipeline.stages.find((s) => s.id === stageId)!;
    lines.push(`    stage(${JSON.stringify(stage.name)}) {`);
    if (stage.image) {
      lines.push(`      agent { docker { image ${JSON.stringify(stage.image)} } }`);
    }
    if (stage.condition) {
      lines.push('      when {');
      lines.push(`        expression { return ${stage.condition} }`);
      lines.push('      }');
    }
    lines.push('      steps {');
    for (const step of stage.steps) {
      if (step.uses) {
        lines.push(`        // action: ${step.uses}`);
      }
      if (step.env && Object.keys(step.env).length > 0) {
        const envPairs = Object.entries(step.env).map(([k, v]) => `${k}=${JSON.stringify(v)}`);
        lines.push(`        withEnv([${envPairs.join(', ')}]) {`);
        if (step.run) lines.push(`          sh ${JSON.stringify(step.run)}`);
        lines.push('        }');
      } else if (step.run) {
        lines.push(`        sh ${JSON.stringify(step.run)}`);
      }
    }
    lines.push('      }');
    lines.push('    }');
  }

  lines.push('  }', '}');
  return yamlLines(lines);
}

/** Emit the DAG as a CircleCI 2.1 `.circleci/config.yml`. */
export function toCircleCIConfig(
  pipeline: PipelineDefinition,
  options: { defaultImage?: string } = {},
): string {
  const dag = new PipelineDAG();
  for (const stage of pipeline.stages) dag.addStage(stage);
  const order = dag.executionOrder();
  const defaultImage = options.defaultImage ?? 'cimg/node:20.11';

  const lines: string[] = ['version: 2.1', '', 'jobs:'];

  for (const stageId of order) {
    const stage = pipeline.stages.find((s) => s.id === stageId)!;
    lines.push(`  ${stageId}:`);
    lines.push('    docker:');
    lines.push(`      - image: ${yamlScalar(stage.image ?? defaultImage)}`);
    lines.push('    steps:');
    lines.push('      - checkout');
    for (const step of stage.steps) {
      if (step.uses) {
        lines.push(`      # uses (GitHub Action): ${step.uses}`);
      }
      if (step.run) {
        lines.push('      - run:');
        lines.push(`          name: ${yamlScalar(step.name)}`);
        lines.push(`          command: ${yamlScalar(step.run)}`);
        if (step.env && Object.keys(step.env).length > 0) {
          lines.push('          environment:');
          for (const [k, v] of Object.entries(step.env)) {
            lines.push(`            ${k}: ${yamlScalar(v)}`);
          }
        }
      }
    }
  }

  lines.push('', 'workflows:', `  ${pipeline.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'pipeline'}:`);
  lines.push('    jobs:');
  for (const stageId of order) {
    const stage = pipeline.stages.find((s) => s.id === stageId)!;
    if (stage.needs.length > 0) {
      lines.push(`      - ${stageId}:`);
      lines.push(`          requires: [${stage.needs.map((n) => yamlScalar(n)).join(', ')}]`);
    } else {
      lines.push(`      - ${stageId}`);
    }
  }

  return yamlLines(lines);
}
