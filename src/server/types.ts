import type { HubGraph, Violation } from '../graph/types.js';
import type { SerializedNode } from '../compiler/types.js';
import type { PublicationConfig, PublicationWebhookSummary } from './publication/publisher.js';

// ── Defaults ───────────────────────────────────────────────────

/** Default token budget for the /compile endpoint when none is specified. */
export const DEFAULT_COMPILE_BUDGET = 12_000;

// ── Server Configuration ────────────────────────────────────────

export interface ServerConfig {
  /** Opt-in publisher; secret comes from the named environment variable. */
  publication?: PublicationConfig & { webhookSecretEnv: string; readTokenEnv?: string };
  /** TCP port (0 = auto-assign) */
  port: number;
  /** TCP host to bind */
  host: string;
  /** Unix socket path (null = no socket) */
  socketPath: string | null;
  /** Workspace roots to watch */
  roots: string[];
  /** SQLite database path */
  dbPath: string;
  /** Goals SQLite database path */
  goalsDbPath: string;
  /** Directories containing agent definition YAML files */
  agentDefinitionPaths: string[];
  /** File watcher debounce interval in ms */
  debounceMs: number;
  /** Enable file watching */
  watch: boolean;
}

export const DEFAULT_CONFIG: ServerConfig = {
  port: 4195,
  host: '127.0.0.1',
  socketPath: null,
  roots: [],
  dbPath: ':memory:',
  goalsDbPath: ':memory:',
  agentDefinitionPaths: [],
  debounceMs: 500,
  watch: true,
};

// ── Server State ────────────────────────────────────────────────

export interface ServerState {
  /** Current structural graph */
  graph: HubGraph | null;
  /** When the graph was last built */
  lastBuild: Date | null;
  /** When the server started */
  startedAt: Date;
  /** Whether a rebuild is in progress */
  rebuilding: boolean;
  /** Violation counts from last validation */
  violations: { errors: number; warnings: number; info: number };
  /** Webhook observation of the enrolled knowledge publisher, when configured. */
  publication?: () => PublicationWebhookSummary;
}

// ── API Types ───────────────────────────────────────────────────

export interface HealthResponse {
  status: 'ok' | 'building';
  /** Immutable deployed revision, when supplied by the service manager. */
  deploymentCommit: string | null;
  uptime: number;
  hubs: number;
  spokes: number;
  lastBuild: string | null;
  violations: { errors: number; warnings: number; info: number };
  /** Present only when knowledge publication is enrolled. */
  publication?: PublicationWebhookSummary;
}

export interface CompileRequest {
  /** Configured workspace/hub/spoke path or id to compile context for */
  spoke: string;
  /** Optional task description for relevance ranking */
  task?: string;
  /** Token budget */
  budget?: number;
}

export interface CompileResponse {
  context: string;
  tokens: number;
  sources: number;
  spoke: string;
  /** Typed context nodes (adapter pipeline) */
  nodes?: SerializedNode[];
}

export interface ValidateRequest {
  /** Roots to validate (defaults to server roots) */
  roots?: string[];
}

export interface ValidateResponse {
  violations: Violation[];
  summary: {
    errors: number;
    warnings: number;
    info: number;
    hubs: number;
    spokes: number;
  };
}

export interface GraphResponse {
  hubs: Array<{
    id: string;
    name: string;
    path: string;
    purpose: string;
    spokes: Array<{
      id: string;
      name: string;
      path: string;
      confidentiality: string;
      hasConstitution: boolean;
    }>;
    externals: Array<{ path: string; description?: string }>;
  }>;
  edges: Array<{
    from: string;
    to: string;
    kind: string;
    description?: string;
  }>;
  violations: number;
}
