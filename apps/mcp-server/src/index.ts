#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { canonicalizeWorkspaceRoot } from './pathGuard.js';
import {
  AddComponentInputSchema,
  ConnectPinsInputSchema,
  CreateProjectInputSchema,
  createStudioMcpHandlers,
  GenerateCodeInputSchema,
  ListBoardsInputSchema,
  SearchComponentsInputSchema,
  ValidateCircuitInputSchema,
  type StudioMcpOptions,
} from './tools.js';

export interface ParsedCliArgs {
  workspaceRoot: string;
  allowWrite: boolean;
}

export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  let workspaceRoot: string | undefined;
  let allowWrite = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--workspace') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('Missing directory value for --workspace.');
      }
      workspaceRoot = next;
      i++;
    } else if (arg.startsWith('--workspace=')) {
      const value = arg.slice('--workspace='.length);
      if (!value) {
        throw new Error('Missing directory value for --workspace=');
      }
      workspaceRoot = value;
    } else if (arg === '--allow-write') {
      allowWrite = true;
    } else {
      throw new Error(`Unknown CLI argument: "${arg}". Supported flags: --workspace <dir> [--allow-write]`);
    }
  }

  if (!workspaceRoot) {
    throw new Error(
      'Missing required --workspace <dir> argument. Usage: nextgen-mcp-server --workspace <projects-dir> [--allow-write]'
    );
  }

  return {
    workspaceRoot: canonicalizeWorkspaceRoot(workspaceRoot),
    allowWrite,
  };
}

function formatToolSuccess(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function formatToolError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: message }, null, 2),
      },
    ],
  };
}

/**
 * Constructs a configured `McpServer` registering all 7 Phase 7A Studio tools.
 * Strictly read-only unless `allowWrite: true` AND caller sets `dryRun: false` / `apply: true`.
 * Never exposes shell execution tools.
 */
export function createStudioMcpServer(options: StudioMcpOptions): McpServer {
  const handlers = createStudioMcpHandlers(options);

  const server = new McpServer({
    name: 'nextgen-electronics-studio-mcp',
    version: '0.1.0',
  });

  server.registerTool(
    'list_boards',
    {
      title: 'List Supported Boards',
      description:
        'Read-only. Lists microcontroller board presets with FQBN, MCU, clock, logic voltage, pins, and simulation capability status.',
      inputSchema: ListBoardsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return formatToolSuccess(handlers.list_boards(args));
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    'search_components',
    {
      title: 'Search Component Catalog',
      description:
        'Read-only. Searches canonical NEXTGEN Electronics Studio components by text query, category, and/or simulation capability status.',
      inputSchema: SearchComponentsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return formatToolSuccess(handlers.search_components(args));
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    'validate_circuit',
    {
      title: 'Validate Circuit',
      description:
        'Read-only. Loads <projectPath>/circuit.json within --workspace and runs the canonical electrical & structural circuit validator.',
      inputSchema: ValidateCircuitInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return formatToolSuccess(handlers.validate_circuit(args));
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    'create_project',
    {
      title: 'Create Electronics Project',
      description:
        'Mutating (defaults to dryRun: true preview). Creates a portable NEXTGEN Electronics Studio project directory (project.json, circuit.json, firmware/src/main.cpp, simulation/configuration.json). Requires --allow-write and dryRun: false to write.',
      inputSchema: CreateProjectInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return formatToolSuccess(handlers.create_project(args));
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    'add_component',
    {
      title: 'Add Circuit Component',
      description:
        'Mutating (defaults to dryRun: true preview). Adds a canonical component instance to <projectPath>/circuit.json and returns updated circuit validation.',
      inputSchema: AddComponentInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return formatToolSuccess(handlers.add_component(args));
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    'connect_pins',
    {
      title: 'Connect Component Pins',
      description:
        'Mutating (defaults to dryRun: true preview). Wires two component pins in <projectPath>/circuit.json and immediately runs canonical electrical validation.',
      inputSchema: ConnectPinsInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return formatToolSuccess(handlers.connect_pins(args));
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    'generate_code',
    {
      title: 'Generate Board-Aware Firmware Proposal',
      description:
        'Proposal-only by default (apply: false). Reads project.json and circuit.json to generate board-aware Arduino C++ firmware + unified diff preview. Never overwrites disk unless --allow-write and apply: true.',
      inputSchema: GenerateCodeInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return formatToolSuccess(handlers.generate_code(args));
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  return server;
}

async function runCli(argv: readonly string[]): Promise<void> {
  const parsed = parseCliArgs(argv);
  const server = createStudioMcpServer({
    workspaceRoot: parsed.workspaceRoot,
    allowWrite: parsed.allowWrite,
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error(
    `[nextgen-mcp-server] Started over stdio (workspace="${parsed.workspaceRoot}", allowWrite=${parsed.allowWrite})`
  );
}

function isDirectCliInvocation(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const selfPath = fileURLToPath(import.meta.url);
  const resolvedEntry = path.resolve(entry);
  if (process.platform === 'win32') {
    return resolvedEntry.toLowerCase() === selfPath.toLowerCase();
  }
  return resolvedEntry === selfPath;
}

if (isDirectCliInvocation()) {
  runCli(process.argv.slice(2)).catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[nextgen-mcp-server] Fatal startup error: ${message}`);
    process.exit(1);
  });
}
