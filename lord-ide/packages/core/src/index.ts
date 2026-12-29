// LORD IDE — @lord/core
// Central export for shared types, utilities and constants

export * from './types/index.js';
export * from './constants/index.js';
export * from './utils/index.js';
export * from './events/index.js';
export * from './config/index.js';

// Phase 1 — Core Engine Overhaul
export * from './services/index.js';
export * from './model/index.js';
export * from './buffer/index.js';
export * from './rpc/index.js';

// Phase 3 — Smart Code Engine
export * from './apply/diff.js';
export * from './apply/matcher.js';
export * from './apply/engine.js';
export * from './prediction/index.js';
export * from './refactor/index.js';
export * from './vim/index.js';
export * from './multi-buffer/index.js';

// Phase 4 — Data Science Suite
export * from './notebook/index.js';
export * from './repl/index.js';

// Phase 6 — DevOps Command Center
export * from './terminal/index.js';
export * from './build/index.js';
export * from './remote/index.js';

// Phase 9 — Performance & Security Fortress
export * from './telemetry/index.js';
export * from './permission/index.js';
export * from './architecture/index.js';
export * from './indexer/index.js';
export * from './diagnostics/index.js';

// Phase 10 — Auto-update
export * from './updater/index.js';

// Language intelligence & DevOps evidence graph
export * from './language-intelligence/index.js';
export * from './devops-graph/index.js';

// Native Rust Speed Engine (Zed-inspired) & General LSP Client & Security Guard
export * from './native/zed-core.js';
export * from './lsp/client.js';
export * from './security/workspace-guard.js';
