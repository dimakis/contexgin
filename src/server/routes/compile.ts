import type { FastifyInstance } from 'fastify';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { discoverAndAdapt } from '../../adapter/index.js';
import { compile, RequiredContextBudgetError } from '../../compiler/index.js';
import { findSpoke, isAccessible } from '../../graph/query.js';
import { DEFAULT_COMPILE_BUDGET } from '../types.js';
import type { ServerConfig, ServerState, CompileRequest, CompileResponse } from '../types.js';

async function isDirectory(directory: string): Promise<boolean> {
  try {
    return (await fs.stat(directory)).isDirectory();
  } catch {
    return false;
  }
}

async function resolveWorkspace(
  state: ServerState,
  config: ServerConfig,
  query: string,
): Promise<{
  id: string;
  path: string;
  rootOnly?: boolean;
  includeProfiles?: boolean;
  includeCursorRules?: boolean;
} | null> {
  if (!state.graph) return null;

  const expanded = query.replace(/^~(?=$|\/)/, process.env.HOME || '');
  const resolvedQuery = path.resolve(expanded);

  const exactHub = state.graph.hubs.find(
    (candidate) => candidate.id === query || path.resolve(candidate.path) === resolvedQuery,
  );
  const namedHubs = state.graph.hubs.filter((candidate) => candidate.name === query);
  if (!exactHub && namedHubs.length > 1) return null;
  const hub = exactHub ?? (namedHubs.length === 1 ? namedHubs[0] : undefined);
  if (hub) {
    // The graph is a snapshot. A workspace can be removed or unmounted after
    // rebuild, so never turn stale graph metadata into a successful empty
    // compilation.
    if (!(await isDirectory(hub.path))) return null;

    const containingSpoke = (targetPath: string) =>
      hub.spokes
        .filter(
          (spoke) =>
            targetPath === path.resolve(spoke.path) ||
            targetPath.startsWith(path.resolve(spoke.path) + path.sep),
        )
        .sort((left, right) => right.path.length - left.path.length)[0];
    const profilePath = path.join(hub.path, 'memory', 'Profile');
    const profileSpoke = containingSpoke(profilePath);
    const cursorPath = path.join(hub.path, '.cursor');
    const cursorSpoke = containingSpoke(path.join(cursorPath, 'rules'));
    let includeCursorRules = false;
    if (cursorSpoke) {
      includeCursorRules = Boolean(
        cursorSpoke.constitution && isAccessible(state.graph, hub.id, cursorSpoke.id),
      );
    } else {
      try {
        // A constitution whose directory is absent from the hub declaration is
        // still a confidentiality boundary. Fail closed instead of treating
        // its rules as unowned hub content.
        await fs.stat(path.join(cursorPath, 'CONSTITUTION.md'));
      } catch (error) {
        includeCursorRules = error instanceof Error && 'code' in error && error.code === 'ENOENT';
      }
    }
    return {
      id: hub.id,
      path: hub.path,
      rootOnly: true,
      includeProfiles: Boolean(
        profileSpoke?.constitution && isAccessible(state.graph, hub.id, profileSpoke.id),
      ),
      includeCursorRules,
    };
  }

  // A configured root can be valid compiler input even when it has no
  // CONSTITUTION.md and therefore is intentionally absent from the graph.
  // Exact-path matching keeps /compile constrained to operator-approved roots.
  const configuredRoot = config.roots.find((root) => {
    const expandedRoot = root.replace(/^~(?=$|\/)/, process.env.HOME || '');
    return path.resolve(expandedRoot) === resolvedQuery;
  });
  if (configuredRoot) {
    const expandedRoot = configuredRoot.replace(/^~(?=$|\/)/, process.env.HOME || '');
    const rootPath = path.resolve(expandedRoot);
    if (!(await isDirectory(rootPath))) return null;
    // Without a hub constitution there is no graph boundary model. Compile
    // only root-owned sources and suppress nested profiles rather than
    // treating one-level children as implicitly shareable.
    return {
      id: rootPath,
      path: rootPath,
      rootOnly: true,
      includeProfiles: false,
      includeCursorRules: false,
    };
  }

  const spoke = findSpoke(state.graph, query);
  if (spoke) return (await isDirectory(spoke.path)) ? spoke : null;

  return null;
}

export function compileRoute(app: FastifyInstance, state: ServerState, config: ServerConfig): void {
  app.post<{ Body: CompileRequest }>('/compile', async (request, reply) => {
    if (!state.graph) {
      return reply.status(503).send({ error: 'Graph not built yet' });
    }

    const { spoke: spokeQuery, task, budget = DEFAULT_COMPILE_BUDGET } = request.body;
    if (!spokeQuery) {
      return reply.status(400).send({ error: 'Missing required field: spoke' });
    }

    const workspace = await resolveWorkspace(state, config, spokeQuery);
    if (!workspace) {
      return reply.status(404).send({ error: `Workspace not found: ${spokeQuery}` });
    }

    try {
      const nodes = workspace.rootOnly
        ? await discoverAndAdapt(workspace.path, undefined, {
            includeSpokes: false,
            includeProfiles: workspace.includeProfiles,
            includeCursorRules: workspace.includeCursorRules,
          })
        : undefined;
      const compiled = await compile({
        workspaceRoot: workspace.path,
        nodes,
        tokenBudget: budget,
        taskHint: task,
      });
      const response: CompileResponse = {
        context: compiled.bootPayload,
        tokens: compiled.bootTokens,
        sources: compiled.sources.length,
        spoke: workspace.id,
        nodes: compiled.nodes,
      };
      return response;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // The server runs with Fastify's logger disabled, so request.log is a
      // no-op: report failures on stderr with a stable code instead.
      if (err instanceof RequiredContextBudgetError) {
        console.error(
          `[compile] code=${err.code} workspace=${workspace.id} budget=${err.budget} minimum=${err.minimumTokens} sources=${err.sources.join(',')}`,
        );
        return reply.status(422).send({
          error: `Compilation failed: ${message}`,
          code: err.code,
          budget: err.budget,
          minimumTokens: err.minimumTokens,
          sources: err.sources,
        });
      }
      console.error(
        `[compile] code=COMPILE_FAILED workspace=${workspace.id} error=${err instanceof Error ? err.name : 'unknown'}: ${message}`,
      );
      return reply
        .status(500)
        .send({ error: `Compilation failed: ${message}`, code: 'COMPILE_FAILED' });
    }
  });
}
