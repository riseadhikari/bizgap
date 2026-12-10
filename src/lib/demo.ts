import type { Analysis, GraphEdge, GraphNode, SourceDocument } from './types';
import { findOpenTriangles } from './analysis/triangles';
export const DEMO_FILES = [
  {
    name: 'customer-interviews.md',
    text: `# Northstar customer discovery — November 2026\n\nMeridian Health operates 24 clinics. Its operations lead reports spending 18 hours per week manually reconciling appointment exports. Meridian Health needs automated reporting and currently uses Northstar Analytics for dashboards.\n\nBloom Retail uses Northstar Analytics across 12 locations. Their finance lead requested automated reporting and a connection to their Shopify storefront. Bloom Retail currently exports orders manually.\n\nAtlas Logistics uses Northstar Analytics to monitor shipments. Atlas Logistics needs anomaly detection for delayed shipments. Their team has no automated alerts today.\n\nMeridian Health and Bloom Retail have both asked for a pilot of automated reporting within the next quarter. These are expressions of interest, not committed contracts.`,
  },
  {
    name: 'product-and-partners.md',
    text: `# Northstar product and partner inventory\n\nNorthstar Analytics provides dashboards and serves Meridian Health, Bloom Retail, and Atlas Logistics.\n\nReport Engine is a Northstar capability that supports automated reporting. Report Engine currently serves Bloom Retail in a limited beta. Report Engine has not been connected to Meridian Health. Report Engine generates scheduled CSV and PDF reports from structured data.\n\nSignal AI is a Northstar capability that provides anomaly detection. Signal AI is being tested internally. No customer deployment of Signal AI is listed in this inventory.\n\nCommerceBridge is a Northstar integration partner. CommerceBridge provides Shopify integration and already works with Bloom Retail on order exports. Northstar Analytics has a partnership with CommerceBridge but the product team has not shipped a native Shopify integration.\n\nThe healthcare market needs compliance audit trails. Meridian Health operates in the healthcare market. Northstar Analytics has a compliance audit trail capability used by its internal operations team. Healthcare deployment requires a security and privacy review; readiness is not confirmed.`,
  },
];
const sources: SourceDocument[] = DEMO_FILES.map((f, i) => ({
  id: `demo-doc-${i}`,
  name: f.name,
  text: f.text,
  size: f.text.length,
}));
const node = (id: string, label: string, type: GraphNode['type']): GraphNode => ({
  id,
  label,
  type,
});
const nodes: GraphNode[] = [
  node('northstar', 'Northstar Analytics', 'Product'),
  node('meridian', 'Meridian Health', 'Customer'),
  node('bloom', 'Bloom Retail', 'Customer'),
  node('atlas', 'Atlas Logistics', 'Customer'),
  node('reporting', 'Automated reporting', 'Need'),
  node('reports', 'Report Engine', 'Capability'),
  node('anomaly', 'Anomaly detection', 'Need'),
  node('signal', 'Signal AI', 'Capability'),
  node('commerce', 'CommerceBridge', 'Partner'),
  node('shopify', 'Shopify integration', 'Channel'),
  node('health', 'Healthcare', 'Market'),
  node('audit', 'Compliance audit trails', 'Capability'),
];
const edge = (
  source: string,
  target: string,
  relation: string,
  doc: number,
  quote: string,
): GraphEdge => ({
  id: `${source}-${target}`,
  source,
  target,
  relation,
  evidence: [{ documentId: sources[doc].id, documentName: sources[doc].name, quote }],
});
const edges: GraphEdge[] = [
  edge(
    'northstar',
    'meridian',
    'SERVES',
    0,
    'Meridian Health needs automated reporting and currently uses Northstar Analytics for dashboards.',
  ),
  edge(
    'northstar',
    'bloom',
    'SERVES',
    0,
    'Bloom Retail uses Northstar Analytics across 12 locations.',
  ),
  edge(
    'northstar',
    'atlas',
    'SERVES',
    0,
    'Atlas Logistics uses Northstar Analytics to monitor shipments.',
  ),
  edge(
    'meridian',
    'reporting',
    'NEEDS',
    0,
    'Meridian Health needs automated reporting and currently uses Northstar Analytics for dashboards.',
  ),
  edge(
    'bloom',
    'reporting',
    'NEEDS',
    0,
    'Their finance lead requested automated reporting and a connection to their Shopify storefront.',
  ),
  edge(
    'reports',
    'reporting',
    'PROVIDES',
    1,
    'Report Engine is a Northstar capability that supports automated reporting.',
  ),
  edge(
    'reports',
    'bloom',
    'SERVES',
    1,
    'Report Engine currently serves Bloom Retail in a limited beta.',
  ),
  edge(
    'atlas',
    'anomaly',
    'NEEDS',
    0,
    'Atlas Logistics needs anomaly detection for delayed shipments.',
  ),
  edge(
    'signal',
    'anomaly',
    'PROVIDES',
    1,
    'Signal AI is a Northstar capability that provides anomaly detection.',
  ),
  edge(
    'commerce',
    'shopify',
    'PROVIDES',
    1,
    'CommerceBridge provides Shopify integration and already works with Bloom Retail on order exports.',
  ),
  edge(
    'commerce',
    'bloom',
    'WORKS_WITH',
    1,
    'CommerceBridge provides Shopify integration and already works with Bloom Retail on order exports.',
  ),
  edge(
    'northstar',
    'commerce',
    'PARTNERS_WITH',
    1,
    'Northstar Analytics has a partnership with CommerceBridge but the product team has not shipped a native Shopify integration.',
  ),
  edge(
    'meridian',
    'health',
    'OPERATES_IN',
    1,
    'Meridian Health operates in the healthcare market.',
  ),
  edge('health', 'audit', 'NEEDS', 1, 'The healthcare market needs compliance audit trails.'),
];
const graph = { nodes, edges };
const triangles = findOpenTriangles(graph);
function triangle(a: string, b: string) {
  return triangles.find(
    (t) => [t.source, t.target].includes(a) && [t.source, t.target].includes(b),
  )!;
}
const t1 = triangle('meridian', 'reports'),
  t2 = triangle('atlas', 'signal'),
  t3 = triangle('meridian', 'audit');
export const demoAnalysis: Analysis = {
  id: 'demo',
  projectId: 'demo',
  title: 'Northstar growth opportunities',
  createdAt: '2026-12-10T16:00:00Z',
  graph,
  triangles,
  sources,
  model: 'Illustrative sample',
  demo: true,
  executiveSummary:
    'Your existing capabilities overlap with unmet customer requests. The strongest lead connects Meridian Health’s manual reporting workload to Report Engine, which is already in a customer beta. Two further hypotheses connect shipment alerts and healthcare audit needs to available capabilities. Validate delivery readiness and customer demand before committing resources.',
  gaps: [
    {
      id: 'gap-1',
      triangleId: t1.id,
      title: 'Bring automated reporting to Meridian',
      category: 'Revenue',
      priority: 'high',
      confidence: 91,
      summary:
        'An existing customer spends 18 hours a week reconciling exports. Your reporting capability may already solve the problem.',
      reasoning:
        'Meridian Health needs automated reporting. Report Engine provides it and is in beta with Bloom Retail. No deployment to Meridian appears in the graph. The shared need suggests an expansion pilot, subject to healthcare data requirements.',
      evidence: [
        edges[3].evidence[0],
        edges[5].evidence[0],
        {
          documentId: sources[0].id,
          documentName: sources[0].name,
          quote:
            'Its operations lead reports spending 18 hours per week manually reconciling appointment exports.',
        },
      ],
      nextSteps: [
        'Book a 30-minute workflow review with Meridian’s operations lead.',
        'Compare the export schema with Report Engine’s supported inputs.',
        'Offer a two-week pilot and measure hours saved against the 18-hour baseline.',
      ],
      validationQuestion:
        'Can Report Engine process Meridian’s appointment data within its security and privacy requirements?',
      impact:
        'Potential reduction in manual reporting time; revenue and willingness to pay remain unverified.',
      source: t1.source,
      target: t1.target,
      bridges: t1.bridges,
    },
    {
      id: 'gap-2',
      triangleId: t2.id,
      title: 'Turn shipment delays into proactive alerts',
      category: 'Product',
      priority: 'high',
      confidence: 84,
      summary:
        'Atlas needs anomaly detection. Signal AI provides that capability, but remains an internal experiment.',
      reasoning:
        'Atlas Logistics and Signal AI connect through anomaly detection. This is a specific customer problem matched to an internal capability, with an important readiness gap to validate.',
      evidence: [edges[7].evidence[0], edges[8].evidence[0]],
      nextSteps: [
        'Ask Atlas for anonymized historical shipment and delay data.',
        'Benchmark Signal AI against known delays.',
        'Define acceptable false-positive rates before proposing a customer pilot.',
      ],
      validationQuestion:
        'Does Signal AI detect shipment delays accurately enough on Atlas’s actual data?',
      impact: 'Potential faster response to delays; no savings estimate is established.',
      source: t2.source,
      target: t2.target,
      bridges: t2.bridges,
    },
    {
      id: 'gap-3',
      triangleId: t3.id,
      title: 'Explore a healthcare audit-trail offering',
      category: 'Operations',
      priority: 'medium',
      confidence: 73,
      summary:
        'Meridian operates in healthcare, where audit trails are needed. A related internal capability deserves a readiness review.',
      reasoning:
        'Healthcare links Meridian to compliance audit trails. The product inventory describes an internal capability, but explicitly does not confirm healthcare readiness. This is a validation opportunity, not a compliance claim.',
      evidence: [edges[12].evidence[0], edges[13].evidence[0]],
      nextSteps: [
        'Document Meridian’s specific audit and retention requirements.',
        'Review the internal audit capability with security and privacy stakeholders.',
        'Scope a limited proof of concept only after identifying the requirements gap.',
      ],
      validationQuestion:
        'Which healthcare requirements can the current audit capability actually satisfy?',
      impact:
        'Potential product fit in healthcare; feasibility and commercial value are unverified.',
      source: t3.source,
      target: t3.target,
      bridges: t3.bridges,
    },
  ],
};
