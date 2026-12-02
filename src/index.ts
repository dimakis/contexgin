// Compiler
export {
  compile,
  discoverSources,
  rankNodes,
  RequiredContextBudgetError,
  trimNodesToBudget,
} from './compiler/index.js';
export { parseMarkdown, stripFrontmatter } from './compiler/parser.js';
export type { HeadingNode } from './compiler/parser.js';
export { extractSection, extractAllLevel2, cleanContent } from './compiler/extractor.js';
export { rankSections } from './compiler/ranker.js';
export { estimateTokens, trimToBudget } from './compiler/trimmer.js';
export type {
  ContextSource,
  ExtractedSection,
  RankedSection,
  CompiledContext,
  CompileOptions,
} from './compiler/types.js';

// Integrity
export { extractClaims, extractTreeStructureClaim } from './integrity/claims.js';
export { validateClaim, validateAll } from './integrity/validator.js';
export { parseAsciiTree, buildDeclaredTree } from './integrity/tree-parser.js';
export type { DeclaredNode, ExternalRef } from './integrity/tree-parser.js';
export { walkFilesystem } from './integrity/tree-walker.js';
export type { ActualNode, WalkOptions } from './integrity/tree-walker.js';
export { diffTrees } from './integrity/tree-diff.js';
export type { TreeDiffResult } from './integrity/tree-diff.js';
export { validateFederated } from './integrity/federated.js';
export type { FederatedDriftReport, FederatedOptions } from './integrity/federated.js';
export type {
  Claim,
  ClaimResult,
  DriftReport,
  TreeStructureClaim,
  TreeClaimResult,
} from './integrity/types.js';

// Navigation
export {
  indexConstitutions,
  extractPurpose,
  extractEntryPoints,
  extractDirectorySemantics,
} from './navigation/constitution-index.js';
export { generateReadingList } from './navigation/reading-list.js';
export { isAccessAllowed, getAccessibleSpokes } from './navigation/boundaries.js';
export type { ConstitutionEntry, ReadingList, ReadingItem } from './navigation/types.js';

// Provider (types only)
export type { SessionOptions, AgentProvider, AgentSession } from './provider/interface.js';
export type {
  TokenUsage,
  SessionInfo,
  AgentInput,
  AgentEvent,
  AgentMessage,
} from './provider/types.js';

// Tools
export { ToolRegistry } from './tools/registry.js';
export type { ToolDefinition, ToolResult, McpServerConfig } from './tools/types.js';

// Graph
export {
  buildGraph,
  parseConstitution,
  parseConstitutionContent,
  resolveReference,
  traverseDependencies,
  isAccessible,
  findSpoke,
  getExternals,
  validateGraph,
  loadIgnorePatterns,
  shouldIgnore,
  VIOLATION_KINDS,
} from './graph/index.js';
export type {
  Hub,
  Spoke,
  Constitution,
  Dependency,
  DependencyKind,
  Boundary,
  EntryPoint as GraphEntryPoint,
  ExternalRef as GraphExternalRef,
  DeclaredNode as GraphDeclaredNode,
  SpokeDeclaration,
  ConfidentialityLevel,
  Violation,
  ViolationKind,
  ViolationSeverity,
  HubGraph,
  ResolvedPath,
  IgnorePatterns,
} from './graph/index.js';

// Server
export { createServer, type ContexGinServer } from './server/app.js';
export { startListeners, type ListenerInfo } from './server/listener.js';
export { startWatcher, type Watcher } from './server/watcher.js';
export { GraphStore, type GraphSnapshot } from './server/store.js';
export {
  DEFAULT_CONFIG,
  type ServerConfig,
  type ServerState,
  type HealthResponse,
  type CompileRequest,
  type CompileResponse,
  type ValidateRequest,
  type ValidateResponse,
  type GraphResponse,
} from './server/types.js';

// Registry
export type {
  Schema,
  Declaration,
  Validator,
  ValidationContext,
  ValidationResult,
  DriftReport as RegistryDriftReport,
  DriftSummary,
  DriftDelta,
  WatchConfig,
  NotifyConfig,
  CompatibilityMode,
  DeclarationSeverity,
  WatchMode,
  SchemaVersion,
  CompatibilityResult,
  BreakingChange,
  SchemaProvider,
  SchemaSource,
} from './registry/index.js';
export { WorkspaceProvider } from './registry/index.js';

// Permissions
export { evaluatePermission } from './permissions/policy.js';
export type {
  PermissionDecision,
  PermissionRule,
  PermissionPolicy,
  PermissionEvaluation,
} from './permissions/types.js';

// Agent recipes
export {
  loadAgentDefinition,
  loadAgentDefinitions,
  validateAgentDefinition,
} from './recipe/loader.js';
export { compileAgent } from './recipe/compiler.js';
export type {
  AgentDefinition,
  CompiledAgentContext,
  BootContextConfig as RecipeBootConfig,
  ContextBlockConfig,
  OperationalContextConfig,
  MemoryContextConfig,
  GovernanceConfig as RecipeGovernanceConfig,
  SkillConfig,
  ProviderConfig as RecipeProviderConfig,
} from './recipe/types.js';

// Origin resolution
export {
  resolveOrigin,
  findResolver,
  chatResolver,
  telosResolver,
  calendarResolver,
  fileResolver,
} from './resolve/index.js';
export type {
  OriginSource,
  SessionOrigin,
  ResolvedManifest,
  OriginResolver,
} from './resolve/index.js';

// Goals
export { GoalRegistry } from './goals/registry.js';
export { KnowledgePublisher } from './server/publication/publisher.js';
export type {
  KnowledgeSource,
  PublicationConfig,
  Publication,
} from './server/publication/publisher.js';
export { GoalStore } from './goals/store.js';
export { goalRoutes } from './goals/routes.js';
export type {
  Goal,
  GoalStatus,
  ContextCondition,
  GoalUsageTotals,
  UsageContribution,
  GoalArtifact,
  CreateGoalOpts,
  UpdateGoalFields,
  AddContributionInput,
  AddArtifactInput,
  ListGoalsOpts,
  UsageSummary,
} from './goals/types.js';
