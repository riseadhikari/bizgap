export type EntityType =
  'Customer' | 'Product' | 'Market' | 'Capability' | 'Partner' | 'Need' | 'Channel' | 'Other';
export type GraphNode = { id: string; label: string; type: EntityType };
export type Evidence = { documentId: string; documentName: string; quote: string };
export type GraphEdge = {
  id: string;
  source: string;
  target: string;
  relation: string;
  evidence: Evidence[];
};
export type KnowledgeGraph = { nodes: GraphNode[]; edges: GraphEdge[] };
export type Triangle = {
  id: string;
  source: string;
  target: string;
  bridges: string[];
  edgeIds: string[];
  score: number;
};
export type Gap = {
  id: string;
  triangleId: string;
  title: string;
  category: 'Revenue' | 'Product' | 'Partnership' | 'Operations';
  priority: 'high' | 'medium' | 'low';
  confidence: number;
  summary: string;
  reasoning: string;
  evidence: Evidence[];
  nextSteps: string[];
  validationQuestion: string;
  impact: string;
  source: string;
  target: string;
  bridges: string[];
};
export type SourceDocument = {
  id: string;
  name: string;
  text: string;
  size: number;
  storagePath?: string;
};
export type Analysis = {
  id: string;
  projectId: string;
  title: string;
  createdAt: string;
  graph: KnowledgeGraph;
  triangles: Triangle[];
  gaps: Gap[];
  executiveSummary: string;
  sources: SourceDocument[];
  model: string;
  demo?: boolean;
};
export type Project = { id: string; name: string; created_at: string };
export type ProgressEvent = {
  stage: string;
  message: string;
  progress: number;
  analysis?: Analysis;
  error?: string;
};
