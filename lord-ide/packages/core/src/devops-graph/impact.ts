// LORD IDE — Impact tracing & lifecycle check recommendations (@lord/core)
// Bridges changed files -> impacted files/symbols via the DevOps graph ->
// concrete, evidence-backed lifecycle check & proof recommendations.

import { dirname } from 'path';
import type {
  DevOpsGraph,
  EvidenceConfidence,
  GraphEdge,
  ImpactAnalysis,
  ImpactedFile,
  LifecycleRecommendation,
  SourceLocation,
} from './types.js';

function normalizePath(file: string): string {
  return file.replace(/\\/g, '/').replace(/^\.\//, '');
}

function edgeFiles(edge: GraphEdge, graph: DevOpsGraph): string[] {
  const out = new Set<string>();
  for (const loc of edge.evidence) {
    if (loc.file) out.add(loc.file);
  }
  const fromNode = graph.nodes.find((n) => n.id === edge.from);
  const toNode = graph.nodes.find((n) => n.id === edge.to);
  if (fromNode?.file) out.add(fromNode.file);
  if (toNode?.file) out.add(toNode.file);
  return [...out];
}

function strongerConfidence(a: EvidenceConfidence, b: EvidenceConfidence): EvidenceConfidence {
  const rank: Record<EvidenceConfidence, number> = { explicit: 4, strong: 3, inferred: 2, unsupported: 1 };
  return rank[a] >= rank[b] ? a : b;
}

export function analyzeGraphImpact(graph: DevOpsGraph, changedFilesInput: string[]): ImpactAnalysis {
  const changedFiles = Array.from(new Set(changedFilesInput.map(normalizePath).filter(Boolean)));
  const changedSet = new Set(changedFiles);

  // 1. Collect all nodes touched by changed files (1st hop)
  const touchedNodeIds = new Set<string>();
  const seedEvidenceByNode = new Map<string, SourceLocation[]>();
  const nodeConfidence = new Map<string, EvidenceConfidence>();

  for (const edge of graph.edges) {
    const files = edgeFiles(edge, graph);
    if (!files.some((f) => changedSet.has(f))) continue;
    for (const nid of [edge.from, edge.to]) {
      touchedNodeIds.add(nid);
      const prev = seedEvidenceByNode.get(nid) ?? [];
      seedEvidenceByNode.set(nid, [...prev, ...edge.evidence]);
      const prevConf = nodeConfidence.get(nid);
      nodeConfidence.set(nid, prevConf ? strongerConfidence(prevConf, edge.confidence) : edge.confidence);
    }
  }

  // Expand 1 hop across inferred/config links (e.g. tf var -> ENV var)
  const expandedNodeIds = new Set(touchedNodeIds);
  for (const edge of graph.edges) {
    if (touchedNodeIds.has(edge.from) && !touchedNodeIds.has(edge.to)) {
      expandedNodeIds.add(edge.to);
      nodeConfidence.set(edge.to, edge.confidence);
      seedEvidenceByNode.set(edge.to, edge.evidence);
    } else if (touchedNodeIds.has(edge.to) && !touchedNodeIds.has(edge.from)) {
      expandedNodeIds.add(edge.from);
      nodeConfidence.set(edge.from, edge.confidence);
      seedEvidenceByNode.set(edge.from, edge.evidence);
    }
  }

  // 2. Find impacted files sharing those nodes
  const impactedByFile = new Map<string, ImpactedFile>();
  for (const edge of graph.edges) {
    const sharesFrom = expandedNodeIds.has(edge.from);
    const sharesTo = expandedNodeIds.has(edge.to);
    if (!sharesFrom && !sharesTo) continue;

    const sharedNodeId = sharesTo ? edge.to : edge.from;
    const sharedNode = graph.nodes.find((n) => n.id === sharedNodeId);
    if (!sharedNode || sharedNode.kind === 'file') continue;

    const files = edgeFiles(edge, graph);
    for (const f of files) {
      if (changedSet.has(f)) continue;
      const inferred = Boolean(edge.inferred) || edge.confidence === 'inferred' || nodeConfidence.get(sharedNodeId) === 'inferred';
      const confidence: EvidenceConfidence = inferred ? 'inferred' : edge.confidence;
      const existing = impactedByFile.get(f);
      const combinedEvidence = [...(seedEvidenceByNode.get(sharedNodeId) ?? []), ...edge.evidence].slice(0, 6);
      if (!existing || (!inferred && existing.inferred)) {
        impactedByFile.set(f, {
          file: f,
          reason: `Shares ${sharedNode.kind} "${sharedNode.label}" (${edge.label ?? edge.kind})`,
          confidence,
          inferred,
          viaNode: sharedNode.label,
          evidence: combinedEvidence,
        });
      }
    }
  }

  const impactedFiles = [...impactedByFile.values()];
  const allRelevantFiles = new Set([...changedFiles, ...impactedFiles.map((i) => i.file)]);

  // 3. Build evidence-backed lifecycle recommendations
  const recommendations: LifecycleRecommendation[] = [];
  const addRec = (rec: LifecycleRecommendation) => {
    if (recommendations.some((r) => r.id === rec.id)) return;
    recommendations.push(rec);
  };

  const evidenceForFiles = (files: string[]): SourceLocation[] => {
    const locs: SourceLocation[] = [];
    for (const f of files) {
      const imp = impactedByFile.get(f);
      if (imp) locs.push(...imp.evidence);
      for (const e of graph.edges) {
        if (e.evidence.some((loc) => loc.file === f)) {
          locs.push(...e.evidence.filter((loc) => loc.file === f));
        }
      }
    }
    return locs.slice(0, 6);
  };

  const nodesForFiles = (files: string[]): string[] => {
    const labels = new Set<string>();
    for (const f of files) {
      for (const e of graph.edges) {
        if (e.evidence.some((loc) => loc.file === f)) {
          const to = graph.nodes.find((n) => n.id === e.to);
          if (to && to.kind !== 'file') labels.add(to.label);
        }
      }
    }
    return [...labels].slice(0, 8);
  };

  const isSuggestedForFiles = (files: string[]): { suggested: boolean; confidence: EvidenceConfidence } => {
    const directlyChanged = files.some((f) => changedSet.has(f));
    if (directlyChanged) return { suggested: false, confidence: 'explicit' };
    const imp = files.map((f) => impactedByFile.get(f)).filter((x): x is ImpactedFile => Boolean(x));
    const hasFact = imp.some((i) => !i.inferred);
    return hasFact
      ? { suggested: false, confidence: 'strong' }
      : { suggested: true, confidence: 'inferred' };
  };

  // App code or package.json -> tests + trivy_fs
  const appFiles = [...allRelevantFiles].filter((f) => /\.(ts|tsx|js|jsx|py|go|rs)$/i.test(f));
  if (appFiles.length > 0) {
    const { suggested, confidence } = isSuggestedForFiles(appFiles);
    addRec({
      id: 'rec:app:test',
      stage: 'check',
      toolId: 'runner.exec',
      kind: 'test',
      title: 'Run project test suite',
      input: { command: 'npm', args: ['test'] },
      reason: `Application files impacted: ${appFiles.slice(0, 3).join(', ')}`,
      confidence,
      suggested,
      supportingFiles: appFiles,
      supportingNodes: nodesForFiles(appFiles),
      evidence: evidenceForFiles(appFiles),
    });
    addRec({
      id: 'rec:app:trivy-fs',
      stage: 'check',
      toolId: 'security.trivy_fs',
      kind: 'scan',
      title: 'Scan application filesystem with Trivy',
      input: { targetPath: '.' },
      reason: `Verify dependencies and filesystem after changes touching ${appFiles[0]}`,
      confidence,
      suggested,
      supportingFiles: appFiles,
      supportingNodes: nodesForFiles(appFiles),
      evidence: evidenceForFiles(appFiles),
    });
  }

  // Docker / Compose -> compose_config + trivy_config
  const composeFiles = [...allRelevantFiles].filter((f) => /(docker-)?compose.*\.ya?ml$/i.test(f));
  for (const cf of composeFiles) {
    const { suggested, confidence } = isSuggestedForFiles([cf]);
    addRec({
      id: `rec:compose:${cf}`,
      stage: 'check',
      toolId: 'docker.compose_config',
      kind: 'plan',
      title: `Validate Compose config (${cf})`,
      input: { file: cf },
      reason: `Compose configuration ${cf} is directly changed or shares env/service links`,
      confidence,
      suggested,
      supportingFiles: [cf],
      supportingNodes: nodesForFiles([cf]),
      evidence: evidenceForFiles([cf]),
    });
  }

  // Terraform -> validate + plan + checkov
  const tfFiles = [...allRelevantFiles].filter((f) => /\.(tf|tfvars|tofu)$/i.test(f));
  if (tfFiles.length > 0) {
    const tfDirs = Array.from(new Set(tfFiles.map((f) => dirname(f))));
    for (const dir of tfDirs) {
      const dirFiles = tfFiles.filter((f) => dirname(f) === dir);
      const { suggested, confidence } = isSuggestedForFiles(dirFiles);
      addRec({
        id: `rec:tf:validate:${dir}`,
        stage: 'check',
        toolId: 'terraform.validate',
        kind: 'plan',
        title: `Validate Terraform (${dir})`,
        input: { cwd: dir },
        reason: `Terraform files impacted in ${dir}`,
        confidence,
        suggested,
        supportingFiles: dirFiles,
        supportingNodes: nodesForFiles(dirFiles),
        evidence: evidenceForFiles(dirFiles),
      });
      addRec({
        id: `rec:tf:plan:${dir}`,
        stage: 'check',
        toolId: 'terraform.plan',
        kind: 'plan',
        title: `Run Terraform plan (${dir})`,
        input: { cwd: dir },
        reason: `Preview infrastructure delta for ${dir} before approval`,
        confidence,
        suggested,
        supportingFiles: dirFiles,
        supportingNodes: nodesForFiles(dirFiles),
        evidence: evidenceForFiles(dirFiles),
      });
    }
  }

  // Helm / Kubernetes -> helm.template / trivy_config
  const k8sFiles = [...allRelevantFiles].filter((f) => /(k8s|kubernetes|helm|charts?|manifests?)/i.test(f) && /\.ya?ml$/i.test(f));
  if (k8sFiles.length > 0) {
    const { suggested, confidence } = isSuggestedForFiles(k8sFiles);
    addRec({
      id: 'rec:k8s:trivy-config',
      stage: 'check',
      toolId: 'security.trivy_config',
      kind: 'scan',
      title: 'Scan Kubernetes / Helm manifests with Trivy',
      input: { targetPath: dirname(k8sFiles[0]!) },
      reason: `Kubernetes/Helm manifests impacted: ${k8sFiles.slice(0, 3).join(', ')}`,
      confidence,
      suggested,
      supportingFiles: k8sFiles,
      supportingNodes: nodesForFiles(k8sFiles),
      evidence: evidenceForFiles(k8sFiles),
    });
  }

  // CI YAML -> ci.github_actions.validate
  const ciFiles = [...allRelevantFiles].filter((f) => /^\.github\/workflows\/.*\.ya?ml$/i.test(f));
  if (ciFiles.length > 0) {
    const { suggested, confidence } = isSuggestedForFiles(ciFiles);
    addRec({
      id: 'rec:ci:gha',
      stage: 'check',
      toolId: 'ci.github_actions.validate',
      kind: 'ci',
      title: 'Validate GitHub Actions workflows',
      input: { path: '.github/workflows' },
      reason: `Workflow file(s) changed: ${ciFiles.join(', ')}`,
      confidence,
      suggested,
      supportingFiles: ciFiles,
      supportingNodes: [],
      evidence: evidenceForFiles(ciFiles),
    });
  }

  // Prometheus / PromQL -> post-deploy health & query proof
  const promFiles = [...allRelevantFiles].filter(
    (f) => /prometheus|alert|rule/i.test(f) || /\.promql$/i.test(f),
  );
  if (promFiles.length > 0) {
    const { suggested, confidence } = isSuggestedForFiles(promFiles);
    addRec({
      id: 'rec:proof:prometheus',
      stage: 'proof',
      toolId: 'observability.prometheus_health',
      kind: 'health',
      title: 'Verify Prometheus health & scrape targets',
      input: {},
      reason: `Prometheus/monitoring config impacted: ${promFiles.slice(0, 3).join(', ')}`,
      confidence,
      suggested,
      supportingFiles: promFiles,
      supportingNodes: nodesForFiles(promFiles),
      evidence: evidenceForFiles(promFiles),
    });
  }

  return {
    changedFiles,
    impactedFiles,
    recommendations,
  };
}
