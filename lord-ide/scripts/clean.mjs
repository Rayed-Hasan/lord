import { rimraf } from 'rimraf';

const targets = [
  'packages/*/dist',
  'packages/*/tsconfig.tsbuildinfo',
  'packages/*/*.tsbuildinfo',
  'apps/*/dist',
  'apps/*/dist-electron',
  'apps/*/.next',
  'apps/*/out',
];

await rimraf(targets);
console.log('[LORD] Workspace build artifacts cleaned.');
