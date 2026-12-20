#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { findProjectDir, loadProject, mcpInstructions } from 'eventgraph-core';
import { createReadTools } from './tools/read.js';
import { createWriteTools } from './tools/write.js';
import { createMetaTools } from './tools/meta.js';
import type { Tool } from './tools/define.js';

const projectDir = findProjectDir();
if (!projectDir) {
  console.error('Error: No eventgraph project found.');
  process.exit(1);
}

// Loaded once here only to fail fast on a broken model; the tools read the
// project themselves on every call so none of them can answer from a stale copy.
loadProject(projectDir);

const server = new McpServer(
  {
    name: 'eventgraph',
    version: JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version,
  },
  // Clients put this in the agent's context before the first call.
  { instructions: mcpInstructions() },
);

// Each tool carries its own description and input schema, so registering is
// the same three lines for all of them and there is no second list to keep.
const tools: Record<string, Tool> = {
  ...createReadTools(projectDir),
  ...createWriteTools(projectDir),
  ...createMetaTools(projectDir),
} as unknown as Record<string, Tool>;

// Compact JSON: indentation costs an agent a fifth to two fifths of every answer.
for (const [name, definition] of Object.entries(tools)) {
  server.registerTool(
    name,
    { description: definition.description, inputSchema: definition.input, annotations: definition.annotations },
    async (input: Record<string, unknown>) => ({
      content: [{ type: 'text' as const, text: JSON.stringify(await definition.run(input as never)) }],
    }),
  );
}

const transport = new StdioServerTransport();
await server.connect(transport);
