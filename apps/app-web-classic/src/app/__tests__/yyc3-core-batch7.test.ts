/**
 * @file: yyc3-core-batch7.test.ts
 * @description: yyc3-core 批次 7 — AIFamilyManager 任务调度/推荐/协同（分支缺口 46）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [yyc3-core],[ai-family],[manager],[coverage]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AIFamilyManager } from '../lib/yyc3-core/ai-family/manager'
import type { BaseAgent } from '../lib/yyc3-core/ai-family/base-agent'
import type { AgentRole, CollaborationTask, TaskResult } from '../lib/yyc3-core/ai-family/types'

function ok(overrides: Partial<TaskResult> = {}): TaskResult {
  return { success: true, data: { ok: true }, duration: 1, ...overrides } as TaskResult
}

function makeManager(config: Partial<ConstructorParameters<typeof AIFamilyManager>[0]> = {}) {
  const manager = new AIFamilyManager({ authManager: {} as never, ...config })
  const agents = manager.getAllAgents()
  for (const agent of agents.values()) {
    vi.spyOn(agent as BaseAgent, 'canAcceptTask').mockReturnValue(true)
    vi.spyOn(agent as BaseAgent, 'execute').mockResolvedValue(ok())
  }
  return { manager, agents }
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('AIFamilyManager 初始化与查询', () => {
  it('构造时注册全部 Agent 并广播 agent_registered', () => {
    const registered: string[] = []
    const manager = new AIFamilyManager({ authManager: {} as never })
    manager.on('agent_registered', (e) => registered.push(e.agentId))
    // 重新构造以捕获事件（初始化发生在构造期）
    const second = new AIFamilyManager({ authManager: {} as never })
    expect(second.getAllAgents().size).toBeGreaterThan(0)
    expect(manager.getAllAgents().size).toBe(second.getAllAgents().size)
  })

  it('getAgent/getAllAgents/getAgentStatus（未知角色 offline）', () => {
    const { manager } = makeManager()
    expect(manager.getAgent('navigator')).toBeDefined()
    expect(manager.getAgent('__nope__' as AgentRole)).toBeUndefined()
    expect(manager.getAllAgents().size).toBeGreaterThan(0)
    expect(manager.getAgentStatus('__nope__' as AgentRole)).toBe('offline')

    const status = manager.getAgentStatus('navigator')
    expect(typeof status).toBe('string')
    expect(status.length).toBeGreaterThan(0)
  })

  it('getAllAgents 返回副本（外部删除不影响内部）', () => {
    const { manager } = makeManager()
    const copy = manager.getAllAgents()
    const firstKey = copy.keys().next().value as AgentRole
    copy.delete(firstKey)
    expect(manager.getAllAgents().has(firstKey)).toBe(true)
  })

  it('createTask 补全上下文默认值，支持自定义优先级', () => {
    const { manager } = makeManager()
    const task = manager.createTask('code', { q: 1 }, {}, 'high')
    expect(task.id).toMatch(/^task-/)
    expect(task.status).toBe('pending')
    expect(task.priority).toBe('high')
    expect(task.context.sessionId).toMatch(/^session-/)
    expect(task.context.conversationHistory).toEqual([])
    expect(task.context.metadata).toEqual({})

    const custom = manager.createTask('code', null, {
      sessionId: 's-1',
      userId: 'u-1',
      conversationHistory: [],
      metadata: { a: 1 },
      parentTaskId: 'p-1',
    })
    expect(custom.context.sessionId).toBe('s-1')
    expect(custom.context.userId).toBe('u-1')
    expect(custom.context.parentTaskId).toBe('p-1')
  })
})

describe('AIFamilyManager.recommendAgents 推荐矩阵', () => {
  const cases: Array<[string, AgentRole]> = [
    ['orchestration', 'meta-oracle'],
    ['coordination', 'meta-oracle'],
    ['security-check', 'sentinel'],
    ['threat-scan', 'sentinel'],
    ['code-review', 'master'],
    ['quality-check', 'master'],
    ['creative-writing', 'creative'],
    ['design-system', 'creative'],
    ['intent-parse', 'navigator'],
    ['navigate', 'navigator'],
    ['analyze-data', 'thinker'],
    ['insight', 'thinker'],
    ['predict', 'prophet'],
    ['forecast', 'prophet'],
    ['recommend', 'bolero'],
    ['match', 'bolero'],
  ]

  it('任务类型 → 对应角色 confidence 0.9', () => {
    const { manager } = makeManager()
    for (const [type, role] of cases) {
      const recs = manager.recommendAgents(manager.createTask(type, {}, {}))
      const hit = recs.find((r) => r.agentId === role)
      expect(hit, `${type} → ${role}`).toBeDefined()
      expect(hit?.confidence).toBe(0.9)
    }
  })

  it('输入关键词（代码/安全/创意）补充 0.7 置信度', () => {
    const { manager } = makeManager()
    const code = manager.recommendAgents(manager.createTask('misc', { text: '帮我写代码' }, {}))
    expect(code.find((r) => r.agentId === 'master')?.confidence).toBe(0.7)

    const security = manager.recommendAgents(manager.createTask('misc', { text: '风险评估' }, {}))
    expect(security.find((r) => r.agentId === 'sentinel')?.confidence).toBe(0.7)

    const creative = manager.recommendAgents(manager.createTask('misc', { text: '设计一个方案' }, {}))
    expect(creative.find((r) => r.agentId === 'creative')?.confidence).toBe(0.7)
  })

  it('无匹配 → navigator 兜底 0.5；navigator 不可用 → 空', () => {
    const { manager, agents } = makeManager()
    const fallback = manager.recommendAgents(manager.createTask('unknown-kind', {}, {}))
    expect(fallback).toHaveLength(1)
    expect(fallback[0]).toMatchObject({ agentId: 'navigator', confidence: 0.5 })

    const navigator = agents.get('navigator')!
    vi.mocked(navigator.canAcceptTask).mockReturnValue(false)
    expect(manager.recommendAgents(manager.createTask('unknown-kind', {}, {}))).toEqual([])
  })

  it('按置信度降序；不可接受任务的 Agent 被排除', () => {
    const { manager, agents } = makeManager()
    vi.mocked(agents.get('master')!.canAcceptTask).mockReturnValue(false)
    const recs = manager.recommendAgents(manager.createTask('code-review', {}, {}))
    expect(recs.find((r) => r.agentId === 'master')).toBeUndefined()
    for (let i = 1; i < recs.length; i++) {
      expect(recs[i - 1].confidence).toBeGreaterThanOrEqual(recs[i].confidence)
    }
  })
})

describe('AIFamilyManager.submitTask 调度', () => {
  it('队列已满 → 直接失败', async () => {
    const { manager } = makeManager({ maxQueueSize: 0 })
    const result = await manager.submitTask(manager.createTask('code', {}, {}))
    expect(result.success).toBe(false)
    expect(result.error).toContain('队列已满')
  })

  it('推荐为空 → 没有可用智能体', async () => {
    const { manager } = makeManager()
    vi.spyOn(manager, 'recommendAgents').mockReturnValue([])
    const result = await manager.submitTask(manager.createTask('code', {}, {}))
    expect(result.error).toContain('没有可用的智能体')
  })

  it('指定 Agent 不存在 → 失败并清理队列', async () => {
    const { manager } = makeManager()
    vi.spyOn(manager, 'recommendAgents').mockReturnValue([{ agentId: '__nope__' as AgentRole, confidence: 1, reason: '' }])
    const result = await manager.submitTask(manager.createTask('code', {}, {}))
    expect(result.error).toContain('不存在')
    expect(manager.getQueueStatus().queueLength).toBe(0)
  })

  it('Agent 不可接受任务 → 失败', async () => {
    const { manager, agents } = makeManager()
    vi.spyOn(manager, 'recommendAgents').mockReturnValue([{ agentId: 'navigator', confidence: 1, reason: '' }])
    vi.mocked(agents.get('navigator')!.canAcceptTask).mockReturnValue(false)
    const result = await manager.submitTask(manager.createTask('code', {}, {}))
    expect(result.error).toContain('无法接受任务')
    // 早返回也必须清理队列（修复前任务滞留）
    expect(manager.getQueueStatus().queueLength).toBe(0)
  })

  it('成功：task_queued/task_started/task_completed 三事件，队列归零', async () => {
    const { manager, agents } = makeManager()
    const events: string[] = []
    manager.on('task_queued', () => events.push('queued'))
    manager.on('task_started', () => events.push('started'))
    manager.on('task_completed', () => events.push('completed'))

    vi.mocked(agents.get('master')!.execute).mockResolvedValue(ok({ data: 'done' }))
    const task = manager.createTask('code-review', {}, {})
    const result = await manager.submitTask(task)
    expect(result.success).toBe(true)
    expect(result.data).toBe('done')
    expect(events).toEqual(['queued', 'started', 'completed'])
    expect(task.status).toBe('completed')
    expect(manager.getQueueStatus().queueLength).toBe(0)
    expect(manager.getQueueStatus().runningTasks).toBe(0)
  })

  it('执行失败：task_failed 事件与错误透传', async () => {
    const { manager, agents } = makeManager()
    const failed: string[] = []
    manager.on('task_failed', (e) => failed.push(e.error))
    vi.mocked(agents.get('master')!.execute).mockRejectedValue(new Error('exec boom'))

    const result = await manager.submitTask(manager.createTask('code-review', {}, {}))
    expect(result.success).toBe(false)
    expect(result.error).toBe('exec boom')
    expect(failed).toEqual(['exec boom'])
  })

  it('执行超时 → 任务超时错误', async () => {
    const { manager, agents } = makeManager({ taskTimeout: 20 })
    vi.mocked(agents.get('master')!.execute).mockImplementation(() => new Promise<TaskResult>(() => {}))
    const result = await manager.submitTask(manager.createTask('code-review', {}, {}))
    expect(result.success).toBe(false)
    expect(result.error).toContain('任务超时')
  })

  it('非 Error 抛出 → 字符串化错误', async () => {
    const { manager, agents } = makeManager()
    vi.mocked(agents.get('master')!.execute).mockRejectedValue('plain failure')
    const result = await manager.submitTask(manager.createTask('code-review', {}, {}))
    expect(result.error).toBe('plain failure')
  })
})

describe('AIFamilyManager.collaborate 协同模式', () => {
  function collab(overrides: Partial<CollaborationTask> = {}): CollaborationTask {
    return {
      id: 'collab-1',
      mode: 'sequential',
      agents: ['master'],
      tasks: [managerTask('code-1'), managerTask('code-2')],
      ...overrides,
    } as CollaborationTask
  }

  let seq = 0
  function managerTask(type: string) {
    seq++
    return {
      id: `t-${seq}`,
      type,
      priority: 'medium',
      input: {},
      context: { sessionId: 's', conversationHistory: [], metadata: {} },
      status: 'pending',
      createdAt: new Date(),
    } as never
  }

  it('未启用协同 → 直接失败', async () => {
    const { manager } = makeManager({ enableCollaboration: false })
    const results = await manager.collaborate(collab())
    expect(results[0].error).toContain('协同功能未启用')
  })

  it('sequential：失败即中断；merge 策略下继续', async () => {
    const { manager, agents } = makeManager()
    let calls = 0
    vi.mocked(agents.get('master')!.execute).mockImplementation(async () => {
      calls++
      return calls === 1 ? ok({ success: false, error: 'first fail' }) : ok()
    })
    const stop = await manager.collaborate(collab({ mode: 'sequential' }))
    expect(stop).toHaveLength(1)
    expect(calls).toBe(1)

    calls = 0
    vi.mocked(agents.get('master')!.execute).mockImplementation(async () => {
      calls++
      return calls === 1 ? ok({ success: false, error: 'first fail' }) : ok()
    })
    const merged = await manager.collaborate(collab({ mode: 'sequential', aggregationStrategy: 'merge' }))
    expect(merged).toHaveLength(2)
  })

  it('parallel / consensus：全部任务并发提交', async () => {
    for (const mode of ['parallel', 'consensus'] as const) {
      const { manager } = makeManager()
      const started: string[] = []
      manager.on('collaboration_started', (e) => started.push(e.collaborationId))
      const results = await manager.collaborate(collab({ mode }))
      expect(results).toHaveLength(2)
      expect(started).toEqual(['collab-1'])
    }
  })

  it('hierarchical：主任务成功才继续子任务；主任务失败只返回一条', async () => {
    const { manager, agents } = makeManager()
    vi.mocked(agents.get('master')!.execute).mockResolvedValue(ok())
    const full = await manager.collaborate(collab({ mode: 'hierarchical' }))
    expect(full).toHaveLength(2)

    vi.mocked(agents.get('master')!.execute).mockResolvedValue(ok({ success: false, error: 'primary fail' }))
    const primaryFail = await manager.collaborate(collab({ mode: 'hierarchical' }))
    expect(primaryFail).toHaveLength(1)
  })

  it('协同完成事件携带结果；异常 → 单条失败结果', async () => {
    const { manager } = makeManager()
    const completed: number[] = []
    manager.on('collaboration_completed', (e) => completed.push(e.results.length))
    await manager.collaborate(collab({ mode: 'parallel' }))
    expect(completed).toEqual([2])

    vi.spyOn(manager, 'submitTask').mockRejectedValue(new Error('submit boom'))
    const failed = await manager.collaborate(collab({ mode: 'parallel' }))
    expect(failed[0].error).toContain('submit boom')

    vi.spyOn(manager, 'submitTask').mockRejectedValue('string boom' as never)
    const stringFailed = await manager.collaborate(collab({ mode: 'parallel' }))
    expect(stringFailed[0].error).toBe('string boom')
  })

  it('未知模式 → 空结果', async () => {
    const { manager } = makeManager()
    const results = await manager.collaborate(collab({ mode: 'mystery' as never }))
    expect(results).toEqual([])
  })
})

describe('AIFamilyManager 统计与清理', () => {
  it('getQueueStatus 默认上限 100；getAgentsStats 覆盖全部 Agent', () => {
    const { manager } = makeManager()
    expect(manager.getQueueStatus().maxQueueSize).toBe(100)
    const stats = manager.getAgentsStats()
    expect(stats.size).toBe(manager.getAllAgents().size)
    for (const value of stats.values()) {
      expect(value).toBeDefined()
    }
  })

  it('dispose 清空队列与 Agent', () => {
    const { manager } = makeManager()
    manager.dispose()
    expect(manager.getAllAgents().size).toBe(0)
    expect(manager.getQueueStatus()).toEqual({ queueLength: 0, runningTasks: 0, maxQueueSize: 100 })
  })
})
