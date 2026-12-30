// LORD IDE Web — Lifecycle service accessor
// One LifecycleService per workspace root; runs persist under <root>/.lord/lifecycle.

import { resolve } from 'path';
import { validateWorkspaceRoot } from '@lord/core';
import { LifecycleService } from '@lord/lifecycle';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');

const services = new Map<string, LifecycleService>();

export function getLifecycleService(workspaceRoot?: string): {
  service: LifecycleService;
  root: string;
} {
  const root = validateWorkspaceRoot(workspaceRoot ?? null, DEFAULT_WORKSPACE_ROOT);
  let service = services.get(root);
  if (!service) {
    service = new LifecycleService(root);
    services.set(root, service);
  }
  return { service, root };
}
