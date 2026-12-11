/**
 * @file: libs-matrix-cd.test.ts
 * @description: CD 批次 C4b — 纯库矩阵：agents / UnifiedAuthManager / websocket / data-flow / alerting / disaster-recovery / state-sync / performance-optimizer / document-processor + hooks（useVariables / useAgentOrchestrator / useMCP）
 * @author: YanYuCloudCube Team
 * @version: v1.1.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [lib],[agents],[auth],[data-flow],[alerting],[hooks],[cd-coverage]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { AgentClasses, MetaOracleAgent } from '../lib/yyc3-core/ai-family/agents'
import { getAllAgentDefinitions } from '../lib/yyc3-core/ai-family/definitions'
import type { AgentTask } from '../lib/yyc3-core/ai-family/types'
import { UnifiedAuthManager } from '../lib/yyc3-core/auth/unified-auth'
import { WebSocketManager } from '../lib/websocket-manager'
import { DataValidator, DataTransformer, DataAggregator, DataCache, DataFlowPipeline } from '../lib/data-flow-pipeline'
import { AlertingManager, createAlertingManager } from '../lib/alerting-manager'
import type { AlertRule } from '../lib/alerting-manager'
import { DisasterRecovery } from '../lib/disaster-recovery'
import { StateSyncManager } from '../lib/state-sync-manager'
import { PerformanceOptimizer } from '../lib/performance-optimizer'
import { DocumentProcessor } from '../lib/yyc3-core/multimodal/document-processor'
import type { DocumentInput } from '../lib/yyc3-core/multimodal/types'
import type { ThroughputPoint, AlertData } from '../types'
import { useVariables, useVariable } from '../hooks/useVariables'
import { useAgentOrchestrator } from '../hooks/useAgentOrchestrator'
import { AIAgent, getAgentOrchestrator, resetAgentOrchestrator } from '../lib/agent'
import type { AgentTask as OrchTask, AgentStep, AgentCapability } from '../lib/agent/agent-types'
import { useMCP } from '../hooks/useMCP'
import { getMCPServer, resetMCPServer } from '../lib/mcp/mcp-server'
import { getMCPContextManager, resetMCPContextManager } from '../lib/mcp/mcp-context'
import { getMCPBridge } from '../lib/mcp/mcp-bridge'
import type { MCPToolResult } from '../lib/mcp/mcp-types'

const chatResponse = (content = 'ok') => ({
  choices: [{ message: { role: 'assistant', content }, finishReason: 'stop' }],
  usage: { promptTokens: 3, completionTokens: 2, totalTokens: 5 },
})

function fakeAuth(chatImpl: () => Promise<unknown> = async () => chatResponse()) {
  return { chat: vi.fn(chatImpl), stream: async function* () {} } as never
}

function agentTask(type = 'orchestration'): AgentTask {
  return {
    id: 't-1', type, priority: 'medium', input: { text: '分析这段数据' },
    // BaseAgent.buildMessages 直接读取 context.conversationHistory（缺失会抛 TypeError）
    context: { sessionId: 's', conversationHistory: [], metadata: {} },
    status: 'pending', createdAt: new Date(),
  }
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  // 清理 fake timers，防止泄漏到后续用例（PerformanceOptimizer/DisasterRecovery 依赖真实定时器）
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('ai-family agents（八类 Agent）', () => {
  it('定义注册表与 AgentClasses 一一实例化', () => {
    const definitions = getAllAgentDefinitions()
    expect(definitions.length).toBeGreaterThanOrEqual(8)
    for (const def of definitions) {
      const Cls = AgentClasses[def.id as keyof typeof AgentClasses]
      expect(Cls, `AgentClass for ${def.id}`).toBeDefined()
      const agent = new Cls({ authManager: fakeAuth() })
      // BaseAgent.getName() 返回 definition.displayName（中文名，如 '元启·天枢'），def.name 是英文代号
      expect(agent.getName()).toBe(def.displayName)
      expect(agent.getDefinition().id).toBe(def.id)
    }
  })

  it('execute：chat 成功 → success 输出与 token 统计；状态推进', async () => {
    const agent = new MetaOracleAgent({ authManager: fakeAuth(async () => chatResponse('决策内容')) })
    const result = await agent.execute(agentTask())
    expect(result.success).toBe(true)
    expect((result.output as { decision: string }).decision).toBe('决策内容')
    // TaskResult.tokens 形状为 { input, output }，无 totalTokens 字段
    expect(result.tokens?.input).toBe(3)
    expect(result.tokens?.output).toBe(2)
    const status = agent.getState()
    expect(status.totalTasksCompleted).toBe(1)
    expect(status.status).toBe('idle')
  })

  it('execute：chat 抛错 → success:false 且 errorCount 累加', async () => {
    const agent = new MetaOracleAgent({ authManager: fakeAuth(async () => { throw new Error('llm down') }) })
    const result = await agent.execute(agentTask())
    expect(result.success).toBe(false)
    expect(result.error).toBe('llm down')
    expect(agent.getState().errorCount).toBe(1)
  })

  it('canAcceptTask 受状态与并发上限约束', () => {
    const agent = new MetaOracleAgent({ authManager: fakeAuth() })
    expect(agent.canAcceptTask()).toBe(true)
  })
})

describe('UnifiedAuthManager', () => {
  it('autoDetect：ollama 可用即成为 active；chat 委托（Ollama 原生响应格式）', async () => {
    // 屏蔽环境中可能存在的 OPENAI_API_KEY，保证 openai 检测失败、ollama 唯一可用
    vi.stubEnv('OPENAI_API_KEY', '')
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const u = String(url)
      if (u.endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'llama3.2' }] }), { status: 200 })
      }
      // OllamaProvider.chat → transformResponse 期望 Ollama 原生格式 { message: { role, content }, done }
      return new Response(JSON.stringify({ message: { role: 'assistant', content: 'local-answer' }, done: true }), { status: 200 })
    }))
    const manager = new UnifiedAuthManager()
    const providers = await manager.autoDetect()
    expect(providers.some((p) => p.name === 'ollama')).toBe(true)
    expect(manager.getActiveProvider()?.name).toBe('ollama')

    const res = await manager.chat([{ role: 'user', content: 'hi' }])
    expect(res.choices[0].message.content).toBe('local-answer')
    expect(manager.getProviders().length).toBeGreaterThanOrEqual(1)
    expect(manager.getStatus().activeProvider).toBe('ollama')
    await manager.dispose()
    expect(manager.getActiveProvider()).toBeNull()
  })

  it('autoDetect 全不可用 → 无 provider；switchProvider 未知 → 报错', async () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('refused') }))
    const manager = new UnifiedAuthManager()
    expect(await manager.autoDetect()).toEqual([])
    expect(manager.getActiveProvider()).toBeNull()
    await expect(manager.switchProvider('openai' as never)).rejects.toThrow('不可用')

    manager.registerProvider({
      name: 'custom', isReady: true,
      initialize: vi.fn(), chat: vi.fn(async () => chatResponse('c')), stream: async function* () {},
      validate: vi.fn(async () => true), dispose: vi.fn(async () => {}),
      getInfo: () => ({ name: 'custom', displayName: 'C', description: '', isAvailable: true, isLocal: false, models: [], defaultModel: '' }),
    } as never)
    await manager.switchProvider('custom' as never)
    expect(manager.getActiveProvider()?.name).toBe('custom')
    await manager.dispose()
  })
})

class FakeWS {
  static OPEN = 1
  static CONNECTING = 0
  static CLOSING = 2
  static CLOSED = 3
  static instances: FakeWS[] = []
  readyState = FakeWS.CONNECTING
  sent: string[] = []
  onopen: (() => void) | null = null
  onclose: ((e: { code: number; reason: string }) => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  constructor(public url: string, public mode: 'ok' | 'fail' = 'ok') {
    FakeWS.instances.push(this)
    setTimeout(() => (mode === 'ok' ? this.onopen?.() : this.onerror?.()), 0)
  }
  send(data: string): void {
    this.sent.push(data)
  }
  close(code = 1000, reason = ''): void {
    this.readyState = FakeWS.CLOSED
    this.onclose?.({ code, reason })
  }
}

describe('WebSocketManager', () => {
  beforeEach(() => {
    vi.stubGlobal('WebSocket', FakeWS as never)
    FakeWS.instances.length = 0
  })
  afterEach(() => vi.unstubAllGlobals())

  it('connect 成功 → connected、stats 推进、消息收发、心跳按间隔发送', async () => {
    vi.useFakeTimers()
    const mgr = new WebSocketManager({ endpoints: ['ws://x'], heartbeatIntervalMs: 60_000 })
    const states: string[] = []
    mgr.addStateListener((s) => states.push(s))
    mgr.connect()
    await vi.advanceTimersByTimeAsync(10)
    expect(mgr.getState()).toBe('connected')
    expect(states).toContain('connected')

    const received: unknown[] = []
    mgr.addListener((m) => received.push(m))
    const ws = FakeWS.instances.at(-1)!
    ws.onmessage?.({ data: JSON.stringify({ type: 'data', payload: { v: 1 } }) })
    expect(received).toHaveLength(1)

    expect(mgr.send({ type: 'cmd', payload: {} })).toBe(true)
    // 心跳只在 heartbeatIntervalMs 间隔到达后发送，连接建立时不立即发送 → 此刻只有 cmd 一条
    expect(ws.sent).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(ws.sent).toHaveLength(2)
    expect(ws.sent[1]).toContain('heartbeat')

    const stats = mgr.getStats()
    expect(stats.successfulConnections).toBe(1)
    mgr.disconnect()
    expect(mgr.getState()).toBe('disconnected')
  })

  it('未连接 send 入队、连接后 flush；空端点 → error；坏 JSON 忽略', async () => {
    vi.useFakeTimers()
    const noEndpoint = new WebSocketManager({ endpoints: [] })
    noEndpoint.connect()
    await vi.advanceTimersByTimeAsync(10)
    expect(noEndpoint.getState()).toBe('error')

    const mgr = new WebSocketManager({ endpoints: ['ws://x'], heartbeatIntervalMs: 60_000 })
    mgr.send({ type: 'queued', payload: {} })
    expect(mgr.getStats().totalMessages).toBe(0)
    mgr.connect()
    await vi.advanceTimersByTimeAsync(10)
    expect(FakeWS.instances.at(-1)!.sent.some((d) => d.includes('queued'))).toBe(true)
    mgr.clearQueue()

    const ws = FakeWS.instances.at(-1)!
    expect(() => ws.onmessage?.({ data: 'not-json{' })).not.toThrow()
    ws.onmessage?.({ data: JSON.stringify({ type: 'pong', timestamp: 1 }) })
    mgr.disconnect()
  })

  it('switchEndpoint/updateConfig/reconnect 不抛错', async () => {
    vi.useFakeTimers()
    const mgr = new WebSocketManager({ endpoints: ['ws://a', 'ws://b'], heartbeatIntervalMs: 60_000 })
    mgr.updateConfig({ reconnectBaseDelayMs: 10 })
    mgr.switchEndpoint(1)
    mgr.reconnect()
    await vi.advanceTimersByTimeAsync(50)
    expect(mgr.getStats().totalConnections).toBeGreaterThanOrEqual(0)
    mgr.disconnect()
  })
})

describe('data-flow-pipeline', () => {
  const node = { id: 'n1', status: 'active', gpu: 85, mem: 82, temp: 78, model: 'm', tasks: 3 } as const

  it('DataValidator：三类数据校验与 sanitize', () => {
    expect(DataValidator.validateNodeData(node)).toBe(true)
    expect(DataValidator.validateNodeData({})).toBe(false)
    expect(DataValidator.validateNodeData(null)).toBe(false)
    // ThroughputPoint 真实字段: time(string)/qps/latency/tokens
    expect(DataValidator.validateThroughputPoint({ time: '12:00', qps: 2, latency: 5, tokens: 1 })).toBe(true)
    expect(DataValidator.validateThroughputPoint({ time: 123, qps: 2, latency: 5, tokens: 1 })).toBe(false)
    expect(DataValidator.validateThroughputPoint(null)).toBe(false)
    // AlertData 真实字段: id/level/message/source/timestamp
    expect(DataValidator.validateAlertData({ id: 'a1', level: 'critical', message: 'm', source: 'test', timestamp: Date.now() })).toBe(true)
    expect(DataValidator.validateAlertData({})).toBe(false)

    const sanitized = DataValidator.sanitizeNodeData({ id: 'n2', gpu: 500, mem: -3, temp: 120 })
    // clamp 范围: gpu/mem 0-100，temp 0-150
    expect(sanitized.gpu).toBe(100)
    expect(sanitized.mem).toBe(0)
    expect(sanitized.temp).toBe(120)
  })

  it('DataTransformer/DataAggregator：指标映射/健康分/聚合', () => {
    const metric = DataTransformer.transformNodeToMetric(node)
    expect(metric.nodeId).toBe('n1')
    const healthy = DataTransformer.calculateHealthScore({ ...node, gpu: 50, mem: 50, temp: 50 })
    expect(healthy).toBeGreaterThan(DataTransformer.calculateHealthScore(node))

    // 聚合方法位于 DataAggregator（DataTransformer 上不存在），结果字段为 totalNodes
    const agg = DataAggregator.aggregateNodeMetrics([node, { ...node, id: 'n2', gpu: 55 }])
    expect(agg.totalNodes).toBe(2)
    expect(agg.activeCount).toBe(2)

    const points: ThroughputPoint[] = [
      { time: 't1', qps: 10, latency: 5, tokens: 1 },
      { time: 't2', qps: 20, latency: 8, tokens: 2 },
    ]
    expect(DataTransformer.aggregateThroughputPoints(points, 1000).length).toBe(2)

    const alerts: AlertData[] = [{ id: 'a1', level: 'critical', message: 'm', source: 'test', timestamp: Date.now() }]
    expect(DataAggregator.aggregateAlerts(alerts, 1000).totalAlerts).toBe(1)

    // calculateThroughputTrend 返回 { direction, percentage, qpsChange, latencyChange } 对象
    const history: ThroughputPoint[] = Array.from({ length: 20 }, (_, i) => ({
      time: `t${i}`, qps: i < 10 ? 10 : 20, latency: 5, tokens: 1,
    }))
    const trend = DataAggregator.calculateThroughputTrend(history)
    expect(trend.direction).toBe('up')
    expect(trend.percentage).toBeGreaterThan(0)
    expect(DataAggregator.calculateThroughputTrend(points.slice(0, 1)).direction).toBe('stable')
  })

  it('DataCache：TTL 过期/cleanup/stats（cleanup 与 lazy 删除互补）', () => {
    vi.useFakeTimers()
    const cache = new DataCache<string>(50)
    cache.set('k', 'v')
    expect(cache.get('k')).toBe('v')
    expect(cache.has('k')).toBe(true)
    cache.set('exp1', 'x', 10)
    cache.set('exp2', 'y', 10)
    vi.advanceTimersByTime(20)
    // 过期项在被 lazy 删除前，cleanup() 主动清理并计数
    expect(cache.cleanup()).toBe(2)
    // lazy 删除：get 命中过期项 → 返回 null 并就地删除
    cache.set('exp3', 'z', 10)
    vi.advanceTimersByTime(20)
    expect(cache.get('exp3')).toBeNull()
    // 已被 lazy 删除 → cleanup 计数为 0
    expect(cache.cleanup()).toBe(0)
    cache.set('d', 'd')
    expect(cache.delete('d')).toBe(true)
    expect(cache.delete('d')).toBe(false)
    expect(cache.size()).toBeGreaterThan(0)
    const stats = cache.getStats()
    expect(stats.entries).toBeGreaterThan(0)
    expect(stats.totalHits).toBeGreaterThanOrEqual(1)
    cache.clear()
    expect(cache.size()).toBe(0)
  })

  it('DataFlowPipeline：addStage({ name, process }) 链式处理与指标', async () => {
    // 管线协议为 PipelineStage 对象（{ name, process, onError? }），非裸函数
    const pipeline = new DataFlowPipeline<{ n: number }, number>()
    pipeline
      .addStage({ name: 'double', process: async (input: { n: number }) => input.n * 2 })
      .addStage({ name: 'inc', process: async (n: number) => n + 1 })
    const out = await pipeline.process({ n: 10 })
    expect(out).toBe(21)
    const metrics = pipeline.getMetrics()
    expect(metrics.totalProcessed).toBe(1)
    expect(metrics.successCount).toBe(1)
    pipeline.clearCache()

    // onError 兜底：stage 抛错走 onError 而非整体失败
    const resilient = new DataFlowPipeline<{ n: number }, number>()
    resilient
      .addStage({ name: 'boom', process: () => { throw new Error('boom') }, onError: () => -1 })
      .addStage({ name: 'abs', process: async (n: number) => Math.abs(n) })
    await expect(resilient.process({ n: 5 })).resolves.toBe(1)
    expect(resilient.getMetrics().totalProcessed).toBe(1)

    // 无 onError → process reject
    const strict = new DataFlowPipeline<number, number>()
    strict.addStage({ name: 'boom', process: () => { throw new Error('strict') } })
    await expect(strict.process(1)).rejects.toThrow('strict')
    expect(strict.getMetrics().errorCount).toBe(1)

    // cacheKey 命中缓存
    let calls = 0
    const cachedPipe = new DataFlowPipeline<{ n: number }, number>()
    cachedPipe.addStage({ name: 'x2', process: async (input: { n: number }) => { calls++; return input.n * 2 } })
    expect(await cachedPipe.process({ n: 3 }, 'k1')).toBe(6)
    expect(await cachedPipe.process({ n: 3 }, 'k1')).toBe(6)
    expect(calls).toBe(1)
    cachedPipe.clearCache()
    expect(await cachedPipe.process({ n: 3 }, 'k1')).toBe(6)
    expect(calls).toBe(2)
  })
})

describe('AlertingManager', () => {
  function rule(overrides: Partial<AlertRule> = {}): Omit<AlertRule, 'id' | 'createdAt' | 'updatedAt'> {
    return {
      name: 'CPU 高', description: '', category: 'performance', severity: 'warning',
      condition: { metric: 'cpu', operator: '>', threshold: 80 },
      enabled: true, cooldown: 0, notifications: [{ type: 'webhook', enabled: true, config: {} }],
      ...overrides,
    }
  }

  it('规则 CRUD 与启停（构造时已内置默认规则，差量断言）', () => {
    const mgr = new AlertingManager()
    const baseCount = mgr.getAllRules().length
    expect(baseCount).toBeGreaterThanOrEqual(6) // 构造器内置 6 条默认规则

    const created = mgr.addRule(rule())
    expect(mgr.getRule(created.id)?.name).toBe('CPU 高')
    expect(mgr.getAllRules()).toHaveLength(baseCount + 1)
    expect(mgr.getEnabledRules()).toHaveLength(baseCount + 1)
    expect(mgr.updateRule(created.id, { enabled: false })?.enabled).toBe(false)
    expect(mgr.getEnabledRules()).toHaveLength(baseCount)
    expect(mgr.updateRule('__nope__', {})).toBeUndefined()
    expect(mgr.deleteRule(created.id)).toBe(true)
    expect(mgr.deleteRule(created.id)).toBe(false)
    expect(mgr.getRule(created.id)).toBeUndefined()
    expect(mgr.getAllRules()).toHaveLength(baseCount)
  })

  it('evaluateMetric：gt 触发/lt 触发/冷却抑制（cooldown 单位为秒）', () => {
    vi.useFakeTimers()
    const mgr = new AlertingManager()
    mgr.addRule(rule({ name: 'CPU 高', cooldown: 300 }))
    mgr.addRule(rule({ name: 'CPU 低', condition: { metric: 'cpu', operator: '<', threshold: 10 }, cooldown: 300 }))

    const fired = mgr.evaluateMetric('cpu', 90)
    expect(fired).toHaveLength(1)
    expect(fired[0].status).toBe('firing')
    expect(fired[0].ruleName).toBe('CPU 高')
    expect(mgr.getFiringAlerts()).toHaveLength(1)
    // cooldown=300s → 冷却窗口内立即重复评估被抑制
    expect(mgr.evaluateMetric('cpu', 90)).toEqual([])

    vi.advanceTimersByTime(2000) // 仍在冷却窗口内
    expect(mgr.evaluateMetric('cpu', 50)).toEqual([]) // 不满足任何操作符
    expect(mgr.evaluateMetric('mem', 99)).toEqual([]) // 无 mem 规则

    // lt 操作符语义: 5 < 10 → 触发 'CPU 低'
    const firedLow = mgr.evaluateMetric('cpu', 5)
    expect(firedLow).toHaveLength(1)
    expect(firedLow[0].ruleName).toBe('CPU 低')
    expect(mgr.getFiringAlerts()).toHaveLength(2)
    mgr.clearAlerts()
    expect(mgr.getAllAlerts()).toHaveLength(0)
  })

  it('acknowledge/resolve/getAlert(s)/按规则查询', () => {
    const mgr = createAlertingManager()
    mgr.addRule(rule())
    const [alert] = mgr.evaluateMetric('cpu', 95)
    expect(alert).toBeDefined()
    expect(mgr.acknowledgeAlert(alert.id, 'op')?.acknowledgedBy).toBe('op')
    expect(mgr.resolveAlert(alert.id)?.status).toBe('resolved')
    expect(mgr.getAlert(alert.id)?.status).toBe('resolved')
    // 非 firing 状态的告警不能再 acknowledge/resolve
    expect(mgr.acknowledgeAlert(alert.id, 'x')).toBeUndefined()
    expect(mgr.resolveAlert(alert.id)).toBeUndefined()
    expect(mgr.getAllAlerts()).toHaveLength(1)
    expect(mgr.getAlertsByRule(alert.ruleId)).toHaveLength(1)
    expect(mgr.getStats().resolved).toBe(1)
    expect(mgr.acknowledgeAlert('__nope__', 'x')).toBeUndefined()
    expect(mgr.resolveAlert('__nope__')).toBeUndefined()
  })
})

describe('DisasterRecovery', () => {
  it('场景登记/查询/演练/报告（构造时已内置场景，差量断言）', async () => {
    const dr = new DisasterRecovery()
    const baseCount = dr.getAllScenarios().length
    expect(baseCount).toBeGreaterThanOrEqual(5) // 构造器内置 5 个默认场景

    const scenario = dr.addScenario({
      type: 'database-failure', name: '主库宕机', description: '', severity: 'critical',
      status: 'pending',
      affectedComponents: ['db'], estimatedRTO: 300, estimatedRPO: 60,
      recoverySteps: [
        { id: 's1', name: '切换备库', description: '', order: 1, status: 'pending', automated: true },
        { id: 's2', name: '验证数据', description: '', order: 2, status: 'pending', automated: true },
      ],
    })
    expect(dr.getScenario(scenario.id)?.name).toBe('主库宕机')
    expect(dr.getAllScenarios()).toHaveLength(baseCount + 1)

    const result = await dr.runDrill(scenario.id)
    expect(result.scenarioId).toBe(scenario.id)
    expect(result.scenarioName).toBe('主库宕机')
    // DrillResult 无 status 字段，以 passed 布尔表示演练结论
    expect(result.passed).toBe(true)
    expect(result.stepsCompleted).toBe(2)
    expect(result.stepsTotal).toBe(2)
    expect(result.errors).toHaveLength(0)
    await expect(dr.runDrill('__nope__')).rejects.toThrow(/not found/)

    const report = dr.generateReport()
    expect(report.summary.total).toBe(1)
    expect(report.summary.passed).toBe(1)
    expect(report.results).toHaveLength(1)
    expect(dr.getResults()).toHaveLength(1)
    dr.clearResults()
    expect(dr.getResults()).toHaveLength(0)
  })
})

describe('StateSyncManager', () => {
  interface Rec { id: string; v: number }

  it('set/getById/setBatch/delete/clear 全链路 + 订阅/历史/快照/恢复/统计', () => {
    vi.useFakeTimers()
    const mgr = new StateSyncManager<Rec>('cd_test_sync', { autoSnapshotIntervalMs: 5000 })
    const seen: number[] = []
    const off = mgr.subscribe((change) => seen.push(change.type === 'delete' ? -1 : 1))

    mgr.set({ id: 'a', v: 1 })
    mgr.set({ id: 'b', v: 2 })
    mgr.setBatch([{ id: 'c', v: 3 }])
    expect(mgr.getAll()).toHaveLength(3)
    expect(mgr.getById('b')?.v).toBe(2)
    expect(mgr.delete('b')).toBe(true)
    expect(mgr.delete('b')).toBe(false)
    expect(mgr.getHistory().length).toBeGreaterThanOrEqual(3)
    expect(seen).toHaveLength(4)

    mgr.createSnapshot()
    mgr.set({ id: 'a', v: 99 })
    expect(mgr.restoreSnapshot()).toBe(true)
    expect(mgr.getById('a')?.v).toBe(1)
    expect(mgr.restoreSnapshot(999)).toBe(false)

    mgr.clear()
    expect(mgr.getAll()).toHaveLength(0)
    const stats = mgr.getStats()
    expect(stats.totalChanges).toBeGreaterThan(0)
    expect(stats.snapshotsCount).toBe(1)
    off()
    expect(() => off()).not.toThrow()
    mgr.destroy()
  })
})

describe('PerformanceOptimizer', () => {
  it('optimizeQuery：缓存命中与超时路径（timeout 为 QueryOptimization 字段，默认 5000ms）', async () => {
    const optimizer = PerformanceOptimizer.getInstance()
    optimizer.clearCache()
    let calls = 0
    // 未传 options → 默认 cacheResult: true
    const fast = await optimizer.optimizeQuery('q1', async () => {
      calls++
      return 'result'
    })
    expect(fast).toBe('result')
    const cached = await optimizer.optimizeQuery('q1', async () => {
      calls++
      return 'result2'
    })
    expect(cached).toBe('result')
    expect(calls).toBe(1)
    optimizer.clearCache()

    await expect(optimizer.optimizeQuery('slow', async () => {
      await new Promise((r) => setTimeout(r, 50))
      return 'late'
    }, { timeout: 10 })).rejects.toThrow(/Query timeout after 10ms/)

    // PerformanceMetrics 无 totalQueries 字段，以 queryTime 观察指标
    const metrics = optimizer.getMetrics()
    expect(typeof metrics.queryTime).toBe('number')
    expect(metrics.queryTime).toBeGreaterThanOrEqual(0)
  })

  it('optimizeSync（syncKey/localData/remoteData/compareFn）与 optimizeIPC（channel/data/ipcFn）', async () => {
    const optimizer = PerformanceOptimizer.getInstance()
    const local = [{ id: 'a' }, { id: 'b' }]
    const remote = [{ id: 'b' }, { id: 'c' }]

    // 增量同步：按 JSON 序列化差集
    const diff = await optimizer.optimizeSync(
      'sync-1', local, remote,
      (l: { id: string }, r: { id: string }) => l.id === r.id,
      { incrementalSync: true },
    )
    expect(diff.toUpload).toEqual([{ id: 'a' }])
    expect(diff.toDownload).toEqual([{ id: 'c' }])

    // 非增量：全量上传/下载
    const full = await optimizer.optimizeSync('sync-2', local, remote, () => false, { incrementalSync: false })
    expect(full.toUpload).toHaveLength(2)
    expect(full.toDownload).toHaveLength(2)

    // IPC 透传 + 30s 内同 channel+data 命中缓存
    let ipcCalls = 0
    const r1 = await optimizer.optimizeIPC('ipc-ch', 'arg', async () => { ipcCalls++; return 'arg!' })
    expect(r1).toBe('arg!')
    const r2 = await optimizer.optimizeIPC('ipc-ch', 'arg', async () => { ipcCalls++; return 'arg2' })
    expect(r2).toBe('arg!')
    expect(ipcCalls).toBe(1)
  })
})

describe('DocumentProcessor', () => {
  it('parse/summarize/extractKeyInfo/compare 全链路（入参为 DocumentInput 对象）', async () => {
    const processor = new DocumentProcessor(fakeAuth(async () => chatResponse('# 标题\n正文内容')))

    // extractText 读取 document.data（string | Buffer）而非 data URI
    const parsed = await processor.parse({ type: 'document', data: 'hello doc', format: 'txt' })
    expect(parsed.text).toBe('hello doc')

    const withMeta = await processor.parse(
      { type: 'document', data: 'hello', format: 'txt', pageCount: 3 },
      { extractMetadata: true },
    )
    expect(withMeta.metadata?.pageCount).toBe(3)

    // html 格式会剥离 script/style 与标签
    const html = await processor.parse({ type: 'document', data: '<script>x</script><b>hi</b>', format: 'html' })
    expect(html.text).toBe('hi')

    const doc: DocumentInput = { type: 'document', data: '第一段。第二段。第三段。', format: 'txt' }
    const summary = await processor.summarize(doc)
    expect(summary).toBe('# 标题\n正文内容')

    // extractKeyInfo 第二参为必填 keys 数组
    const info = await processor.extractKeyInfo(doc, ['标题'])
    expect(info).toHaveProperty('标题')

    const cmp = await processor.compare(
      { type: 'document', data: 'a', format: 'txt' },
      { type: 'document', data: 'b', format: 'txt' },
    )
    expect(Array.isArray(cmp.similarities)).toBe(true)
    expect(Array.isArray(cmp.differences)).toBe(true)
    expect(typeof cmp.summary).toBe('string')
  })
})

// ============================================================
// hooks: useVariables
// ============================================================

describe('hooks/useVariables', () => {
  it('useVariables：values/definitions/get/set/reset/validate/reload/hasChanges 全链路', () => {
    const { result } = renderHook(() => useVariables())

    // definitions: 全量注册表；autoLoad 已 reload → values 覆盖全部定义键
    expect(result.current.definitions.length).toBeGreaterThanOrEqual(30)
    expect(Object.keys(result.current.values).length).toBe(result.current.definitions.length)
    expect(result.current.get('node.defaultPort')).toBe(3218)
    expect(result.current.hasChanges).toBe(false)

    // set → 状态更新 + localStorage('yyc3-variable-values') 持久化
    act(() => { result.current.set('node.defaultPort', 5000) })
    expect(result.current.get('node.defaultPort')).toBe(5000)
    expect(result.current.hasChanges).toBe(true)
    const stored = JSON.parse(localStorage.getItem('yyc3-variable-values') ?? '{}')
    expect(stored['node.defaultPort'].value).toBe(5000)
    expect(stored['node.defaultPort'].source).toBe('user')

    // validate: 合法 / 越界 (min 1024) / 未知 key
    expect(result.current.validate('node.defaultPort', 5000).valid).toBe(true)
    const invalid = result.current.validate('node.defaultPort', 50)
    expect(invalid.valid).toBe(false)
    expect(invalid.errors.length).toBeGreaterThan(0)
    expect(result.current.validate('__nope__', 1).valid).toBe(false)

    // reset → 恢复默认值并移除 localStorage 覆盖
    act(() => { result.current.reset('node.defaultPort') })
    expect(result.current.get('node.defaultPort')).toBe(3218)
    expect(JSON.parse(localStorage.getItem('yyc3-variable-values') ?? '{}')['node.defaultPort']).toBeUndefined()

    // reload → 重新加载并复位 hasChanges
    act(() => { result.current.reload() })
    expect(result.current.hasChanges).toBe(false)
    expect(result.current.get('node.defaultPort')).toBe(3218)
  })

  it('useVariables({ category })：按分类过滤定义', () => {
    const { result } = renderHook(() => useVariables({ category: 'device' }))
    expect(result.current.definitions.length).toBeGreaterThan(0)
    for (const def of result.current.definitions) {
      expect(def.category).toBe('device')
    }
  })

  it('useVariable(key)：单变量 set/reset/validate/isDefault/isModified', () => {
    const { result } = renderHook(() => useVariable('node.defaultPort'))
    expect(result.current.definition?.key).toBe('node.defaultPort')
    expect(result.current.isDefault).toBe(true)
    expect(result.current.isModified).toBe(false)

    act(() => { result.current.set(4000) })
    expect(result.current.value).toBe(4000)
    expect(result.current.isModified).toBe(true)

    expect(result.current.validate(4000).valid).toBe(true)
    expect(result.current.validate(80).valid).toBe(false) // min 1024

    act(() => { result.current.reset() })
    expect(result.current.value).toBe(3218)
  })
})

// ============================================================
// hooks: useAgentOrchestrator + AgentOrchestrator
// ============================================================

class StubAgent extends AIAgent {
  constructor(agentId: string, capabilities: AgentCapability[]) {
    super({ agentId, displayName: agentId, capabilities, systemPrompt: 'stub', maxConcurrentTasks: 1 })
  }
  protected async think(): Promise<void> {}
  protected planSteps(task: OrchTask): AgentStep[] {
    return [{ id: `${task.id}-stub`, toolName: 'stub_tool', args: {}, status: 'pending' }]
  }
  protected async report(_task: OrchTask, steps: AgentStep[]): Promise<unknown> {
    return { done: true, steps: steps.length }
  }
}

describe('hooks/useAgentOrchestrator + AgentOrchestrator', () => {
  beforeEach(() => {
    resetAgentOrchestrator()
    resetMCPServer()
  })

  it('autoInit：注册 8 位内置 Agent → agentStatuses/tasks 就绪', () => {
    const { result } = renderHook(() => useAgentOrchestrator())
    expect(result.current.agentStatuses).toHaveLength(8)
    expect(result.current.agentStatuses.every((s) => s.state === 'idle')).toBe(true)
    expect(result.current.tasks).toHaveLength(0)
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('registerAgent + submitTask 成功路径', async () => {
    const { result } = renderHook(() => useAgentOrchestrator())
    const orch = getAgentOrchestrator()
    orch.registerAgent(new StubAgent('stub-worker', ['data-analysis']))
    act(() => { result.current.refresh() })
    expect(result.current.agentStatuses.some((s) => s.agentId === 'stub-worker')).toBe(true)

    let task!: OrchTask
    await act(async () => { task = await result.current.submitTask('分析这份数据', 'high', 'stub-worker') })
    expect(task.status).toBe('completed')
    expect(task.assigneeId).toBe('stub-worker')
    expect(result.current.lastTask?.id).toBe(task.id)
    expect(result.current.error).toBeNull()
    expect(result.current.loading).toBe(false)
    expect(result.current.tasks).toHaveLength(1)
    expect(result.current.tasks[0].id).toBe(task.id)
  })

  it('submitTask 失败路径（未知 preferredAgent → 无可用 Agent）', async () => {
    const { result } = renderHook(() => useAgentOrchestrator())
    let task!: OrchTask
    await act(async () => { task = await result.current.submitTask('任意任务', 'normal', '__nope__') })
    expect(task.status).toBe('failed')
    expect(task.error).toBe('无可用 Agent')
    expect(result.current.error).toBe('无可用 Agent')
    expect(result.current.lastTask?.status).toBe('failed')
    expect(result.current.tasks.some((t) => t.id === task.id)).toBe(true)
    expect(result.current.loading).toBe(false)
  })

  it('decomposeTask：按关键词分解出 thinker/prophet 子任务', () => {
    const { result } = renderHook(() => useAgentOrchestrator())
    const decomp = result.current.decomposeTask('分析数据并预测趋势')
    const assignees = decomp.subtasks.map((s) => s.suggestedAssignee)
    expect(assignees).toContain('thinker')
    expect(assignees).toContain('prophet')
    expect(decomp.subtasks.every((s) => s.priority === 'high')).toBe(true)

    // 无关键词命中 → 兜底交给 meta-oracle 编排
    const fallback = result.current.decomposeTask('随便看看')
    expect(fallback.subtasks).toHaveLength(1)
    expect(fallback.subtasks[0].suggestedAssignee).toBe('meta-oracle')
  })
})

// ============================================================
// hooks: useMCP
// ============================================================

describe('hooks/useMCP（MCP Server/Bridge/Context）', () => {
  beforeEach(() => {
    resetMCPServer()
    resetMCPContextManager()
  })

  it('autoInit：注册 8 位内置 Agent + 启动 Bridge → agents/bridgeActive', () => {
    const { result } = renderHook(() => useMCP())
    expect(result.current.agents).toHaveLength(8)
    expect(result.current.bridgeActive).toBe(true)
    expect(getMCPBridge().isActive()).toBe(true)
    // system prompt 已注入各 Agent 上下文
    const ctx = getMCPContextManager().getContext('navigator')
    expect(ctx?.messages.some((m) => m.role === 'system')).toBe(true)
  })

  it('callTool：内置默认执行器 / 未知工具 / 参数校验失败', async () => {
    const { result } = renderHook(() => useMCP())

    let ok!: MCPToolResult
    await act(async () => { ok = await result.current.callTool('navigator', 'intent_parse', { text: '分析集群数据' }) })
    expect(ok.isError).toBeFalsy()
    expect(ok.content[0].text).toContain('intent_parse')
    expect(result.current.lastResult?.id).toBe(ok.id)
    expect(result.current.error).toBeNull()

    let bad!: MCPToolResult
    await act(async () => { bad = await result.current.callTool('navigator', '__nope__', {}) })
    expect(bad.isError).toBe(true)
    expect(result.current.error).toContain('未注册')

    // intent_parse 要求必填参数 text
    let invalid!: MCPToolResult
    await act(async () => { invalid = await result.current.callTool('navigator', 'intent_parse', {}) })
    expect(invalid.isError).toBe(true)
    expect(invalid.content[0].text).toContain('参数校验失败')
    expect(result.current.loading).toBe(false)
  })

  it('getAgentTools / injectContext', () => {
    const { result } = renderHook(() => useMCP())
    const tools = result.current.getAgentTools('navigator')
    expect(tools.length).toBeGreaterThan(0)
    expect(tools.some((t) => t.name === 'intent_parse')).toBe(true)
    expect(result.current.getAgentTools('__nope__')).toHaveLength(0)

    act(() => { result.current.injectContext('navigator', 'user', '帮我分析数据') })
    const msgs = getMCPContextManager().getMessages('navigator')
    expect(msgs.some((m) => m.role === 'user' && m.content === '帮我分析数据')).toBe(true)
  })
})
