/**
 * @file: yyc3-core-batch1.test.ts
 * @description: yyc3-core 零覆盖模块首批补测 — SkillRecommender 多维推荐 / AgentLayers 三层协同
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [yyc3-core],[skills],[ai-family],[coverage]
 */
import { describe, expect, it, vi } from 'vitest'
import { SkillRecommender } from '../lib/yyc3-core/skills/skill-recommender'
import { AgentLayers } from '../lib/yyc3-core/ai-family/agent-layers'
import type { BaseAgent } from '../lib/yyc3-core/ai-family/base-agent'
import type { SkillRegistryItem } from '../lib/yyc3-core/skills/types'

function skill(overrides: Partial<SkillRegistryItem> = {}): SkillRegistryItem {
  return {
    id: 'skill-1',
    name: 'Code Analyzer',
    description: '分析代码质量与推理链',
    category: 'analysis',
    version: '1.0.0',
    executionCount: 0,
    successCount: 0,
    totalDuration: 0,
    ...overrides,
  } as SkillRegistryItem
}

const CONTEXT = { taskType: 'code-analysis', input: {}, keywords: ['分析', 'code'] }

describe('SkillRecommender 多维评分', () => {
  it('任务类型命中 > 未命中；推荐按分数降序', () => {
    const rec = new SkillRecommender()
    const out = rec.recommend(
      [skill({ id: 'match' }), skill({ id: 'miss', category: 'automation' })],
      CONTEXT as never,
    )
    expect(out.length).toBe(2)
    expect(out[0].skillId).toBe('match')
    expect(out[0].context.taskType).toBe('code-analysis')
    expect(out[1].score).toBeLessThan(out[0].score)
  })

  it('未知 taskType 时类型分回落 0.3', () => {
    const rec = new SkillRecommender()
    const out = rec.recommend([skill()], { ...CONTEXT, taskType: 'unknown-task' } as never)
    expect(out[0].score).toBeGreaterThan(0)
  })

  it('关键词全命中/部分命中/空关键词', () => {
    const rec = new SkillRecommender()
    const full = rec.recommend([skill({ name: '分析 code', description: '分析 code', category: 'analysis' })], CONTEXT as never)
    expect(full[0].context.capabilityMatch).toBe(1)

    const partial = rec.recommend([skill({ name: 'analyzer', description: '代码分析', category: 'analysis' })], CONTEXT as never)
    expect(partial[0].context.capabilityMatch).toBeGreaterThan(0)
    expect(partial[0].context.capabilityMatch).toBeLessThan(1)

    const empty = rec.recommend([skill()], { ...CONTEXT, keywords: [] } as never)
    expect(empty[0].context.capabilityMatch).toBe(0)
  })

  it('历史：无记录 0.5；有记录按成功率+评分加权', () => {
    const rec = new SkillRecommender()
    const baseline = rec.recommend([skill()], CONTEXT as never)[0]
    expect(baseline.context.historyMatch).toBe(0.5)

    rec.updateHistory({ skillId: 'skill-1', taskType: 'code-analysis', success: true, duration: 100, timestamp: new Date(), userRating: 1 })
    rec.updateHistory({ skillId: 'skill-1', taskType: 'code-analysis', success: true, duration: 200, timestamp: new Date(), userRating: 1 })
    const after = rec.recommend([skill()], CONTEXT as never)[0]
    expect(after.context.historyMatch).toBeGreaterThan(0.5)
    expect(after.context.historyMatch).toBeLessThanOrEqual(1)
  })

  it('性能：零执行 0.5；有执行按成功率与时长折算', () => {
    const rec = new SkillRecommender()
    const fresh = rec.recommend([skill()], CONTEXT as never)[0]
    expect(fresh.context.performanceScore).toBe(0.5)

    const fast = rec.recommend([skill({ executionCount: 10, successCount: 10, totalDuration: 1000 })], CONTEXT as never)[0]
    const slow = rec.recommend([skill({ executionCount: 10, successCount: 5, totalDuration: 90000 })], CONTEXT as never)[0]
    expect(fast.context.performanceScore).toBeGreaterThan(slow.context.performanceScore)
  })

  it('偏好：preferred 加分、avoided 降分、默认中性', () => {
    const rec = new SkillRecommender()
    const before = rec.recommend([skill()], CONTEXT as never)[0].score

    rec.updatePreferences({ preferredSkills: ['skill-1'] })
    const preferred = rec.recommend([skill()], CONTEXT as never)[0]
    expect(preferred.score).toBeGreaterThan(before)
    expect(preferred.reasons).toContain('用户偏好技能')

    rec.updatePreferences({ preferredSkills: [], avoidedSkills: ['skill-1'] })
    const avoided = rec.recommend([skill()], CONTEXT as never)[0]
    expect(avoided.score).toBeLessThan(before)
  })

  it('推荐理由随各维度阈值出现', () => {
    const rec = new SkillRecommender()
    rec.updatePreferences({ preferredSkills: ['skill-1'] })
    rec.updateHistory({ skillId: 'skill-1', taskType: 'code-analysis', success: true, duration: 50, timestamp: new Date(), userRating: 1 })
    const out = rec.recommend(
      [skill({ name: '分析 code', description: '分析 code', executionCount: 10, successCount: 10, totalDuration: 100 })],
      CONTEXT as never,
    )[0]
    expect(out.reasons.length).toBeGreaterThan(1)
    expect(out.reasons.join(' ')).toContain('任务类型匹配度高')
  })

  it('置信度在 0~1', () => {
    const rec = new SkillRecommender()
    const out = rec.recommend([skill(), skill({ id: 'b', category: 'automation' })], CONTEXT as never)
    for (const r of out) {
      expect(r.confidence).toBeGreaterThanOrEqual(0)
      expect(r.confidence).toBeLessThanOrEqual(1)
    }
  })

  it('历史超过 1000 条滚动裁剪；统计聚合', () => {
    const rec = new SkillRecommender()
    for (let i = 0; i < 1005; i++) {
      rec.updateHistory({ skillId: `s${i % 3}`, taskType: 'code-analysis', success: i % 2 === 0, duration: 10, timestamp: new Date() })
    }
    const stats = rec.getStats()
    expect(stats.totalRecommendations).toBe(1000)
    expect(stats.avgScore).toBeGreaterThan(0)
    expect(stats.avgScore).toBeLessThanOrEqual(1)
    expect(stats.topSkills).toEqual([])
  })

  it('空历史统计为零', () => {
    const stats = new SkillRecommender().getStats()
    expect(stats.totalRecommendations).toBe(0)
    expect(stats.avgScore).toBe(0)
  })
})

function fakeAgent(result: Record<string, unknown> = { success: true }): BaseAgent {
  return {
    execute: vi.fn(async () => ({ ...result, agentId: 'fake', duration: 1 })),
  } as unknown as BaseAgent
}

const TASK = { id: 'task-1' } as never
const TASK_CTX = {} as never

describe('AgentLayers 三层架构', () => {
  it('默认配置 + 三层配置可查（含未知名层）', () => {
    const layers = new AgentLayers({ authManager: {} as never })
    expect(layers.getLayerConfig('commander')?.maxConcurrency).toBe(1)
    expect(layers.getLayerConfig('executor')?.agents).toContain('coder')
    expect(layers.getLayerConfig('supporter')?.agents).toContain('quality')
    expect(layers.getLayerConfig('__nope__' as never)).toBeUndefined()
    expect(layers.getActiveLayer()).toBe('commander')
  })

  it('显式关闭自动路由与质量门（覆盖默认值分支）', () => {
    const layers = new AgentLayers({
      authManager: {} as never,
      enableAutoRouting: false,
      enableQualityGates: false,
      maxTaskQueueSize: 5,
    })
    expect(layers.getStats().layers).toBe(3)
  })

  it('registerAgent 触发 layer_activated，getLayerAgents 只返回已注册', () => {
    const layers = new AgentLayers({ authManager: {} as never })
    const events: string[] = []
    layers.on('layer_activated', (e) => events.push(e.layer))

    const coder = fakeAgent()
    layers.registerAgent('coder', coder)
    expect(events).toContain('executor')
    expect(layers.getLayerAgents('executor')).toEqual([coder])
    expect(layers.getLayerAgents('supporter')).toEqual([])
    expect(layers.getLayerAgents('__nope__' as never)).toEqual([])
  })

  it('activateLayer 已知/未知层级', () => {
    const layers = new AgentLayers({ authManager: {} as never })
    const seen: string[] = []
    layers.on('layer_activated', (e) => seen.push(e.layer))

    layers.activateLayer('supporter')
    expect(layers.getActiveLayer()).toBe('supporter')
    expect(seen).toContain('supporter')

    layers.activateLayer('__nope__' as never)
    expect(layers.getActiveLayer()).toBe('__nope__')
  })

  it('executeByLayer 无 Agent 返回失败结果', async () => {
    const layers = new AgentLayers({ authManager: {} as never })
    const results = await layers.executeByLayer('commander', TASK, TASK_CTX)
    expect(results[0].success).toBe(false)
    expect(results[0].error).toContain('没有可用的Agent')
  })

  it('executeByLayer 按 maxConcurrency 分批派发', async () => {
    const layers = new AgentLayers({ authManager: {} as never })
    const agents = ['coder', 'multimodal', 'predictor', 'matcher'] as const
    const spies = agents.map((role) => {
      const a = fakeAgent()
      layers.registerAgent(role, a)
      return a.execute as unknown as ReturnType<typeof vi.fn>
    })
    const results = await layers.executeByLayer('executor', TASK, TASK_CTX)
    expect(results).toHaveLength(4)
    for (const spy of spies) expect(spy).toHaveBeenCalledWith(TASK)
  })

  it('质量门：全过 → passed；不足阈值 → failed', async () => {
    const layers = new AgentLayers({ authManager: {} as never })
    const events: string[] = []
    layers.on('quality_gate_passed', () => events.push('passed'))
    layers.on('quality_gate_failed', () => events.push('failed'))

    layers.registerAgent('commander', fakeAgent({ success: true }))
    await layers.executeByLayer('commander', TASK, TASK_CTX)
    expect(events).toEqual(['passed'])

    layers.registerAgent('quality', fakeAgent({ success: false }))
    await layers.executeByLayer('supporter', TASK, TASK_CTX)
    expect(events).toEqual(['passed', 'failed'])
  })

  it('关闭质量门后不发事件', async () => {
    const layers = new AgentLayers({ authManager: {} as never, enableQualityGates: false })
    const events: string[] = []
    layers.on('quality_gate_passed', () => events.push('passed'))
    layers.on('quality_gate_failed', () => events.push('failed'))
    layers.registerAgent('commander', fakeAgent({ success: false }))
    await layers.executeByLayer('commander', TASK, TASK_CTX)
    expect(events).toEqual([])
  })

  it('collaborativeExecute：指挥层失败直接返回', async () => {
    const layers = new AgentLayers({ authManager: {} as never })
    layers.registerAgent('commander', fakeAgent({ success: false, error: 'no plan' }))
    const r = await layers.collaborativeExecute(TASK, TASK_CTX)
    expect(r.success).toBe(false)
  })

  it('collaborativeExecute：指挥层成功但无 plan → 拒绝', async () => {
    const layers = new AgentLayers({ authManager: {} as never })
    layers.registerAgent('commander', fakeAgent({ success: true, data: {} }))
    const r = await layers.collaborativeExecute(TASK, TASK_CTX)
    expect(r.success).toBe(false)
    expect(r.error).toContain('执行计划')
  })

  it('collaborativeExecute：三层全通 → 聚合汇总', async () => {
    const layers = new AgentLayers({ authManager: {} as never })
    layers.registerAgent('commander', fakeAgent({ success: true, data: { plan: ['step'] } }))
    layers.registerAgent('coder', fakeAgent({ success: true }))
    layers.registerAgent('quality', fakeAgent({ success: true }))

    const r = await layers.collaborativeExecute(TASK, TASK_CTX)
    expect(r.success).toBe(true)
    const data = r.data as { summary: { total: number; successful: number; failed: number } }
    expect(data.summary.total).toBeGreaterThanOrEqual(3)
    expect(data.summary.failed).toBe(0)
  })

  it('collaborativeExecute：执行层有失败 → 汇总 failed>0 且整体失败', async () => {
    const layers = new AgentLayers({ authManager: {} as never })
    layers.registerAgent('commander', fakeAgent({ success: true, data: { plan: ['step'] } }))
    layers.registerAgent('coder', fakeAgent({ success: true }))
    layers.registerAgent('multimodal', fakeAgent({ success: false }))

    const r = await layers.collaborativeExecute(TASK, TASK_CTX)
    expect(r.success).toBe(false)
    const data = r.data as { summary: { failed: number } }
    expect(data.summary.failed).toBeGreaterThan(0)
  })

  it('getStats 统计层数/已注册 Agent/各层激活状态', () => {
    const layers = new AgentLayers({ authManager: {} as never })
    layers.registerAgent('commander', fakeAgent())
    layers.registerAgent('coder', fakeAgent())

    const stats = layers.getStats()
    expect(stats.layers).toBe(3)
    expect(stats.totalAgents).toBe(2)
    expect(stats.activeAgents).toBe(2)
    expect(stats.layerStats.get('commander')?.active).toBe(true)
    expect(stats.layerStats.get('executor')?.active).toBe(false)
  })
})
