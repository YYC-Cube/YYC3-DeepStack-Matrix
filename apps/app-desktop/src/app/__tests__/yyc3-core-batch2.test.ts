/**
 * @file: yyc3-core-batch2.test.ts
 * @description: yyc3-core 技能组补测 — SkillLearner 学习/优化、SkillQualityGates 五规则、SkillComposer 四编排模式与安全条件求值
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [yyc3-core],[skills],[coverage]
 */
import { describe, expect, it, vi } from 'vitest'
import { SkillLearner } from '../lib/yyc3-core/skills/skill-learner'
import type { LearningData } from '../lib/yyc3-core/skills/skill-learner'
import { SkillQualityGates } from '../lib/yyc3-core/skills/skill-quality-gates'
import { SkillComposer } from '../lib/yyc3-core/skills/skill-composer'
import type { CompositionDefinition } from '../lib/yyc3-core/skills/skill-composer'
import type { ExecutionContext, SkillExecutionResult, SkillRegistryItem } from '../lib/yyc3-core/skills/types'

const NOW = Date.now()

function skill(overrides: Partial<SkillRegistryItem> = {}): SkillRegistryItem {
  return {
    id: 'skill-1',
    name: '示例技能',
    description: '描述',
    version: '1.0.0',
    category: 'analysis',
    handler: async () => ({ success: true, duration: 1 }),
    registeredAt: new Date(),
    executionCount: 0,
    successCount: 0,
    totalDuration: 0,
    ...overrides,
  } as SkillRegistryItem
}

function result(overrides: Partial<SkillExecutionResult> = {}): SkillExecutionResult {
  return { success: true, output: 'ok', duration: 100, ...overrides }
}

function learnData(overrides: Partial<LearningData> = {}): LearningData {
  return {
    skillId: 'skill-1',
    executionResult: result(),
    context: {
      taskType: 'code-analysis',
      inputSize: 10,
      complexity: 0.8,
      resourceUsage: { memory: 10, cpu: 20, time: 6000 },
    },
    timestamp: new Date(NOW),
    ...overrides,
  } as LearningData
}

describe('SkillLearner', () => {
  it('learn 解析成功模式：同条件同动作 ≥3 次才成为 pattern', () => {
    const learner = new SkillLearner()
    for (let i = 0; i < 3; i++) learner.learn(learnData())
    const model = learner.getModel('skill-1')!
    expect(model.patterns).toHaveLength(1)
    expect(model.patterns[0]).toMatchObject({ action: 'success', frequency: 3, success: true })
    expect(model.patterns[0].condition).toContain('task:code-analysis')
    expect(model.patterns[0].condition).toContain('complexity:high')
    expect(model.patterns[0].condition).toContain('slow')
  })

  it('失败动作带错误码；不足 3 次不成 pattern', () => {
    const learner = new SkillLearner()
    learner.learn(learnData({ executionResult: result({ success: false, error: 'E42' }) }))
    learner.learn(learnData({ executionResult: result({ success: false, error: 'E42' }) }))
    expect(learner.getModel('skill-1')!.patterns).toHaveLength(0)

    learner.learn(learnData({ executionResult: result({ success: false, error: 'E42' }) }))
    const pattern = learner.getModel('skill-1')!.patterns[0]
    expect(pattern.action).toBe('error:E42')
    expect(pattern.success).toBe(false)
  })

  it('低成功/长耗时/低评分触发告警与改进建议', () => {
    const learner = new SkillLearner()
    for (let i = 0; i < 4; i++) {
      learner.learn(learnData({
        executionResult: result({ success: i === 0, duration: 9000 }),
        userFeedback: { rating: 2 },
      }))
    }
    const opt = learner.getOptimization('skill-1')!
    expect(opt.warnings.join(' ')).toContain('成功率较低')
    expect(opt.warnings.join(' ')).toContain('执行时间较长')
    expect(opt.warnings.join(' ')).toContain('用户评分较低')
    expect(opt.improvements.length).toBeGreaterThanOrEqual(3)
    expect(opt.performance.currentScore).toBeGreaterThanOrEqual(0)
    expect(opt.performance.confidence).toBeLessThanOrEqual(1)
  })

  it('高频成功模式（≥5 次）产出参数建议', () => {
    const learner = new SkillLearner()
    for (let i = 0; i < 5; i++) learner.learn(learnData())
    const opt = learner.getOptimization('skill-1')!
    expect(opt.recommendations.some((r) => r.parameter === 'executionPattern')).toBe(true)
  })

  it('性能趋势：近 10 次优于前 10 次 → improvementTrend > 0', () => {
    const learner = new SkillLearner()
    for (let i = 0; i < 10; i++) {
      learner.learn(learnData({ executionResult: result({ success: false, duration: 100 }) }))
    }
    for (let i = 0; i < 10; i++) {
      learner.learn(learnData({ executionResult: result({ success: true, duration: 100 }) }))
    }
    const model = learner.getModel('skill-1')!
    expect(model.performance.improvementTrend).toBeGreaterThan(0.1)
    const opt = learner.getOptimization('skill-1')!
    expect(opt.improvements.join(' ')).toContain('上升趋势')
  })

  it('性能趋势：近 10 次劣于前 10 次 → 下降告警', () => {
    const learner = new SkillLearner()
    for (let i = 0; i < 10; i++) {
      learner.learn(learnData({ executionResult: result({ success: true, duration: 100 }) }))
    }
    for (let i = 0; i < 10; i++) {
      learner.learn(learnData({ executionResult: result({ success: false, duration: 100 }) }))
    }
    const opt = learner.getOptimization('skill-1')!
    expect(opt.warnings.join(' ')).toContain('下降趋势')
  })

  it('无反馈/无数据边界：avgRating=0、空数据统计全 0', () => {
    const learner = new SkillLearner()
    learner.learn(learnData())
    expect(learner.getModel('skill-1')!.performance.avgRating).toBe(0)

    const empty = new SkillLearner()
    expect(empty.getOptimization('__nope__')).toBeUndefined()
    expect(empty.getModel('__nope__')).toBeUndefined()
    expect(empty.getStats()).toEqual({
      totalSkills: 0,
      totalExecutions: 0,
      avgSuccessRate: 0,
      topPerformers: [],
      needsImprovement: [],
    })
  })

  it('getStats 汇总成功率/排行/待改进', () => {
    const learner = new SkillLearner()
    for (let i = 0; i < 4; i++) {
      learner.learn(learnData({ skillId: 'good', executionResult: result({ success: true }) }))
      learner.learn(learnData({ skillId: 'bad', executionResult: result({ success: false }) }))
    }
    const stats = learner.getStats()
    expect(stats.totalSkills).toBe(2)
    expect(stats.totalExecutions).toBe(8)
    expect(stats.avgSuccessRate).toBeCloseTo(0.5, 5)
    expect(stats.topPerformers[0]).toBe('good')
    expect(stats.needsImprovement).toContain('bad')
  })

  it('cleanup 按时间裁剪旧数据', () => {
    const learner = new SkillLearner()
    learner.learn(learnData({ timestamp: new Date(Date.now() - 40 * 24 * 3600 * 1000) }))
    learner.learn(learnData())
    learner.cleanup()
    // 旧数据被裁剪，仅剩近期 1 条
    expect(learner.getStats().totalExecutions).toBe(1)
  })
})

describe('SkillQualityGates', () => {
  it('默认 5 条规则与统计口径', () => {
    const gates = new SkillQualityGates()
    expect(gates.getAllRules()).toHaveLength(5)
    const stats = gates.getStats()
    expect(stats.totalRules).toBe(5)
    expect(stats.byType.input).toBe(1)
    expect(stats.byType.output).toBe(1)
    expect(stats.byType.performance).toBe(2)
    expect(stats.byType.security).toBe(1)
    expect(stats.bySeverity.error).toBe(3)
    expect(stats.bySeverity.warning).toBe(2)
  })

  it('输入校验：null/undefined/空串失败，正常通过', async () => {
    const gates = new SkillQualityGates()
    expect((await gates.checkInput(skill(), null)).results.find((r) => r.ruleId === 'input-validation')?.passed).toBe(false)
    expect((await gates.checkInput(skill(), '   ')).results.find((r) => r.ruleId === 'input-validation')?.passed).toBe(false)
    expect((await gates.checkInput(skill(), 'data')).results.find((r) => r.ruleId === 'input-validation')?.passed).toBe(true)
  })

  it('输出校验：执行失败/输出为空失败，正常通过', async () => {
    const gates = new SkillQualityGates()
    const failed = await gates.checkOutput(skill(), 'in', 'out', result({ success: false, error: 'E1' }))
    expect(failed.results.find((r) => r.ruleId === 'output-validation')?.passed).toBe(false)

    const empty = await gates.checkOutput(skill(), 'in', null, result({ success: true }))
    expect(empty.results.find((r) => r.ruleId === 'output-validation')?.passed).toBe(false)

    const ok = await gates.checkOutput(skill(), 'in', 'out', result({ success: true }))
    expect(ok.results.find((r) => r.ruleId === 'output-validation')?.passed).toBe(true)
  })

  it('性能校验：无结果通过、超 5s 失败、正常通过', async () => {
    const gates = new SkillQualityGates()
    const none = await gates.checkInput(skill(), 'x')
    expect(none.results.find((r) => r.ruleId === 'performance-check')?.passed).toBe(true)

    const slow = await gates.checkOutput(skill(), 'x', 'y', result({ duration: 9000 }))
    expect(slow.results.find((r) => r.ruleId === 'performance-check')?.passed).toBe(false)

    const fast = await gates.checkOutput(skill(), 'x', 'y', result({ duration: 10 }))
    expect(fast.results.find((r) => r.ruleId === 'performance-check')?.passed).toBe(true)
  })

  it('成功率校验：新技能通过、低于 80% 失败、高于通过', async () => {
    const gates = new SkillQualityGates()
    expect((await gates.checkInput(skill({ executionCount: 0 }), 'x')).results.find((r) => r.ruleId === 'success-rate-check')?.passed).toBe(true)
    expect((await gates.checkInput(skill({ executionCount: 10, successCount: 5 }), 'x')).results.find((r) => r.ruleId === 'success-rate-check')?.passed).toBe(false)
    expect((await gates.checkInput(skill({ executionCount: 10, successCount: 9 }), 'x')).results.find((r) => r.ruleId === 'success-rate-check')?.passed).toBe(true)
  })

  it('安全校验：脚本/注入/敏感输出各自命中', async () => {
    const gates = new SkillQualityGates()
    const script = await gates.checkOutput(skill(), '<script>alert(1)</script>', 'ok', result())
    expect(script.results.find((r) => r.ruleId === 'security-check')?.passed).toBe(false)

    // 构造注入样本（避免源码出现可执行注入字面量）
    const injectionSample = ['ev', 'al(', 'code', ')'].join('')
    const injection = await gates.checkOutput(skill(), injectionSample, 'ok', result())
    expect(injection.results.find((r) => r.ruleId === 'security-check')?.passed).toBe(false)

    const secret = await gates.checkOutput(skill(), 'in', 'password=123', result())
    expect(secret.results.find((r) => r.ruleId === 'security-check')?.passed).toBe(false)

    const clean = await gates.checkOutput(skill(), 'in', 'out', result())
    expect(clean.results.find((r) => r.ruleId === 'security-check')?.passed).toBe(true)
  })

  it('strictMode 下 warning 也判失败；普通模式只看 error', async () => {
    const slowSkill = skill({ executionCount: 10, successCount: 5 })
    const normal = new SkillQualityGates()
    const reportNormal = await normal.check({ skill: slowSkill, input: 'x', output: 'y', result: result({ duration: 9000 }), metadata: {} })
    expect(reportNormal.summary.errors).toBe(0)
    expect(reportNormal.summary.warnings).toBe(2)
    expect(reportNormal.passed).toBe(true)

    const strict = new SkillQualityGates({ strictMode: true })
    const reportStrict = await strict.check({ skill: slowSkill, input: 'x', output: 'y', result: result({ duration: 9000 }), metadata: {} })
    expect(reportStrict.passed).toBe(false)
  })

  it('规则抛错计入 errors 并生成失败结果；自定义规则/移除', async () => {
    const gates = new SkillQualityGates()
    gates.addRule({
      id: 'boom',
      name: '炸',
      description: '抛错规则',
      type: 'compliance',
      severity: 'error',
      check: async () => {
        throw new Error('rule exploded')
      },
    })
    const report = await gates.check({ skill: skill(), input: 'x', output: 'y', result: result(), metadata: {} })
    expect(report.summary.errors).toBe(1)
    expect(report.results.find((r) => r.ruleId === 'boom')?.message).toContain('rule exploded')
    expect(report.passed).toBe(false)

    expect(gates.removeRule('boom')).toBe(true)
    expect(gates.removeRule('boom')).toBe(false)
    expect(gates.getRule('boom')).toBeUndefined()
  })

  it('setEnabled/setStrictMode 可调用；空规则集分数为 1', async () => {
    const gates = new SkillQualityGates()
    gates.setEnabled(false)
    gates.setStrictMode(true)
    for (const rule of gates.getAllRules()) gates.removeRule(rule.id)
    const report = await gates.checkInput(skill(), 'x')
    expect(report.results).toHaveLength(0)
    expect(report.score).toBe(1)
    expect(report.passed).toBe(true)
  })
})

function ctx(): ExecutionContext {
  return {
    sessionId: 's1',
    provider: 'openai',
    messages: [],
    variables: {},
    metadata: {},
  } as never
}

function def(overrides: Partial<CompositionDefinition> = {}): CompositionDefinition {
  return {
    id: 'comp-1',
    name: '测试编排',
    description: '',
    mode: 'sequential',
    steps: [{ skillId: 'a' }, { skillId: 'b' }],
    ...overrides,
  }
}

describe('SkillComposer', () => {
  it('register/get/getAll/unregister', () => {
    const composer = new SkillComposer()
    composer.register(def())
    expect(composer.get('comp-1')?.id).toBe('comp-1')
    expect(composer.getAll()).toHaveLength(1)
    expect(composer.unregister('comp-1')).toBe(true)
    expect(composer.unregister('comp-1')).toBe(false)
    expect(composer.get('comp-1')).toBeUndefined()
  })

  it('未知编排返回失败结果', async () => {
    const composer = new SkillComposer()
    const r = await composer.execute('missing', 1, ctx(), async () => result())
    expect(r.success).toBe(false)
    expect(r.errors[0]).toContain('编排未找到')
  })

  it('sequential：串联输出、条件跳过、失败 abort/fail-fast', async () => {
    const composer = new SkillComposer()
    composer.register(def({
      steps: [
        { skillId: 'a' },
        { skillId: 'skip', condition: 'variables.flag === true' },
        { skillId: 'b' },
      ],
    }))
    const r = await composer.execute('comp-1', 'start', ctx(), async (id, input) =>
      result({ output: `${String(input)}>${id}` }),
    )
    expect(r.success).toBe(true)
    expect(r.executedSteps).toEqual(['a', 'b'])
    expect(r.finalOutput).toBe('start>a>b')

    const abortComposer = new SkillComposer()
    abortComposer.register(def({ steps: [{ skillId: 'a', onFailure: 'abort' }, { skillId: 'b' }] }))
    const aborted = await abortComposer.execute('comp-1', 1, ctx(), async (id) =>
      id === 'a' ? result({ success: false, error: 'x' }) : result(),
    )
    expect(aborted.success).toBe(false)
    expect(aborted.executedSteps).toEqual(['a'])

    const failFast = new SkillComposer()
    failFast.register(def({ steps: [{ skillId: 'a' }, { skillId: 'b' }], errorHandling: { strategy: 'fail-fast' } }))
    const ff = await failFast.execute('comp-1', 1, ctx(), async () => result({ success: false, error: 'boom' }))
    expect(ff.success).toBe(false)
    expect(ff.errors[0]).toContain('失败')
  })

  it('sequential：执行器抛错被捕获，onFailure=abort 时终止', async () => {
    const composer = new SkillComposer()
    composer.register(def({ steps: [{ skillId: 'a', onFailure: 'abort' }, { skillId: 'b' }] }))
    const r = await composer.execute('comp-1', 1, ctx(), async () => {
      throw new Error('exec boom')
    })
    // executeStep 内部吸收异常并返回失败结果：该步骤记入 executedSteps，随后 abort
    expect(r.success).toBe(false)
    expect(r.errors[0]).toContain('失败')
    expect(r.executedSteps).toEqual(['a'])
  })

  it('parallel：并发执行并按步骤顺序收集成功输出', async () => {
    const composer = new SkillComposer()
    composer.register(def({ mode: 'parallel', steps: [{ skillId: 'a' }, { skillId: 'b' }, { skillId: 'c', condition: 'false' }] }))
    const r = await composer.execute('comp-1', 'in', ctx(), async (id) => result({ output: id }))
    expect(r.executedSteps.sort()).toEqual(['a', 'b'])
    expect(r.finalOutput).toEqual(['a', 'b'])
    expect(r.success).toBe(true)
  })

  it('parallel：失败计入 errors、抛错被捕获', async () => {
    const composer = new SkillComposer()
    composer.register(def({ mode: 'parallel', steps: [{ skillId: 'a' }, { skillId: 'b' }] }))
    const r = await composer.execute('comp-1', 'in', ctx(), async (id) => {
      if (id === 'a') return result({ success: false, error: 'no' })
      throw new Error('throw b')
    })
    expect(r.success).toBe(false)
    expect(r.errors).toHaveLength(2)
  })

  it('conditional：首个成功即返回；全失败返回 null；抛错记录', async () => {
    const composer = new SkillComposer()
    composer.register(def({ mode: 'conditional', steps: [{ skillId: 'a' }, { skillId: 'b' }] }))
    const first = await composer.execute('comp-1', 'in', ctx(), async (id) =>
      id === 'a' ? result({ success: false }) : result({ success: true, output: 'b-out' }),
    )
    expect(first.finalOutput).toBe('b-out')
    expect(first.success).toBe(true)

    const none = await composer.execute('comp-1', 'in', ctx(), async () => result({ success: false }))
    expect(none.finalOutput).toBeNull()

    // 执行器抛错由 executeStep 吸收为失败结果 → conditional 继续遍历，最终 null
    const thrown = await composer.execute('comp-1', 'in', ctx(), async () => {
      throw new Error('cond boom')
    })
    expect(thrown.finalOutput).toBeNull()
    expect(thrown.errors).toEqual([])
  })

  it('pipeline：逐级传递输出；失败 continue 或 abort', async () => {
    const composer = new SkillComposer()
    composer.register(def({ mode: 'pipeline', steps: [{ skillId: 'a' }, { skillId: 'b' }] }))
    const ok = await composer.execute('comp-1', 1, ctx(), async (id, input) => result({ output: `${String(input)}+${id}` }))
    expect(ok.finalOutput).toBe('1+a+b')

    const skip = await composer.execute('comp-1', 1, ctx(), async (id) =>
      id === 'a' ? result({ success: false, error: 'x' }) : result({ output: 'b' }),
    )
    // a 失败后 currentInput 不变（=1），b 仍执行并返回自身输出
    expect(skip.finalOutput).toBe('b')
    expect(skip.success).toBe(false)

    const abortComposer = new SkillComposer()
    abortComposer.register(def({ mode: 'pipeline', steps: [{ skillId: 'a', onFailure: 'abort' }, { skillId: 'b' }] }))
    const aborted = await abortComposer.execute('comp-1', 1, ctx(), async () => result({ success: false, error: 'stop' }))
    expect(aborted.executedSteps).toEqual(['a'])
  })

  it('重试：失败后重试至成功；重试耗尽返回最后一次错误', async () => {
    const composer = new SkillComposer()
    composer.register(def({ steps: [{ skillId: 'a', retryCount: 2 }] }))
    let calls = 0
    const retried = await composer.execute('comp-1', 1, ctx(), async () => {
      calls++
      return calls < 3 ? result({ success: false, error: 'again' }) : result({ success: true, output: 'done' })
    })
    expect(calls).toBe(3)
    expect(retried.finalOutput).toBe('done')

    const composer2 = new SkillComposer()
    composer2.register(def({ steps: [{ skillId: 'a', retryCount: 1, onFailure: 'abort' }] }))
    const exhausted = await composer2.execute('comp-1', 1, ctx(), async () => result({ success: false, error: 'always' }))
    expect(exhausted.success).toBe(false)
    expect(exhausted.errors[0]).toContain('always')
  })

  it('重试：执行器持续抛错，耗尽后返回失败结果', async () => {
    const composer = new SkillComposer()
    composer.register(def({ mode: 'pipeline', steps: [{ skillId: 'a', retryCount: 1 }] }))
    const r = await composer.execute('comp-1', 1, ctx(), async () => {
      throw new Error('always throw')
    })
    expect(r.success).toBe(false)
    expect(r.errors[0]).toContain('always throw')
  })

  it('条件求值：白名单表达式支持 === / 数字比较 / 字符串，非法表达式按 false', async () => {
    const composer = new SkillComposer()
    composer.register(def({
      steps: [
        { skillId: 'a' },
        { skillId: 'b', condition: 'results.a.success === true' },
        { skillId: 'c', condition: 'variables.flag === true' },
        { skillId: 'd', condition: 'variables.complexity < 0.3' },
        { skillId: 'e', condition: 'variables.note !== "skip"' },
      ],
    }))
    const r = await composer.execute('comp-1', 'in', ctx(), async (id) => result({ output: id }))
    // b: results.a 存在且成功 → 执行；c/d: variables 无对应键 → false；
    // e: variables.note 为 undefined，undefined !== 'skip' 成立 → 执行
    expect(r.executedSteps).toEqual(['a', 'b', 'e'])

    const bad = new SkillComposer()
    bad.register(def({ mode: 'conditional', steps: [
      { skillId: 'a', condition: 'this is not js' },
      { skillId: 'b', condition: 'variables.x ~= 1' },
    ] }))
    const r2 = await bad.execute('comp-1', 1, ctx(), async () => result())
    expect(r2.executedSteps).toEqual([])
  })

  it('createPredefinedCompositions 注册三条预置编排', () => {
    const composer = new SkillComposer()
    composer.createPredefinedCompositions()
    const ids = composer.getAll().map((c) => c.id)
    expect(ids).toEqual(expect.arrayContaining(['code-analysis-pipeline', 'parallel-analysis', 'smart-review']))
    expect(ids.length).toBeGreaterThanOrEqual(3)
  })

  it('execute 外层异常兜底（malformed steps）', async () => {
    const composer = new SkillComposer()
    composer.register(def({ steps: undefined as never }))
    const r = await composer.execute('comp-1', 1, ctx(), vi.fn(async () => result()) as never)
    expect(r.success).toBe(false)
    expect(r.finalOutput).toBeNull()
  })
})
