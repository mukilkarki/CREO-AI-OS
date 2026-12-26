import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkTokenBudget,
  classifyActionRisk,
  classifyTaskComplexity,
  enforceAgentBound,
  enforceDepthBound,
  ORCHESTRATION_LIMITS,
  scoreMemoryRelevance,
} from '../src/server/orchestrator/guardrails.ts';
import { BUILT_IN_AGENTS } from '../src/shared/builtInAgents.ts';
import { estimateTokens } from '../src/server/providers/types.ts';

describe('CREO Core Orchestration Guardrails', () => {
  it('defines all built-in specialized agents with free-tier safe default models', () => {
    assert.ok(BUILT_IN_AGENTS.length >= 17);
    const slugs = new Set<string>(BUILT_IN_AGENTS.map((a) => a.slug));
    for (const expected of [
      'creo-core',
      'atlas-strategy',
      'nova-research',
      'kora-comms',
      'chrono-schedule',
      'forge-builder',
      'pulse-finance',
      'sage-scholar',
      'lex-knowledge',
      'hub-models',
      'skye-weather',
      'flow-architect',
      'vault-storage',
      'meet-scribe',
      'pixel-design',
      'echo-growth',
      'shield-security',
    ]) {
      assert.ok(slugs.has(expected), `Missing built-in agent ${expected}`);
    }
    for (const agent of BUILT_IN_AGENTS) {
      assert.equal(agent.modelId, 'gemini-helium');
      assert.ok(agent.maxSteps >= 1 && agent.maxSteps <= 6);
    }
  });

  it('bounds parallel/sequential agent lists to max 3 unique agents', () => {
    const result = enforceAgentBound([
      'atlas-strategy',
      'nova-research',
      'atlas-strategy',
      'kora-comms',
      'pulse-finance',
    ]);
    assert.deepEqual(result, ['atlas-strategy', 'nova-research', 'kora-comms']);
  });

  it('halts recursive agent execution exceeding max depth', () => {
    assert.doesNotThrow(() => enforceDepthBound(0));
    assert.doesNotThrow(() => enforceDepthBound(ORCHESTRATION_LIMITS.MAX_DEPTH));
    assert.throws(() => enforceDepthBound(ORCHESTRATION_LIMITS.MAX_DEPTH + 1));
  });

  it('enforces daily token budget limits accurately', () => {
    assert.deepEqual(checkTokenBudget(2500, 10000), { allowed: true, remaining: 7500 });
    assert.deepEqual(checkTokenBudget(10000, 10000), { allowed: false, remaining: 0 });
    assert.deepEqual(checkTokenBudget(12000, 10000), { allowed: false, remaining: 0 });
  });

  it('ranks pinned and workspace-matched memories higher for relevance', () => {
    const high = scoreMemoryRelevance(
      'pricing strategy roadmap',
      'Business pricing strategy for Q1 roadmap launch',
      true,
      'business',
      'business'
    );
    const low = scoreMemoryRelevance(
      'pricing strategy roadmap',
      'Favorite espresso roast beans',
      false,
      'personal',
      'business'
    );
    assert.ok(high > low);
  });

  it('classifies external action risk levels conservatively', () => {
    assert.equal(classifyActionRisk('send_email'), 'high');
    assert.equal(classifyActionRisk('delete_task'), 'high');
    assert.equal(classifyActionRisk('create_calendar_event'), 'medium');
    assert.equal(classifyActionRisk('update_calendar_event'), 'medium');
  });

  it('estimates token usage consistently', () => {
    assert.equal(estimateTokens(''), 0);
    assert.ok(estimateTokens('Hello CREO AI OS') >= 4);
  });

  it('routes simple talk to quick mode and real work to deep mode', () => {
    assert.equal(classifyTaskComplexity('hi'), 'quick');
    assert.equal(classifyTaskComplexity('thanks, sounds good!'), 'quick');
    assert.equal(classifyTaskComplexity('how are you today?'), 'quick');
    assert.equal(
      classifyTaskComplexity('Design a full database schema and security audit plan for our SaaS'),
      'deep'
    );
    assert.equal(classifyTaskComplexity('weather in Tokyo', { hasLiveContext: true }), 'deep');
    assert.equal(classifyTaskComplexity('quick idea', { isMultiAgent: true }), 'deep');
  });
});
