export type EvidenceKind =
  | 'env-read'
  | 'env-write'
  | 'config-value'
  | 'infra-output'
  | 'deploy-target'
  | 'runtime-signal'
  | 'file-reference'
  | 'symbol-reference';

export type EvidenceConfidence = 'explicit' | 'strong' | 'inferred' | 'unsupported';

export interface SourceLocation {
  file: string;
  line?: number;
  column?: number;
  snippet?: string;
}

export interface GraphNode {
  id: string;
  kind:
    | 'file'
    | 'symbol'
    | 'environment-variable'
    | 'compose-service'
    | 'terraform-output'
    | 'kubernetes-resource'
    | 'pipeline'
    | 'container-image'
    | 'database'
    | 'query'
    | 'task'
    | 'process';
  label: string;
  file?: string;
  metadata?: Record<string, unknown>;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  kind: EvidenceKind;
  confidence: EvidenceConfidence;
  evidence: SourceLocation[];
  label?: string;
  inferred?: boolean;
}

export interface DevOpsGraph {
  root: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  generatedAt: string;
  summary: {
    filesScanned: number;
    explicitEdges: number;
    inferredEdges: number;
    unsupportedEdges: number;
  };
}
