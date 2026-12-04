import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { compileAgent, resetContextBlockWarnings } from '../../src/recipe/compiler.js';
import type { AgentDefinition } from '../../src/recipe/types.js';

vi.mock('node:os', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:os')>();
  return { ...actual, homedir: vi.fn(actual.homedir) };
});

describe('compileAgent', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'contexgin-compiler-'));

    // Create a minimal workspace structure
    await fs.writeFile(
      path.join(tmpDir, 'CONSTITUTION.md'),
      '# Test Constitution\n\nThis is a test constitution.',
    );
    await fs.writeFile(path.join(tmpDir, 'CLAUDE.md'), '# Test CLAUDE.md\n\nInstructions here.');
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  const createMinimalAgent = (): AgentDefinition => ({
    kind: 'AgentDefinition',
    version: '0.1',
    identity: {
      name: 'test-agent',
      description: 'A test agent',
      mode: 'narrow',
    },
    provider: {
      provider: 'anthropic',
      model: 'claude-opus-4',
    },
    context: {},
    governance: {},
  });

  it('compiles agent with no context configuration', async () => {
    const def = createMinimalAgent();
    const result = await compileAgent(def, tmpDir);

    expect(result.identity).toEqual(def.identity);
    expect(result.bootContext.content).toBe('');
    expect(result.bootContext.tokens).toBe(0);
    expect(result.bootContext.tokenBudget).toBe(0);
    expect(result.contextBlocks.size).toBe(0);
    expect(result.operational).toBeUndefined();
    expect(result.memory).toBeUndefined();
  });

  it('retains root rhythms while excluding actual spokes', async () => {
    await fs.mkdir(path.join(tmpDir, 'context'));
    await fs.writeFile(path.join(tmpDir, 'context/rhythms.yaml'), 'daily:\n  - standup: team sync');
    await fs.mkdir(path.join(tmpDir, 'private-spoke'));
    await fs.writeFile(
      path.join(tmpDir, 'private-spoke/CONSTITUTION.md'),
      '# Private\n\n## Purpose\nPrivate spoke material',
    );
    const def = createMinimalAgent();
    def.context.boot = { spokes: false, tokenBudget: 8000 };
    const result = await compileAgent(def, tmpDir);
    expect(result.bootContext.content).toContain('team sync');
    expect(result.bootContext.sources).toContain(path.join('context', 'rhythms.yaml'));
    expect(result.bootContext.sources).not.toContain(path.join('private-spoke', 'CONSTITUTION.md'));
  });

  it('compiles boot context with default sources', async () => {
    const def = createMinimalAgent();
    def.context.boot = { tokenBudget: 8000 };

    const result = await compileAgent(def, tmpDir);

    // Boot context should be compiled even if empty
    expect(result.bootContext.content).toBeDefined();
    expect(result.bootContext.tokens).toBeGreaterThanOrEqual(0);
    expect(result.bootContext.tokens).toBeLessThan(8000);
    expect(result.bootContext.tokenBudget).toBe(8000);
    expect(result.bootContext.sources).toBeDefined();
  });

  it('threads custom tokenBudget through to bootContext', async () => {
    const def = createMinimalAgent();
    def.context.boot = { tokenBudget: 12000 };

    const result = await compileAgent(def, tmpDir);

    expect(result.bootContext.tokenBudget).toBe(12000);
  });

  it('excludes CONSTITUTION.md when disabled', async () => {
    const def = createMinimalAgent();
    def.context.boot = {
      tokenBudget: 8000,
      constitution: false,
    };

    const result = await compileAgent(def, tmpDir);

    expect(result.bootContext.sources).not.toContain('CONSTITUTION.md');
  });

  it('excludes CLAUDE.md when disabled', async () => {
    const def = createMinimalAgent();
    def.context.boot = {
      tokenBudget: 8000,
      claudeMd: false,
    };

    const result = await compileAgent(def, tmpDir);

    expect(result.bootContext.sources).not.toContain('CLAUDE.md');
  });

  it('keeps claudeMd false compatible after migration to AGENTS.md', async () => {
    await fs.rm(path.join(tmpDir, 'CLAUDE.md'));
    await fs.writeFile(path.join(tmpDir, 'AGENTS.md'), 'MIGRATED_INSTRUCTIONS');
    const def = createMinimalAgent();
    def.context.boot = { tokenBudget: 8000, claudeMd: false };

    const result = await compileAgent(def, tmpDir);

    expect(result.bootContext.sources).not.toContain('AGENTS.md');
    expect(result.bootContext.content).not.toContain('MIGRATED_INSTRUCTIONS');
  });

  it('can configure canonical instructions independently of legacy CLAUDE.md', async () => {
    await fs.rm(path.join(tmpDir, 'CLAUDE.md'));
    await fs.writeFile(path.join(tmpDir, 'AGENTS.md'), 'CANONICAL_INSTRUCTIONS');
    const def = createMinimalAgent();
    def.context.boot = { tokenBudget: 8000, agentInstructions: false };

    const result = await compileAgent(def, tmpDir);

    expect(result.bootContext.sources).not.toContain('AGENTS.md');
    expect(result.bootContext.content).not.toContain('CANONICAL_INSTRUCTIONS');
  });

  it('compiles context blocks from files', async () => {
    const blockFile = path.join(tmpDir, 'block.md');
    await fs.writeFile(blockFile, '# Context Block\n\nSome context here.');

    const def = createMinimalAgent();
    def.context.blocks = [
      {
        id: 'test-block',
        source: 'block.md',
      },
    ];

    const result = await compileAgent(def, tmpDir);

    expect(result.contextBlocks.has('test-block')).toBe(true);
    const block = result.contextBlocks.get('test-block');
    expect(block?.content).toContain('Context Block');
    expect(block?.tokens).toBeGreaterThan(0);
    expect(block?.source).toBe('block.md');
  });

  it('handles missing context block files gracefully', async () => {
    const def = createMinimalAgent();
    def.context.blocks = [
      {
        id: 'missing',
        source: 'nonexistent.md',
      },
    ];

    const result = await compileAgent(def, tmpDir);

    expect(result.contextBlocks.has('missing')).toBe(false);
  });

  it('reports a missing context block once per process, not per compile', async () => {
    // 2026-12-01: a deleted mgmt journal file produced 375 identical warnings.
    resetContextBlockWarnings();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const def = createMinimalAgent();
      def.context.blocks = [{ id: 'gone', source: 'memory/deleted.md' }];
      for (let i = 0; i < 3; i++) await compileAgent(def, tmpDir);
      const blockWarnings = warn.mock.calls.filter((call) =>
        String(call[0]).includes('Failed to load context block gone'),
      );
      expect(blockWarnings).toHaveLength(1);
      expect(String(blockWarnings[0][0])).toContain('memory/deleted.md');

      // A different missing block is still reported.
      def.context.blocks = [{ id: 'other', source: 'memory/other.md' }];
      await compileAgent(def, tmpDir);
      expect(
        warn.mock.calls.filter((call) => String(call[0]).includes('context block other')),
      ).toHaveLength(1);
    } finally {
      warn.mockRestore();
      resetContextBlockWarnings();
    }
  });

  it('warns again when a block fails after it had recovered', async () => {
    resetContextBlockWarnings();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const count = () =>
      warn.mock.calls.filter((call) => String(call[0]).includes('context block flaky')).length;
    try {
      const def = createMinimalAgent();
      def.context.blocks = [{ id: 'flaky', source: 'flaky.md' }];
      await compileAgent(def, tmpDir);
      expect(count()).toBe(1);

      await fs.writeFile(path.join(tmpDir, 'flaky.md'), '# Back\n');
      const recovered = await compileAgent(def, tmpDir);
      expect(recovered.contextBlocks.has('flaky')).toBe(true);

      await fs.rm(path.join(tmpDir, 'flaky.md'));
      await compileAgent(def, tmpDir);
      await compileAgent(def, tmpDir);
      expect(count()).toBe(2);
    } finally {
      warn.mockRestore();
      resetContextBlockWarnings();
    }
  });

  it('expands tilde in context block paths', async () => {
    const originalHome = os.homedir();
    vi.mocked(os.homedir).mockReturnValue(tmpDir);
    const homeFile = path.join(tmpDir, 'test-contexgin-block.md');
    await fs.writeFile(homeFile, '# Home Block\n\nFrom home directory.');

    try {
      const def = createMinimalAgent();
      def.context.blocks = [
        {
          id: 'home-block',
          source: '~/test-contexgin-block.md',
        },
      ];

      const result = await compileAgent(def, tmpDir);

      expect(result.contextBlocks.has('home-block')).toBe(true);
      const block = result.contextBlocks.get('home-block');
      expect(block?.content).toContain('Home Block');
    } finally {
      vi.mocked(os.homedir).mockReturnValue(originalHome);
      await fs.unlink(homeFile);
    }
  });

  it('compiles operational context from file list', async () => {
    const opFile = path.join(tmpDir, 'operational.md');
    await fs.writeFile(opFile, '# Operational\n\nAlways-on context.');

    const def = createMinimalAgent();
    def.context.operational = {
      files: ['operational.md'],
      delivery: 'additionalContext',
    };

    const result = await compileAgent(def, tmpDir);

    expect(result.operational).toBeDefined();
    expect(result.operational?.files).toHaveLength(1);
    expect(result.operational?.files[0].path).toBe('operational.md');
    expect(result.operational?.files[0].content).toContain('Operational');
    expect(result.operational?.delivery).toBe('additionalContext');
  });

  it('compiles memory context from directory', async () => {
    const memoryDir = path.join(tmpDir, 'memory');
    await fs.mkdir(path.join(memoryDir, 'Feedback'), { recursive: true });
    await fs.mkdir(path.join(memoryDir, 'User'), { recursive: true });

    await fs.writeFile(
      path.join(memoryDir, 'Feedback', 'feedback_example.md'),
      '# Feedback\n\nUser likes X.',
    );
    await fs.writeFile(path.join(memoryDir, 'User', 'user_pref.md'), '# User Pref\n\nPrefers Y.');

    const def = createMinimalAgent();
    def.context.memory = {
      enabled: true,
      path: path.join(tmpDir, 'memory'),
      types: ['feedback', 'user'],
    };

    const result = await compileAgent(def, tmpDir);

    expect(result.memory).toBeDefined();
    expect(result.memory?.feedback.length).toBe(1);
    expect(result.memory?.feedback[0]).toContain('User likes X');
    expect(result.memory?.user.length).toBe(1);
    expect(result.memory?.user[0]).toContain('Prefers Y');
    expect(result.memory?.project.length).toBe(0);
    expect(result.memory?.reference.length).toBe(0);
  });

  it('skips memory compilation when disabled', async () => {
    const def = createMinimalAgent();
    def.context.memory = {
      enabled: false,
      path: '/nonexistent',
    };

    const result = await compileAgent(def, tmpDir);

    expect(result.memory).toBeUndefined();
  });

  it('skips memory compilation when path is missing', async () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const def = createMinimalAgent();
    def.context.memory = {
      enabled: true,
      // path is missing
    };

    const result = await compileAgent(def, tmpDir);

    expect(result.memory).toBeUndefined();
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('Memory enabled but no path specified'),
    );

    consoleSpy.mockRestore();
  });

  it('loads memory files from flat prefix layout', async () => {
    const memoryDir = path.join(tmpDir, 'memory');
    await fs.mkdir(memoryDir, { recursive: true });
    await fs.writeFile(path.join(memoryDir, 'feedback_testing.md'), '# Testing feedback');
    await fs.writeFile(path.join(memoryDir, 'project_alpha.md'), '# Project Alpha');
    await fs.writeFile(path.join(memoryDir, 'MEMORY.md'), '# Index'); // should be ignored

    const def = createMinimalAgent();
    def.context.memory = {
      enabled: true,
      path: path.join(tmpDir, 'memory'),
    };

    const result = await compileAgent(def, tmpDir);

    expect(result.memory!.feedback).toHaveLength(1);
    expect(result.memory!.feedback[0]).toContain('# Testing feedback');
    expect(result.memory!.project).toHaveLength(1);
    expect(result.memory!.project[0]).toContain('# Project Alpha');
    expect(result.memory!.user).toEqual([]);
  });

  it('excludes spoke files when spokes is false', async () => {
    // Create a spoke-level constitution
    const spokeDir = path.join(tmpDir, 'career');
    await fs.mkdir(spokeDir, { recursive: true });
    await fs.writeFile(
      path.join(spokeDir, 'CONSTITUTION.md'),
      '# Career Constitution\n\n## Purpose\n\nCareer tracking spoke.',
    );

    const def = createMinimalAgent();
    def.context.boot = {
      tokenBudget: 8000,
      spokes: false,
    };

    const result = await compileAgent(def, tmpDir);

    // Spoke constitution should be excluded
    expect(result.bootContext.sources.some((s) => s.includes('career'))).toBe(false);
    // Boot content should not mention career spoke
    expect(result.bootContext.content).not.toContain('Career tracking spoke');
  });

  it('includes spoke files by default', async () => {
    const spokeDir = path.join(tmpDir, 'career');
    await fs.mkdir(spokeDir, { recursive: true });
    await fs.writeFile(
      path.join(spokeDir, 'CONSTITUTION.md'),
      '# Career Constitution\n\n## Purpose\n\nCareer tracking spoke.',
    );

    const def = createMinimalAgent();
    def.context.boot = { tokenBudget: 8000 };

    const result = await compileAgent(def, tmpDir);

    expect(result.bootContext.sources.some((s) => s.includes('career'))).toBe(true);
  });

  it('combines subdirectory and flat prefix memory', async () => {
    const memoryDir = path.join(tmpDir, 'memory');
    await fs.mkdir(path.join(memoryDir, 'Feedback'), { recursive: true });
    await fs.writeFile(path.join(memoryDir, 'Feedback', 'sub.md'), '# Sub feedback');
    await fs.writeFile(path.join(memoryDir, 'feedback_flat.md'), '# Flat feedback');

    const def = createMinimalAgent();
    def.context.memory = {
      enabled: true,
      path: path.join(tmpDir, 'memory'),
    };

    const result = await compileAgent(def, tmpDir);

    expect(result.memory!.feedback).toHaveLength(2);
    expect(result.memory!.feedback).toEqual(
      expect.arrayContaining([
        expect.stringContaining('# Sub feedback'),
        expect.stringContaining('# Flat feedback'),
      ]),
    );
  });
});
