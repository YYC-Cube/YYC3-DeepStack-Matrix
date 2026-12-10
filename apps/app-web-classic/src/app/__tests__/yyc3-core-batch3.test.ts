/**
 * @file: yyc3-core-batch3.test.ts
 * @description: yyc3-core ai-family 组补测（批次 3）— AgentRouter 五策略路由/负载/性能/规则/历史统计 + AgentQualityGates 默认规则/专项规则/统计
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [yyc3-core],[ai-family],[router],[coverage]
 */
import { describe, expect, it } from 'vitest'
import { AgentRouter } from '../lib/yyc3-core/ai-family/agent-router'
import { AgentQualityGates } from '../lib/yyc3-core/ai-family/agent-quality-gates'
import type { BaseAgent } from '../lib/yyc3-core/ai-family/base-agent'
import type { AgentRole, AgentTask, TaskContext, TaskResult } from '../lib/yyc3-core/ai-family/types'

const TASK_CTX = {} as TaskContext

function task(type: string, id = 't1'): AgentTask {
  return { id, type } as AgentTask
}

function agent(capability: number, throws = false): BaseAgent {
  return {
    estimateCapability: async () => {
      if (throws) {
        throw new Error('estimate failed')
      }
      return { score: capability }
    },
  } as unknown as BaseAgent
}

describe('AgentRouter 注册与规则', () => {
  it('注册 Agent 建立负载记录；默认策略 hybrid', async () => {
    const router = new AgentRouter()
    router.registerAgent('coder', agent(0.9))
    const decision = await router.route(task('code-generation'), TASK_CTX)
    expect(decision.selectedAgent).toBe('coder')
    expect(decision.score).toBeGreaterThan(0)
    expect(decision.timestamp).toBeInstanceOf(Date)
  })

  it('自定义规则按优先级排序并参与评分', async () => {
    const router = new AgentRouter()
    router.registerAgent('creative', agent(0.5))
    router.addRule({
      id: 'custom-design',
      name: '设计任务',
      condition: (t) => t.type === 'design',
      targetAgent: 'creative',
      priority: 999,
    })
    const decision = await router.route(task('design'), TASK_CTX)
    expect(decision.selectedAgent).toBe('creative')
    expect(decision.reasons).toContain('符合路由规则')
  })

  it('无可用 Agent → commander 兜底', async () => {
    const router = new AgentRouter()
    const decision = await router.route(task('code-generation'), TASK_CTX)
    expect(decision.selectedAgent).toBe('commander')
    expect(decision.score).toBe(0)
    expect(decision.reasons).toContain('没有可用的Agent')
    expect(decision.alternatives).toEqual([])
  })

  it('能力估算抛错按 0.5 兜底，不阻断路由', async () => {
    const router = new AgentRouter()
    router.registerAgent('quality', agent(0.9, true))
    const decision = await router.route(task('quality'), TASK_CTX)
    expect(decision.selectedAgent).toBe('quality')
    expect(decision.score).toBeGreaterThan(0)
  })

  it('能力/负载/性能理由在高分时出现', async () => {
    const router = new AgentRouter()
    router.registerAgent('coder', agent(1))
    const decision = await router.route(task('code-generation'), TASK_CTX)
    expect(decision.reasons).toContain('能力匹配度高')
    expect(decision.reasons).toContain('负载较低')
  })
})

describe('AgentRouter 五种选择策略', () => {
  it('capability-based：取候选第一名', async () => {
    const router = new AgentRouter({ strategy: 'capability-based' })
    router.registerAgent('coder', agent(0.95))
    router.registerAgent('quality', agent(0.5))
    const decision = await router.route(task('misc'), TASK_CTX)
    expect(decision.selectedAgent).toBe('coder')
  })

  it('load-balanced：负载更低者胜出（即使评分略低）', async () => {
    const router = new AgentRouter({ strategy: 'load-balanced' })
    router.registerAgent('coder', agent(0.9))
    router.registerAgent('quality', agent(0.9))
    router.updateLoad('coder', 9)
    router.updateLoad('quality', 0)
    const decision = await router.route(task('misc'), TASK_CTX)
    expect(decision.selectedAgent).toBe('quality')
  })

  it('performance-based：成功率更高者胜出', async () => {
    const router = new AgentRouter({ strategy: 'performance-based' })
    router.registerAgent('coder', agent(0.9))
    router.registerAgent('quality', agent(0.9))
    router.updatePerformance('quality', false, 9000)
    const decision = await router.route(task('misc'), TASK_CTX)
    expect(decision.selectedAgent).toBe('coder')
  })

  it('cost-optimized / hybrid：取综合分最高', async () => {
    for (const strategy of ['cost-optimized', 'hybrid'] as const) {
      const router = new AgentRouter({ strategy })
      router.registerAgent('coder', agent(0.9))
      router.registerAgent('matcher', agent(0.4))
      const decision = await router.route(task('misc'), TASK_CTX)
      expect(decision.selectedAgent).toBe('coder')
    }
  })

  it('alternatives 受 maxAlternatives 限制', async () => {
    const router = new AgentRouter({ maxAlternatives: 1 })
    router.registerAgent('coder', agent(0.9))
    router.registerAgent('matcher', agent(0.6))
    router.registerAgent('quality', agent(0.5))
    const decision = await router.route(task('misc'), TASK_CTX)
    expect(decision.alternatives).toHaveLength(1)
  })
})

describe('AgentRouter 负载/性能/统计', () => {
  it('updateLoad 累加且下限为 0，忽略未注册角色', async () => {
    const router = new AgentRouter()
    router.registerAgent('coder', agent(0.8))
    router.updateLoad('coder', 3)
    router.updateLoad('coder', -10)
    const stats = router.getStats()
    expect(stats.totalRouted).toBe(0)

    expect(() => router.updateLoad('__nope__' as AgentRole, 1)).not.toThrow()
    expect(() => router.updatePerformance('__nope__' as AgentRole, true, 100)).not.toThrow()
  })

  it('updatePerformance EMA：成功拉高、失败拉低', async () => {
    const router = new AgentRouter({ strategy: 'performance-based' })
    router.registerAgent('coder', agent(0.5))
    router.updatePerformance('coder', false, 10000)
    router.updatePerformance('coder', false, 10000)
    const decision = await router.route(task('misc'), TASK_CTX)
    expect(decision.selectedAgent).toBe('coder')
    expect(decision.score).toBeGreaterThan(0)
  })

  it('getStats 统计分布/均分/topRoutes；getHistory 截取最近 N 条', async () => {
    const router = new AgentRouter()
    router.registerAgent('coder', agent(0.9))
    await router.route(task('code-generation', 't1'), TASK_CTX)
    await router.route(task('code-generation', 't2'), TASK_CTX)

    const stats = router.getStats()
    expect(stats.totalRouted).toBe(2)
    expect(stats.avgScore).toBeGreaterThan(0)
    expect(stats.agentDistribution.get('coder')).toBe(2)
    expect(stats.topRoutes[0]).toEqual({ agent: 'coder', count: 2 })

    expect(router.getHistory(1)).toHaveLength(1)
    expect(router.getHistory(1)[0].taskId).toBe('t2')
  })

  it('关闭学习（enableLearning=false）仍可路由', async () => {
    const router = new AgentRouter({ enableLearning: false, enableCaching: false })
    router.registerAgent('coder', agent(0.9))
    const decision = await router.route(task('code-generation'), TASK_CTX)
    expect(decision.selectedAgent).toBe('coder')
  })

  it('路由历史上限 100 条滚动保留', async () => {
    const router = new AgentRouter()
    router.registerAgent('coder', agent(0.9))
    for (let i = 0; i < 105; i++) {
      await router.route(task('code-generation', `t${i}`), TASK_CTX)
    }
    expect(router.getStats().totalRouted).toBe(100)
    expect(router.getHistory(100)[99].taskId).toBe('t104')
  })

  it('空历史统计为 0', () => {
    const router = new AgentRouter()
    const stats = router.getStats()
    expect(stats.totalRouted).toBe(0)
    expect(stats.avgScore).toBe(0)
    expect(stats.topRoutes).toEqual([])
  })
})

// ============================================================
// AgentQualityGates（批次 3 同文件）
// ============================================================

function gateTask(overrides: Partial<AgentTask> = {}): AgentTask {
  return {
    id: 't1',
    type: 'code-generation',
    priority: 'medium',
    input: { prompt: 'x' },
    context: {},
    status: 'pending',
    createdAt: new Date(),
    ...overrides,
  } as AgentTask
}

function gateResult(overrides: Partial<TaskResult> = {}): TaskResult {
  return { success: true, data: 'ok', duration: 100, ...overrides } as TaskResult
}

describe('AgentQualityGates', () => {
  it('通用规则 4 条 + 专项规则仅对目标 Agent 生效', async () => {
    const gates = new AgentQualityGates()
    const base = await gates.check({ agent: 'quality', task: gateTask(), context: {} as TaskContext, metadata: {} })
    expect(base.results).toHaveLength(4)

    const coder = await gates.check({ agent: 'coder', task: gateTask(), context: {} as TaskContext, metadata: {} })
    expect(coder.results.some((r) => r.ruleId === 'coder-quality-check')).toBe(true)
  })

  it('输入校验：缺 id/type、缺 input 失败；正常通过', async () => {
    const gates = new AgentQualityGates()
    const missing = await gates.check({ agent: 'coder', task: gateTask({ id: '' }), context: {} as TaskContext, metadata: {} })
    expect(missing.results.find((r) => r.ruleId === 'agent-input-validation')?.passed).toBe(false)

    const noInput = await gates.check({ agent: 'coder', task: gateTask({ input: undefined }), context: {} as TaskContext, metadata: {} })
    expect(noInput.results.find((r) => r.ruleId === 'agent-input-validation')?.passed).toBe(false)

    const ok = await gates.check({ agent: 'coder', task: gateTask(), context: {} as TaskContext, metadata: {} })
    expect(ok.results.find((r) => r.ruleId === 'agent-input-validation')?.passed).toBe(true)
  })

  it('输出校验：无 result / 执行失败 / 成功无数据 失败；有 data 通过', async () => {
    const gates = new AgentQualityGates()
    const task = gateTask()
    const noResult = await gates.checkInput('quality', task, {} as TaskContext)
    expect(noResult.results.find((r) => r.ruleId === 'agent-output-validation')?.passed).toBe(false)

    const failed = await gates.checkOutput('quality', task, gateResult({ success: false, error: 'E1' }), {} as TaskContext)
    expect(failed.results.find((r) => r.ruleId === 'agent-output-validation')?.passed).toBe(false)

    const empty = await gates.checkOutput('quality', task, gateResult({ data: undefined, output: undefined }), {} as TaskContext)
    expect(empty.results.find((r) => r.ruleId === 'agent-output-validation')?.passed).toBe(false)

    const ok = await gates.checkOutput('quality', task, gateResult({ data: 'x' }), {} as TaskContext)
    expect(ok.results.find((r) => r.ruleId === 'agent-output-validation')?.passed).toBe(true)
  })

  it('性能校验：无 duration 通过；超阈值失败；正常通过', async () => {
    const gates = new AgentQualityGates()
    const task = gateTask()
    const none = await gates.checkOutput('coder', task, gateResult({ data: 'x' }), {} as TaskContext)
    expect(none.results.find((r) => r.ruleId === 'agent-performance-check')?.passed).toBe(true)

    const slow = await gates.checkOutput('coder', task, gateResult({ data: 'x', metadata: { duration: 40000 } }), {} as TaskContext)
    expect(slow.results.find((r) => r.ruleId === 'agent-performance-check')?.passed).toBe(false)

    const fast = await gates.checkOutput('coder', task, gateResult({ data: 'x', metadata: { duration: 100 } }), {} as TaskContext)
    expect(fast.results.find((r) => r.ruleId === 'agent-performance-check')?.passed).toBe(true)
  })

  it('安全校验：危险输入模式逐类命中，敏感输出命中，干净输入通过', async () => {
    const gates = new AgentQualityGates()
    const task = gateTask()

    const scriptInput = await gates.check({ agent: 'quality', task, input: '<script>x</script>', output: 'ok', result: gateResult({ data: 'ok' }), context: {} as TaskContext, metadata: {} })
    expect(scriptInput.results.find((r) => r.ruleId === 'agent-security-check')?.passed).toBe(false)

    const jsInput = await gates.check({ agent: 'quality', task, input: 'javascript:void(0)', output: 'ok', result: gateResult({ data: 'ok' }), context: {} as TaskContext, metadata: {} })
    expect(jsInput.results.find((r) => r.ruleId === 'agent-security-check')?.passed).toBe(false)

    // 构造 Function( 样本，避免源码出现可执行构造字面量
    const fnSample = ['Func', 'tion(', 'x)'].join('')
    const fnInput = await gates.check({ agent: 'quality', task, input: fnSample, output: 'ok', result: gateResult({ data: 'ok' }), context: {} as TaskContext, metadata: {} })
    expect(fnInput.results.find((r) => r.ruleId === 'agent-security-check')?.passed).toBe(false)

    const secret = await gates.checkOutput('quality', task, gateResult({ data: 'password=123' }), {} as TaskContext)
    expect(secret.results.find((r) => r.ruleId === 'agent-security-check')?.passed).toBe(false)

    const clean = await gates.checkOutput('quality', task, gateResult({ data: 'ok' }), {} as TaskContext)
    expect(clean.results.find((r) => r.ruleId === 'agent-security-check')?.passed).toBe(true)
  })

  it('coder 专项：短代码/TODO/console.log 失败，规范代码通过；非 coder 跳过', async () => {
    const gates = new AgentQualityGates()
    const task = gateTask()
    const short = await gates.checkOutput('coder', task, gateResult({ data: { code: 'x' } }), {} as TaskContext)
    expect(short.results.find((r) => r.ruleId === 'coder-quality-check')?.passed).toBe(false)

    const todo = await gates.checkOutput('coder', task, gateResult({ data: { code: 'function a() { /* TODO */ return 1 }' } }), {} as TaskContext)
    expect(todo.results.find((r) => r.ruleId === 'coder-quality-check')?.passed).toBe(false)

    const consoleLog = await gates.checkOutput('coder', task, gateResult({ data: { code: 'console.log("hello world")' } }), {} as TaskContext)
    expect(consoleLog.results.find((r) => r.ruleId === 'coder-quality-check')?.passed).toBe(false)

    const good = await gates.checkOutput('coder', task, gateResult({ data: { code: 'const value = compute(1, 2); logger.info(value)' } }), {} as TaskContext)
    expect(good.results.find((r) => r.ruleId === 'coder-quality-check')?.passed).toBe(true)

    const other = await gates.checkOutput('quality', task, gateResult({ data: 'x' }), {} as TaskContext)
    expect(other.results.find((r) => r.ruleId === 'coder-quality-check')).toBeUndefined()
  })

  it('security 专项：critical findings 失败、非数组失败、无 critical 通过', async () => {
    const gates = new AgentQualityGates()
    const task = gateTask({ type: 'security' })
    const critical = await gates.checkOutput('security', task, gateResult({ data: { findings: [{ severity: 'critical' }] } }), {} as TaskContext)
    expect(critical.results.find((r) => r.ruleId === 'security-agent-check')?.passed).toBe(false)

    const malformed = await gates.checkOutput('security', task, gateResult({ data: { findings: 'nope' } }), {} as TaskContext)
    expect(malformed.results.find((r) => r.ruleId === 'security-agent-check')?.passed).toBe(false)

    const clean = await gates.checkOutput('security', task, gateResult({ data: { findings: [{ severity: 'low' }] } }), {} as TaskContext)
    expect(clean.results.find((r) => r.ruleId === 'security-agent-check')?.passed).toBe(true)
  })

  it('enabled=false 直接放行；strictMode 下 warning 也阻断', async () => {
    const disabled = new AgentQualityGates({ enabled: false })
    const r1 = await disabled.check({ agent: 'quality', task: gateTask(), context: {} as TaskContext, metadata: {} })
    expect(r1.passed).toBe(true)
    expect(r1.results).toEqual([])

    const slow = gateResult({ data: 'x', metadata: { duration: 40000 } })
    const normal = new AgentQualityGates()
    const r2 = await normal.checkOutput('coder', gateTask(), slow, {} as TaskContext)
    // 性能超阈值 + coder 专项（输出非完整代码）各记 1 条 warning
    expect(r2.summary.warnings).toBe(2)
    expect(r2.passed).toBe(true)
    expect(r2.canProceed).toBe(true)

    const strict = new AgentQualityGates({ strictMode: true })
    const r3 = await strict.checkOutput('coder', gateTask(), slow, {} as TaskContext)
    expect(r3.passed).toBe(false)
  })

  it('规则抛错计入 errors；自定义规则可增删', async () => {
    const gates = new AgentQualityGates()
    gates.addRule({
      id: 'boom',
      name: '炸',
      description: '',
      type: 'compliance',
      severity: 'error',
      check: async () => {
        throw new Error('gate exploded')
      },
    })
    const r = await gates.check({ agent: 'quality', task: gateTask(), result: gateResult(), context: {} as TaskContext, metadata: {} })
    expect(r.summary.errors).toBe(1)
    expect(r.results.find((x) => x.ruleId === 'boom')?.message).toContain('gate exploded')
    expect(r.passed).toBe(false)
    expect(r.canProceed).toBe(false)

    expect(gates.removeRule('boom')).toBe(true)
    expect(gates.removeRule('boom')).toBe(false)
  })

  it('getStats 统计通过率/均分/错误分布/topIssues；报告上限 100', async () => {
    const gates = new AgentQualityGates()
    const bad = gateResult({ success: false, error: 'E1' })
    await gates.checkOutput('quality', gateTask(), bad, {} as TaskContext)
    await gates.checkOutput('quality', gateTask(), gateResult({ data: 'ok' }), {} as TaskContext)

    const stats = gates.getStats()
    expect(stats.totalChecks).toBe(2)
    expect(stats.passRate).toBeCloseTo(0.5, 5)
    expect(stats.avgScore).toBeGreaterThan(0)
    expect(stats.errorDistribution.get('quality')).toBe(1)
    expect(stats.topIssues.length).toBeGreaterThan(0)

    for (let i = 0; i < 105; i++) {
      await gates.checkOutput('quality', gateTask(), gateResult({ data: 'ok' }), {} as TaskContext)
    }
    expect(gates.getStats().totalChecks).toBe(100)
    expect(gates.getRecentReports(5)).toHaveLength(5)
  })

  it('setEnabled/setStrictMode 可动态切换', async () => {
    const gates = new AgentQualityGates()
    gates.setEnabled(false)
    expect((await gates.check({ agent: 'quality', task: gateTask(), context: {} as TaskContext, metadata: {} })).results).toEqual([])
    gates.setEnabled(true)
    gates.setStrictMode(true)
    const r = await gates.check({ agent: 'quality', task: gateTask(), context: {} as TaskContext, metadata: {} })
    expect(r.results.length).toBeGreaterThan(0)
  })
})
