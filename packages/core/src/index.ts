export type {
  GraphNode,
  GraphEdge,
  ContextModel,
  ContextModelNode,
  ProjectConfig,
  PresetDefinition,
  EdgeRule,
} from './schema.js';

export {
  EVENT_MODELING_NODE_TYPES,
  EVENT_MODELING_EDGE_TYPES,
  GENERIC_NODE_TYPES,
  GENERIC_EDGE_TYPES,
  qualifiedId,
  parseQualifiedId,
  isPlainName,
} from './schema.js';

export { EventGraph } from './graph.js';
export {
  loadProject,
  loadContext,
  loadConfig,
  loadContextIntoGraph,
  readContextModel,
  findProjectDir,
  sourceRootOf,
} from './parser.js';
export {
  scaffold,
  collectSources,
  unreadLanguages,
  EXTRACTORS,
  type Extractor,
  type ScaffoldSource,
  type UnreadLanguage,
  type ScaffoldOptions,
  type ScaffoldReport,
} from './scaffold/index.js';
export {
  parseContextModel,
  stringifyContextModel,
  isCompactModel,
  nodeToCompact,
  editContextDocument,
  setNodeInDocument,
  addEdgeToDocument,
  removeNodeFromDocument,
  removeEdgesFromDocument,
  titleise,
} from './model-file.js';
export {
  applyModels,
  parseContextModels,
  type ApplyOptions,
  type ApplyOutcome,
  type ContextChange,
} from './apply.js';
export { QueryEngine } from './query.js';
export {
  slice,
  lifecycle,
  subgraph,
  sliceGraph,
  neighbourhood,
  resolveId,
  lookupId,
  requireId,
  type Slice,
} from './projections.js';
export { analyzeImpact, type ImpactResult, type ImpactOptions } from './impact.js';
export { validateGraph, loadPreset, type ValidationError } from './validate.js';
export {
  verifyImplementations,
  pointersOf,
  pointerPath,
  type VerifyIssue,
  type VerifyReport,
} from './verify.js';
export {
  verifyRejectionHandling,
  type ContractIssue,
  type ContractReport,
} from './contract.js';
export { verifyCliOffers, type CliOfferIssue, type CliOfferReport } from './cli-offers.js';
export {
  verifyReadModelReads,
  type ReadModelReadIssue,
  type ReadModelReadReport,
} from './read-model-reads.js';
export { verifyAll, type FullVerifyReport } from './verify-all.js';
export {
  checkGraph,
  resolveRules,
  unknownRuleIds,
  ruleCatalog,
  allRules,
  getRule,
  LANES,
  type CheckOptions,
  type Finding,
  type Lane,
  type Rule,
  type Severity,
} from './rules/index.js';
export { checkSemantics } from './semantics/check.js';
export type { SemanticsReport, SemanticsFinding } from './semantics/check.js';
export type { SemanticsSpec, Step } from './semantics/explore.js';
export { behaviourOf } from './semantics/from-graph.js';
export { replayTable, replayTableJson, behaviourSpecFor } from './semantics/traces.js';
export { renderQuint } from './semantics/quint.js';
export { contractModel, type ContractModel } from './codegen/contract-model.js';
export { renderTypeScript } from './codegen/typescript.js';
export { renderSwift, swiftCase } from './codegen/swift.js';
export { renderDart } from './codegen/dart.js';
export type { ReplayTable, ReplayTransition } from './semantics/traces.js';
export {
  agentGuide,
  agentInstructionsBlock,
  mcpInstructions,
  pinnedInvocations,
  AGENT_BLOCK_START,
  AGENT_BLOCK_END,
  GUIDE_EXAMPLE,
  type Invocations,
} from './guide.js';
export {
  addNodeToContext,
  addEdgeToContext,
  removeNodeFromContext,
  removeNode,
  contextsWithEdgesOf,
  rewriteContextCompact,
  generateYamlDiff,
  type DiffChanges,
} from './writer.js';
