import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  DockerService,
  parseDockerPs,
  parseDockerImages,
} from '../src/docker/index.js';
import { PipelineDAG, toGitHubActions, toGitLabCI, PipelineValidationError } from '../src/pipeline/index.js';
import {
  DEVCONTAINER_PRESETS,
  buildDevcontainer,
  validateDevcontainer,
  toDevcontainerJson,
} from '../src/devcontainer/index.js';

function makeExecutor(stdout = '', stderr = '', exitCode = 0) {
  return {
    exec: vi.fn().mockResolvedValue({ command: '', stdout, stderr, exitCode, durationMs: 10 }),
  };
}

describe('docker integration (Phase 6.5)', () => {
  it('parses docker ps and images output', () => {
    const ps = parseDockerPs(
      [
        JSON.stringify({ ID: 'abc123', Names: '/lord', Image: 'node:20', Status: 'Up 5m', State: 'running', Ports: '0.0.0.0:3000->3000/tcp', CreatedAt: '2026-09-30T10:00:00Z' }),
        JSON.stringify({ ID: 'def456', Names: 'lord-api', Image: 'nginx:alpine', Status: 'Exited (0) 1h', State: 'exited', Ports: '', CreatedAt: '2026-09-29T08:00:00Z' }),
      ].join('\n'),
    );
    expect(ps).toHaveLength(2);
    expect(ps[0]!).toMatchObject({ id: 'abc123', name: '/lord', state: 'running', ports: '0.0.0.0:3000->3000/tcp' });

    const images = parseDockerImages(
      [
        JSON.stringify({ ID: 'sha256:1234', Repository: 'lord/api', Tag: 'latest', Size: '123MB', CreatedAt: '2026-09-28T00:00:00Z' }),
        JSON.stringify({ ID: 'sha256:5678', Repository: '', Tag: 'latest', Size: '45MB', CreatedAt: '2026-09-28T00:00:00Z' }),
      ].join('\n'),
    );
    expect(images).toHaveLength(2);
    expect(images[0]!.repository).toBe('lord/api');
  });

  it('writes build, run, stop and logs commands', async () => {
    const exec = makeExecutor();
    const service = new DockerService(exec as unknown as DockerService['exec']);

    await service.build('lord-api:dev', '.', { dockerfile: 'Dockerfile.dev', buildArgs: { TARGET: 'prod' } });
    expect(exec.exec).toHaveBeenCalledWith('docker', [
      'build', '-t', 'lord-api:dev', '-f', 'Dockerfile.dev', '--build-arg', 'TARGET=prod', '.',
    ]);

    await service.run('lord-api:dev', { name: 'lord-api', ports: ['3000:3000'], env: { NODE_ENV: 'development' }, detach: true, remove: false, volumes: [{ host: '/src', container: '/app' }] });
    expect(exec.exec).toHaveBeenCalledWith('docker', expect.arrayContaining(['run', '-d', '--name', 'lord-api', '-p', '3000:3000', '-e', 'NODE_ENV=development', '-v', '/src:/app', 'lord-api:dev']));

    await service.stop('lord-api');
    expect(exec.exec).toHaveBeenCalledWith('docker', ['stop', 'lord-api']);

    await service.logs('lord-api');
    expect(exec.exec).toHaveBeenCalledWith('docker', ['logs', '--tail', '100', 'lord-api']);
  });

  it('reports daemon availability and throws on command failure', async () => {
    const exec = makeExecutor('', 'docker: command not found', 127);
    const service = new DockerService(exec as unknown as DockerService['exec']);
    expect(await service.available()).toBe(false);
    await expect(service.listContainers()).rejects.toThrow('command not found');
  });
});

describe('pipeline designer (Phase 6.6)', () => {
  let pipeline: PipelineDAG;

  const builder = (id: string, steps: { name: string; run: string }[]) => ({ id, name: `Stage ${id}`, needs: [] as string[], steps });

  beforeEach(() => {
    pipeline = new PipelineDAG();
    pipeline
      .addStage(builder('build', [{ name: 'Checkout', run: 'pnpm install' }, { name: 'Compile', run: 'pnpm run build' }]))
      .addStage(builder('test', [{ name: 'Unit', run: 'pnpm test' }]))
      .addStage(builder('integration', [{ name: 'E2E', run: 'pnpm test:e2e' }]))
      .addStage(builder('e2e', [{ name: 'Report', run: 'pnpm run report' }]));
  });

  it('executes the DAG in dependency order', () => {
    expect(pipeline.executionOrder()).toEqual(['build', 'test', 'integration', 'e2e']);
  });

  it('rejects unknown needs', () => {
    pipeline.addStage({ id: 'deploy', name: 'Stage deploy', needs: ['nonexistent'], steps: [{ name: 'Ship', run: 'aws deploy' }] });
    expect(() => pipeline.executionOrder()).toThrow(PipelineValidationError);
  });

  it('rejects cycles', () => {
    pipeline.addStage({ id: 'x', name: 'Stage x', needs: ['y'], steps: [{ name: 'X', run: 'x' }] });
    pipeline.addStage({ id: 'y', name: 'Stage y', needs: ['x'], steps: [{ name: 'Y', run: 'y' }] });
    expect(() => pipeline.executionOrder()).toThrow(PipelineValidationError);
  });

  it('exports valid GitHub Actions YAML', () => {
    const yaml = toGitHubActions({ name: 'LORD CI', on: { branches: ['main'], events: ['push'] }, stages: pipeline.stagesList });
    expect(yaml).toContain('name: LORD CI');
    expect(yaml).toContain('push:');
    expect(yaml).toContain('jobs:');
    expect(yaml).toContain('- name: Checkout');
    expect(yaml).toContain('uses: actions/checkout@v4');
    const order = ['  build:', '  test:', '  integration:', '  e2e:'];
    let cursor = -1;
    for (const key of order) {
      const at = yaml.indexOf(key);
      expect(at).toBeGreaterThan(cursor);
      cursor = at;
    }
  });

  it('exports valid GitLab CI YAML with stage ordering', () => {
    const yaml = toGitLabCI({ name: 'LORD CI', stages: pipeline.stagesList });
    const order = yaml.match(/^  - (\w+)/gm)!.map((l) => l.trim().replace(/^- /, ''));
    expect(order).toEqual(['build', 'test', 'integration', 'e2e']);
    expect(yaml).toContain('  stage: build');
    expect(yaml).toContain('  script:');
    expect(yaml).toContain('pnpm install');
  });

  it('validates non-empty stages and empty needs', () => {
    const empty = new PipelineDAG().addStage(builder('x', []));
    expect(() => empty.validate()).toThrow(PipelineValidationError);
  });
});

describe('dev containers (Phase 6.10)', () => {
  it('builds presets and validates them', () => {
    for (const name of Object.keys(DEVCONTAINER_PRESETS)) {
      const cfg = buildDevcontainer(name as keyof typeof DEVCONTAINER_PRESETS);
      expect(cfg.name.toLowerCase()).toContain(name);
      expect(validateDevcontainer(cfg)).toEqual([]);
    }
  });

  it('applies overrides, including custom features and env', () => {
    const cfg = buildDevcontainer('node', {
      name: 'Custom Node',
      forwardPorts: [3000],
      remoteUser: 'vscode',
      containerEnv: { DEBUG: 'app:*' },
    });
    expect(cfg.forwardPorts).toEqual([3000]);
    expect(cfg.containerEnv).toEqual({ DEBUG: 'app:*' });
  });

  it('throws on unknown preset', () => {
    expect(() => buildDevcontainer('nonexistent' as never)).toThrow('preset');
  });

  it('returns validation problems', () => {
    expect(validateDevcontainer({})).toEqual(expect.arrayContaining(['name is required', "either 'image' or 'build.dockerfile' is required"]));
    expect(validateDevcontainer({ name: 'x', forwardPorts: [70000] })).toEqual(
      expect.arrayContaining([expect.stringContaining('invalid forwarded port')]),
    );
  });

  it('serializes devcontainer.json with the $schema', () => {
    const cfg = buildDevcontainer('python');
    const json = toDevcontainerJson(cfg);
    expect(json).toContain('$schema');
    expect(json).toContain('"image"');
    expect(json).toContain('pip install -r requirements.txt');
    expect(() => JSON.parse(json)).not.toThrow();
  });
});
