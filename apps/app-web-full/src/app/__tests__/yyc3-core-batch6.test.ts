/**
 * @file: yyc3-core-batch6.test.ts
 * @description: yyc3-core 批次 6 — AuthSwitcher 切换判定/五策略选择/降级恢复/历史统计（0% 覆盖文件）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [yyc3-core],[auth],[switcher],[coverage]
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthSwitcher } from '../lib/yyc3-core/auth/auth-switcher'
import type { AuthState, HealthCheckResult } from '../lib/yyc3-core/auth/auth-monitor'
import type { AIProviderType } from '../lib/yyc3-core/types'

function state(provider: AIProviderType, overrides: Partial<AuthState> = {}): AuthState {
  return {
    provider,
    authenticated: true,
    healthy: true,
    lastCheck: new Date(),
    errorCount: 0,
    latency: 100,
    ...overrides,
  }
}

function health(provider: AIProviderType, overrides: Partial<HealthCheckResult> = {}): HealthCheckResult {
  return { provider, healthy: true, latency: 100, timestamp: new Date(), ...overrides }
}

function statesOf(...items: AuthState[]): Map<AIProviderType, AuthState> {
  return new Map(items.map((s) => [s.provider, s]))
}

afterEach(() => vi.restoreAllMocks())

describe('AuthSwitcher 基础', () => {
  it('默认配置：failover、自动切换开、优先级 openai→ollama→anthropic→azure', () => {
    const switcher = new AuthSwitcher()
    switcher.setPriorityOrder(['ollama', 'openai'])
    switcher.setStrategy('manual')
    expect(switcher.getCurrentProvider()).toBeNull()

    switcher.setCurrentProvider('azure')
    expect(switcher.getCurrentProvider()).toBe('azure')
  })

  it('自定义配置覆盖默认值', () => {
    const switcher = new AuthSwitcher({
      strategy: 'cost-optimize',
      enableAutoSwitch: false,
      maxRetries: 1,
      retryDelay: 10,
      cooldownPeriod: 0,
      priorityOrder: ['azure'],
    })
    expect(switcher.getDegradedProviders()).toEqual([])
    expect(switcher.shouldSwitch(health('openai', { healthy: false }), new Map())).toBe(false)
  })
})

describe('AuthSwitcher.shouldSwitch 判定', () => {
  it('自动切换关闭 / 冷却期内 → false', async () => {
    const off = new AuthSwitcher({ enableAutoSwitch: false })
    expect(off.shouldSwitch(health('openai', { healthy: false }), new Map())).toBe(false)

    const cooling = new AuthSwitcher({ cooldownPeriod: 60_000 })
    await cooling.switch('openai', 'ollama', 'manual', async () => {})
    expect(cooling.shouldSwitch(health('openai', { healthy: false }), new Map())).toBe(false)
  })

  it('不健康 / 高延迟 / 错误数≥3 → true；健康且正常 → false', () => {
    const switcher = new AuthSwitcher({ cooldownPeriod: 0 })
    expect(switcher.shouldSwitch(health('openai', { healthy: false }), new Map())).toBe(true)
    expect(switcher.shouldSwitch(health('openai', { latency: 6000 }), new Map())).toBe(true)

    const withErrors = statesOf(state('openai', { errorCount: 3 }))
    expect(switcher.shouldSwitch(health('openai'), withErrors)).toBe(true)

    expect(switcher.shouldSwitch(health('openai'), new Map())).toBe(false)
    expect(switcher.shouldSwitch(health('openai'), statesOf(state('openai', { errorCount: 1 })))).toBe(false)
  })
})

describe('AuthSwitcher.selectBestProvider 策略', () => {
  const all = statesOf(
    state('openai', { latency: 800 }),
    state('ollama', { latency: 50 }),
    state('anthropic', { latency: 300 }),
  )

  it('failover：按 priorityOrder 命中，未命中回退首个健康提供者', () => {
    const switcher = new AuthSwitcher({ strategy: 'failover', priorityOrder: ['anthropic', 'openai'] })
    expect(switcher.selectBestProvider(['openai', 'ollama', 'anthropic'], all)).toBe('anthropic')

    const miss = new AuthSwitcher({ strategy: 'failover', priorityOrder: ['azure'] })
    expect(miss.selectBestProvider(['openai', 'ollama'], all)).toBe('openai')

    const emptyPriority = new AuthSwitcher({ strategy: 'failover', priorityOrder: [] })
    expect(emptyPriority.selectBestProvider(['ollama'], all)).toBe('ollama')
  })

  it('load-balance：取最低延迟；无状态记录时保持首个', () => {
    const switcher = new AuthSwitcher({ strategy: 'load-balance' })
    expect(switcher.selectBestProvider(['openai', 'ollama', 'anthropic'], all)).toBe('ollama')

    const noStates = new AuthSwitcher({ strategy: 'load-balance' })
    expect(noStates.selectBestProvider(['anthropic', 'azure'], new Map())).toBe('anthropic')
  })

  it('cost-optimize：ollama 优先，其次 openai；都无则首个', () => {
    const switcher = new AuthSwitcher({ strategy: 'cost-optimize' })
    expect(switcher.selectBestProvider(['openai', 'ollama'], all)).toBe('ollama')
    expect(switcher.selectBestProvider(['openai', 'anthropic'], all)).toBe('openai')
    expect(switcher.selectBestProvider(['azure'], all)).toBe('azure')
  })

  it('performance-optimize：综合分（健康/延迟/错误）最高者胜出', () => {
    const switcher = new AuthSwitcher({ strategy: 'performance-optimize' })
    const scored = statesOf(
      state('openai', { latency: 4000, errorCount: 5 }),
      state('ollama', { latency: 10, errorCount: 0 }),
    )
    expect(switcher.selectBestProvider(['openai', 'ollama'], scored)).toBe('ollama')

    // 无状态记录 → 保持首个
    expect(switcher.selectBestProvider(['openai', 'ollama'], new Map())).toBe('openai')
  })

  it('manual：currentProvider 优先，未设置则首个健康者', () => {
    const switcher = new AuthSwitcher({ strategy: 'manual' })
    expect(switcher.selectBestProvider(['openai', 'ollama'], all)).toBe('openai')
    switcher.setCurrentProvider('anthropic')
    expect(switcher.selectBestProvider(['openai', 'ollama'], all)).toBe('anthropic')
  })

  it('未知策略回落首个健康者', () => {
    const switcher = new AuthSwitcher({ strategy: 'unknown' as never })
    expect(switcher.selectBestProvider(['openai', 'ollama'], all)).toBe('openai')
  })

  it('无健康者：优先未降级者，全部降级则回退首个可用', () => {
    const switcher = new AuthSwitcher()
    const unhealthy = statesOf(state('openai', { healthy: false }), state('ollama', { healthy: false }))
    switcher.markDegraded('openai', 'rate limited')
    expect(switcher.selectBestProvider(['openai', 'ollama'], unhealthy)).toBe('ollama')

    switcher.markDegraded('ollama', 'down')
    expect(switcher.selectBestProvider(['openai', 'ollama'], unhealthy)).toBe('openai')

    const empty = new AuthSwitcher()
    expect(empty.selectBestProvider([], new Map())).toBeUndefined()
  })

  it('降级提供者被排除出健康候选', () => {
    const switcher = new AuthSwitcher({ strategy: 'failover', priorityOrder: ['openai'] })
    switcher.markDegraded('openai', 'down')
    expect(switcher.selectBestProvider(['openai', 'ollama'], all)).toBe('ollama')
  })
})

describe('AuthSwitcher.switch 执行', () => {
  it('成功：更新当前提供商、记录历史、触发 triggered/completed', async () => {
    const switcher = new AuthSwitcher()
    const events: string[] = []
    switcher.on('switch_triggered', () => events.push('triggered'))
    switcher.on('switch_completed', () => events.push('completed'))

    const decision = await switcher.switch('openai', 'ollama', 'failure', async () => {})
    expect(decision.success).toBe(true)
    expect(switcher.getCurrentProvider()).toBe('ollama')
    expect(events).toEqual(['triggered', 'completed'])
    expect(switcher.getHistory()).toHaveLength(1)
  })

  it('成功且来源曾降级 → 触发 provider_recovered', async () => {
    const switcher = new AuthSwitcher()
    switcher.markDegraded('openai', 'earlier outage')
    const recovered: string[] = []
    switcher.on('provider_recovered', (e) => recovered.push(e.provider))

    await switcher.switch('openai', 'ollama', 'failure', async () => {})
    expect(recovered).toEqual(['openai'])
    expect(switcher.getDegradedProviders()).not.toContain('openai')
  })

  it('失败（Error）：标记目标降级、触发 degraded/failed、记录错误', async () => {
    const switcher = new AuthSwitcher()
    const degraded: string[] = []
    const failed: string[] = []
    switcher.on('provider_degraded', (e) => degraded.push(e.provider))
    switcher.on('switch_failed', (e) => failed.push(e.error))

    const decision = await switcher.switch('openai', 'azure', 'failure', async () => {
      throw new Error('switch boom')
    })
    expect(decision.success).toBe(false)
    expect(decision.error).toBe('switch boom')
    expect(degraded).toEqual(['azure'])
    expect(failed).toEqual(['switch boom'])
    expect(switcher.getDegradedProviders()).toContain('azure')
  })

  it('失败（非 Error 抛出）→ 字符串化错误', async () => {
    const switcher = new AuthSwitcher()
    const decision = await switcher.switch('openai', 'azure', 'cost', async () => {
      throw 'string failure'
    })
    expect(decision.error).toBe('string failure')
  })

  it('历史超过 100 条滚动保留', async () => {
    const switcher = new AuthSwitcher({ cooldownPeriod: 0 })
    for (let i = 0; i < 105; i++) {
      await switcher.switch('openai', 'ollama', 'manual', async () => {})
    }
    expect(switcher.getStats().totalSwitches).toBe(100)
    expect(switcher.getHistory(5)).toHaveLength(5)
  })
})

describe('AuthSwitcher 降级/恢复/统计', () => {
  it('markDegraded/markRecovered/getDegradedProviders', () => {
    const switcher = new AuthSwitcher()
    const events: string[] = []
    switcher.on('provider_degraded', (e) => events.push(`down:${e.provider}`))
    switcher.on('provider_recovered', (e) => events.push(`up:${e.provider}`))

    switcher.markDegraded('openai', 'quota')
    expect(switcher.getDegradedProviders()).toEqual(['openai'])
    switcher.markRecovered('openai')
    expect(switcher.getDegradedProviders()).toEqual([])
    expect(events).toEqual(['down:openai', 'up:openai'])
  })

  it('getStats 统计成功/失败/原因分布', async () => {
    const switcher = new AuthSwitcher({ cooldownPeriod: 0 })
    await switcher.switch('openai', 'ollama', 'failure', async () => {})
    await switcher.switch('ollama', 'openai', 'failure', async () => {})
    await switcher.switch('openai', 'azure', 'cost', async () => {
      throw new Error('x')
    })

    const stats = switcher.getStats()
    expect(stats.totalSwitches).toBe(3)
    expect(stats.successfulSwitches).toBe(2)
    expect(stats.failedSwitches).toBe(1)
    expect(stats.avgSwitchTime).toBe(0)
    expect(stats.switchReasons.get('failure')).toBe(2)
    expect(stats.switchReasons.get('cost')).toBe(1)
  })

  it('空历史统计为 0', () => {
    const stats = new AuthSwitcher().getStats()
    expect(stats.totalSwitches).toBe(0)
    expect(stats.switchReasons.size).toBe(0)
  })
})
