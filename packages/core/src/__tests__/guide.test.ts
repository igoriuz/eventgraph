import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { agentGuide, agentInstructionsBlock, AGENT_BLOCK_END, AGENT_BLOCK_START, pinnedInvocations } from '../guide.js';
import { loadPreset } from '../validate.js';

const preset = loadPreset('event-modeling', join(import.meta.dirname, '..', '..', '..', '..', 'presets'));

describe('agent guide', () => {
  it('pins the invocations to the minor version, so a patch reaches agents without an edit', () => {
    expect(pinnedInvocations('0.14.2')).toEqual({
      cli: 'npx -y eventgraph-cli@0.14',
      mcp: 'npx -y eventgraph-mcp@0.14',
    });
  });

  it('names every node and edge type the preset accepts', () => {
    const guide = agentGuide(pinnedInvocations('1.2.3'), preset);
    for (const type of [...preset.nodeTypes, ...preset.edgeTypes]) expect(guide).toContain(`\`${type}\``);
    expect(guide).toContain('npx -y eventgraph-cli@1.2');
  });

  it('wraps the project section in markers agent-setup can find again', () => {
    const block = agentInstructionsBlock(pinnedInvocations('0.14.0'));
    expect(block.startsWith(AGENT_BLOCK_START)).toBe(true);
    expect(block.endsWith(AGENT_BLOCK_END)).toBe(true);
    expect(block).toContain('npx -y eventgraph-cli@0.14 guide');
  });
});
