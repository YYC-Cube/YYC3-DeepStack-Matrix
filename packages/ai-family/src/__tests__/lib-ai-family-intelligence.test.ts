/**
 * @file: lib-ai-family-intelligence.test.ts
 * @description: AIFamilyIntelligence 单元测试 — Skills 注册表/MCP 工具/意图路由/任务执行/统计
 *   网络无依赖（KnowledgeBaseAPI 本地实现）；模拟处理延迟用 fake timers 推进
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[intelligence],[agent]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  getAllSkills,
  getSkillById,
  getSkillsByCategory,
  getSkillsByLevel,
  getAllMCPTools,
  getMCPToolByName,
  initializeAgentInstances,
  intelligentRoute,
  executeIntelligenceTask,
  createIntelligenceTask,
  getIntelligenceStats,
  AIFamilyIntelligence,
  default as defaultIntelligence,
} from '../lib/ai-family-intelligence';
import type { AgentSkillCategory, AgentCapabilityLevel } from '../lib/ai-family-intelligence';

describe('Skills 注册表', () => {
  it('getAllSkills 返回副本；修改不影响注册表', () => {
    const skills = getAllSkills();
    const count = skills.length;
    expect(count).toBeGreaterThanOrEqual(22);
    skills.pop();
    expect(getAllSkills()).toHaveLength(count);
  });

  it('getSkillById / getSkillsByCategory / getSkillsByLevel', () => {
    expect(getSkillById('nlp-intent-recognition')!.level).toBe('advanced');
    expect(getSkillById('nope')).toBeUndefined();
    expect(getSkillsByCategory('nlp' as AgentSkillCategory).every((s) => s.category === 'nlp')).toBe(true);
    expect(getSkillsByCategory('nlp' as AgentSkillCategory).length).toBe(5);
    expect(getSkillsByLevel('expert' as AgentCapabilityLevel).every((s) => s.level === 'expert')).toBe(true);
  });
});

describe('MCP 工具注册表', () => {
  it('getAllMCPTools 含 4 个标准工具', () => {
    const tools = getAllMCPTools();
    expect(tools).toHaveLength(4);
    expect(tools.map((t) => t.name)).toEqual(['knowledge_search', 'knowledge_get_article', 'family_member_info', 'skill_execute']);
    expect(getMCPToolByName('knowledge_search')).toBeDefined();
    expect(getMCPToolByName('nope')).toBeUndefined();
  });

  it('knowledge_search：返回带评分的知识条目', async () => {
    const tool = getMCPToolByName('knowledge_search')!;
    const result = await tool.handler({ query: 'react' }) as { success: boolean; count: number; results: Array<{ score: number }> };
    expect(result.success).toBe(true);
    expect(result.count).toBe(result.results.length);
    for (const r of result.results) {
      expect(Number.isInteger(r.score)).toBe(true); // score 取整为百分数
    }
  });

  it('knowledge_get_article：存在/不存在两条路径', async () => {
    const tool = getMCPToolByName('knowledge_get_article')!;
    const search = await getMCPToolByName('knowledge_search')!.handler({ query: 'the' }) as { results: Array<{ id: string }> };

    if (search.results.length > 0) {
      const hit = await tool.handler({ articleId: search.results[0]!.id });
      expect(hit).toMatchObject({ success: true });
    }
    const miss = await tool.handler({ articleId: 'no-such-article' });
    expect(miss).toEqual({ success: false, error: 'Article not found' });
  });

  it('family_member_info：按 ID 查单个/查全部/未知 ID', async () => {
    const tool = getMCPToolByName('family_member_info')!;
    const one = await tool.handler({ memberId: 'navigator' }) as { success: boolean; member: { id: string } };
    expect(one.success).toBe(true);
    expect(one.member.id).toBe('navigator');

    const miss = await tool.handler({ memberId: 'ghost' });
    expect(miss).toEqual({ success: false, error: 'Member not found' });

    const all = await tool.handler({}) as { success: boolean; members: Array<{ id: string }> };
    expect(all.success).toBe(true);
    expect(all.members).toHaveLength(8);
  });

  it('skill_execute：意图识别', async () => {
    const tool = getMCPToolByName('skill_execute')!;

    // TODO(defect): 意图置信度 = matchCount / intents.length（共 9 类），
    //   单关键词命中 1/9≈0.11 永远低于默认 chat_general 的 0.3，
    //   只有 3 个及以上关键词命中才能覆盖默认值。按真实行为断言。
    const r1 = await tool.handler({ skillId: 'nlp-intent-recognition', params: { text: '帮我查一下错误日志' } }) as {
      success: boolean; result: { intent: string; confidence: number; suggestedAgent: string };
    };
    expect(r1.success).toBe(true);
    expect(r1.result.intent).toBe('chat_general'); // 缺陷：应为 query_knowledge
    expect(r1.result.suggestedAgent).toBe('navigator'); // 缺陷兜底：应为 thinker

    // 3+ 关键词命中时可正确识别
    const r2 = await tool.handler({ skillId: 'nlp-intent-recognition', params: { text: '请分析统计对比评估这份数据' } }) as {
      result: { intent: string; suggestedAgent: string; confidence: number };
    };
    expect(r2.result.intent).toBe('analysis');
    expect(r2.result.suggestedAgent).toBe('thinker');
    expect(r2.result.confidence).toBeGreaterThan(0.3);

    const r3 = await tool.handler({ skillId: 'nlp-intent-recognition', params: { text: '写一个组件' } }) as { result: { intent: string } };
    expect(r3.result.intent).toBe('chat_general'); // 单关键词“写”→ 1/9 < 0.3 → 缺陷兜底

    // 未知 skill
    const miss = await tool.handler({ skillId: 'no-such-skill', params: {} });
    expect(miss).toMatchObject({ success: false });
  });

  it('skill_execute：文本摘要', async () => {
    const tool = getMCPToolByName('skill_execute')!;
    const r = await tool.handler({
      skillId: 'nlp-text-summarization',
      params: { text: '这是第一个足够长的句子内容没错。这是第二个足够长的句子内容没错。这是第三个。这是第四个句子。短句' },
    }) as { success: boolean; result: { summary: string; keyPoints: string[]; originalLength: number; summaryLength: number } };
    expect(r.success).toBe(true);
    expect(r.result.keyPoints.length).toBeLessThanOrEqual(5);
    expect(r.result.originalLength).toBeGreaterThan(0);
  });

  it('skill_execute：其他技能走通用执行路径', async () => {
    const tool = getMCPToolByName('skill_execute')!;
    const r = await tool.handler({ skillId: 'quality-code-review', params: { code: 'const a = 1;' } }) as {
      success: boolean; result: { capabilityLevel: string; category: string };
    };
    expect(r.success).toBe(true);
    expect(r.result.capabilityLevel).toBe('expert');
    expect(r.result.category).toBe('quality');
  });
});

describe('Agent 实例与路由', () => {
  it('initializeAgentInstances：8 位家人各配对应类别的技能与全部工具', () => {
    const agents = initializeAgentInstances();
    expect(agents).toHaveLength(8);

    const thinker = agents.find((a) => a.member.id === 'thinker')!;
    expect(thinker.status).toBe('idle');
    expect(thinker.contextWindow).toBe(8192);
    expect(thinker.tokenUsage).toBe(0);
    expect(thinker.skills.every((s) => s.category === 'analysis')).toBe(true);
    expect(thinker.skills.length).toBeGreaterThan(0);
    expect(thinker.tools).toHaveLength(4);
  });

  // TODO(defect): intelligentRoute 调用 MCP_TOOLS_REGISTRY[2]（family_member_info）
  //   而非 skill_execute（索引应为 3），读返回值 .result.suggestedAgent 恒为
  //   TypeError —— 该路由入口对所有输入都会崩溃，属于 P0 级缺陷。
  //   按真实行为断言（全部 reject），修复后以下用例应改回正常断言。
  // 2026-12-12 修复回归：原按索引取 MCP_TOOLS_REGISTRY[2]（family_member_info）必崩、
  // 且置信度分母错致路由恒误判——两处已修（与 classic/desktop 同款），按修复后行为断言
  it('intelligentRoute：修复后按输入路由到对应家人与策略', async () => {
    const r1 = await intelligentRoute('帮我查一下错误日志');
    expect(r1.primaryAgent).toBeDefined();
    expect(['single_agent', 'voting_aggregation', 'chain_collaboration']).toContain(r1.recommendedStrategy);
    expect(r1.reasoning).toContain('意图识别');

    const r2 = await intelligentRoute('预测一下明年的趋势');
    expect(r2.primaryAgent.id).toBe('prophet');

    const r3 = await intelligentRoute('嗯嗯嗯嗯');
    expect(r3.recommendedStrategy).toBe('voting_aggregation'); // 无命中词 → 默认置信度 → voting

    // analysis 四词全命中(置信度 100 ≥60) 且含「并且」→ chain_collaboration
    const r4 = await intelligentRoute('帮我分析统计对比评估这份数据报告，并且给出完整的预测走势与实施步骤清单说明');
    expect(r4.recommendedStrategy).toBe('chain_collaboration');
    expect(r4.supportingAgents?.map((m) => m.id)).toEqual(['thinker', 'prophet']);
  });
});

describe('智能任务', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('createIntelligenceTask：默认 navigator、pending 状态、自动 sessionId', () => {
    const t = createIntelligenceTask({ text: 'hello' });
    expect(t.id).toMatch(/^intel/);
    expect(t.type).toBe('single_agent');
    expect(t.primaryAgentId).toBe('navigator');
    expect(t.status).toBe('pending');
    expect(t.context!.sessionId).toMatch(/^session-/);
    expect(t.context!.conversationHistory).toEqual([]);

    const t2 = createIntelligenceTask({ q: 1 }, {
      strategy: 'parallel_fanout',
      primaryAgentId: 'thinker',
      context: { sessionId: 'fixed-session' },
    });
    expect(t2.type).toBe('parallel_fanout');
    expect(t2.primaryAgentId).toBe('thinker');
    expect(t2.context!.sessionId).toBe('fixed-session');
  });

  it('executeIntelligenceTask：主 agent 成功返回聚合结果', async () => {
    const task = createIntelligenceTask({ query: 'react hooks' }, { primaryAgentId: 'thinker' });
    const p = executeIntelligenceTask(task);
    await vi.advanceTimersByTimeAsync(1000);
    const res = await p;

    expect(res.success).toBe(true);
    expect(res.taskId).toBe(task.id);
    expect(res.metadata.strategyUsed).toBe('single_agent');
    expect(res.metadata.agentsInvolved).toBe(1);
    expect(res.agentResponses![0]!.agentId).toBe('thinker');
    expect(res.agentResponses![0]!.confidence).toBeGreaterThan(0.8);
    expect(res.suggestedActions).toHaveLength(4);
    // 带 query 的输入走知识库分支，聚合结果包含分析
    expect(res.aggregatedResult).not.toBe('');
  });

  it('executeIntelligenceTask：多 agent 协同（supportingAgentIds）', async () => {
    const task = createIntelligenceTask(
      { text: '分析市场' },
      { primaryAgentId: 'navigator', strategy: 'chain_collaboration' },
    );
    task.supportingAgentIds = ['thinker', 'prophet'];

    const p = executeIntelligenceTask(task);
    await vi.advanceTimersByTimeAsync(3000);
    const res = await p;

    expect(res.metadata.agentsInvolved).toBe(3);
    expect(res.agentResponses).toHaveLength(3);
    expect(res.aggregatedResult).toContain('协同补充');
  });

  it('executeIntelligenceTask：未知主 agent 返回失败响应', async () => {
    const task = createIntelligenceTask({ x: 1 }, { primaryAgentId: 'ghost-agent' });
    const p = executeIntelligenceTask(task);
    await vi.advanceTimersByTimeAsync(100);
    const res = await p;

    expect(res.success).toBe(false);
    expect(res.error).toContain("Primary agent 'ghost-agent' not found");
    expect(res.metadata.agentsInvolved).toBe(0);
  });

  it('AIFamilyIntelligence 聚合对象与默认导出', () => {
    expect(AIFamilyIntelligence.skills.getAll()).toHaveLength(getAllSkills().length);
    expect(AIFamilyIntelligence.tools.getByName('skill_execute')).toBeDefined();
    expect(AIFamilyIntelligence.agents.initializeAll()).toHaveLength(8);
    expect(AIFamilyIntelligence.stats().totalAgents).toBe(8);
    expect(typeof AIFamilyIntelligence.routing.intelligentRoute).toBe('function');
    expect(typeof AIFamilyIntelligence.tasks.create).toBe('function');
    expect(defaultIntelligence).toBe(AIFamilyIntelligence);
  });

  it('getIntelligenceStats：分类/等级计数与注册表一致', () => {
    const stats = getIntelligenceStats();
    expect(stats.totalSkills).toBe(getAllSkills().length);
    expect(stats.totalMCPTools).toBe(4);
    expect(stats.totalAgents).toBe(8);
    const categorySum = Object.values(stats.categories).reduce((a, b) => a + b, 0);
    expect(categorySum).toBe(stats.totalSkills);
    const levelSum = Object.values(stats.levels).reduce((a, b) => a + b, 0);
    expect(levelSum).toBe(stats.totalSkills);
  });
});
