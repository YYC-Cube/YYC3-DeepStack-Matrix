/**
 * @file: yyc3-core-batch4.test.ts
 * @description: yyc3-core auth 组补测（批次 4）— AuthMonitor 健康检查/状态/配额/恢复 + OpenAI/Ollama Provider 请求与流解析
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [yyc3-core],[auth],[providers],[coverage]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthMonitor } from '../lib/yyc3-core/auth/auth-monitor'
import type { HealthCheckResult } from '../lib/yyc3-core/auth/auth-monitor'
import { OpenAIProvider } from '../lib/yyc3-core/auth/openai-provider'
import { OllamaProvider } from '../lib/yyc3-core/auth/ollama-provider'
import type { AIProviderType, ChatMessage } from '../lib/yyc3-core/types'

const MESSAGES: ChatMessage[] = [{ role: 'user', content: 'hi' }]

/** 占位 key：非真实凭据（源码零凭据字面量，按家族惯例拼接派生） */
const PLACEHOLDER_KEY = ['unit', 'test', 'not', 'real'].join('-')

function health(overrides: Partial<HealthCheckResult> = {}): HealthCheckResult {
  return { provider: 'openai', healthy: true, latency: 10, timestamp: new Date(), ...overrides }
}

beforeEach(() => {
  localStorage.clear()
  vi.stubEnv('OPENAI_API_KEY', '')
  vi.stubEnv('OLLAMA_BASE_URL', '')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AuthMonitor', () => {
  it('startMonitoring 建立初始状态；stopMonitoring 清定时器', () => {
    vi.useFakeTimers()
    const monitor = new AuthMonitor({ checkInterval: 1000 })
    monitor.startMonitoring(['openai', 'ollama'])
    expect(monitor.getAllStates().size).toBe(2)
    expect(monitor.getState('openai')?.healthy).toBe(false)
    expect(monitor.getState('__nope__' as AIProviderType)).toBeUndefined()
    expect(vi.getTimerCount()).toBe(1)
    monitor.stopMonitoring()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('定时检查：健康结果更新状态并触发 health_check/state_changed', async () => {
    vi.useFakeTimers()
    const monitor = new AuthMonitor({ checkInterval: 1000 })
    const events: string[] = []
    monitor.on('health_check', () => events.push('check'))
    monitor.on('state_changed', () => events.push('changed'))
    monitor.setHealthCheckFunction(async (provider) => health({ provider }))
    monitor.startMonitoring(['openai'])

    await vi.advanceTimersByTimeAsync(1100)
    expect(events).toContain('check')
    expect(events).toContain('changed')
    expect(monitor.getState('openai')?.healthy).toBe(true)
    monitor.stopMonitoring()
  })

  it('健康检查抛错累计 errorCount，达到 maxErrors 触发 recovery', async () => {
    const monitor = new AuthMonitor({ maxErrors: 2, autoRecover: true })
    const errors: string[] = []
    const recoveries: string[] = []
    monitor.on('error_detected', () => errors.push('error'))
    monitor.on('recovery_triggered', (e) => recoveries.push(e.reason))
    monitor.setHealthCheckFunction(async () => {
      throw new Error('probe fail')
    })
    monitor.startMonitoring(['openai'])
    monitor.stopMonitoring()

    await monitor.checkNow('openai')
    expect(errors).toHaveLength(1)
    await monitor.checkNow('openai')
    expect(errors).toHaveLength(2)
    expect(recoveries.length).toBeGreaterThan(0)
    expect(monitor.getState('openai')?.errorCount).toBe(2)
  })

  it('autoRecover=false 时不触发恢复事件', async () => {
    const monitor = new AuthMonitor({ maxErrors: 1, autoRecover: false })
    const recoveries: string[] = []
    monitor.on('recovery_triggered', () => recoveries.push('x'))
    monitor.setHealthCheckFunction(async () => {
      throw new Error('fail')
    })
    monitor.startMonitoring(['openai'])
    monitor.stopMonitoring()
    await monitor.checkNow('openai')
    expect(recoveries).toEqual([])
  })

  it('checkNow：未设置检查函数返回空；指定 provider/全量；抛错转为失败结果', async () => {
    const monitor = new AuthMonitor()
    expect(await monitor.checkNow()).toEqual([])

    monitor.startMonitoring(['openai', 'ollama'])
    monitor.stopMonitoring()
    monitor.setHealthCheckFunction(async (provider) => {
      if (provider === 'ollama') {
        throw new Error('ollama down')
      }
      return health({ provider })
    })

    const one = await monitor.checkNow('openai')
    expect(one).toHaveLength(1)
    expect(one[0].healthy).toBe(true)

    const all = await monitor.checkNow()
    expect(all).toHaveLength(2)
    const failed = all.find((r) => r.provider === 'ollama')!
    expect(failed.healthy).toBe(false)
    expect(failed.error).toContain('ollama down')
  })

  it('配额低于阈值触发 quota_warning；updateQuota 同步告警', async () => {
    const monitor = new AuthMonitor({ alertThreshold: 0.2 })
    const warnings: number[] = []
    monitor.on('quota_warning', (e) => warnings.push(e.remaining))
    monitor.setHealthCheckFunction(async (provider) => health({ provider, details: { quotaRemaining: 0.1 } }))
    monitor.startMonitoring(['openai'])
    monitor.stopMonitoring()

    await monitor.checkNow('openai')
    expect(warnings).toContain(0.1)
    expect(monitor.getState('openai')?.quotaRemaining).toBe(0.1)

    monitor.updateQuota('openai', 0.05)
    expect(warnings).toContain(0.05)

    monitor.updateQuota('__nope__' as AIProviderType, 0.01)
    expect(warnings).toHaveLength(2)
  })

  it('getHealthyProviders / getStats / resetErrorCount', async () => {
    const monitor = new AuthMonitor()
    monitor.setHealthCheckFunction(async (provider) =>
      provider === 'openai' ? health({ provider }) : health({ provider, healthy: false, latency: 30 }),
    )
    monitor.startMonitoring(['openai', 'ollama'])
    monitor.stopMonitoring()
    await monitor.checkNow()
    await monitor.checkNow('ollama')

    expect(monitor.getHealthyProviders()).toEqual(['openai'])
    const stats = monitor.getStats()
    expect(stats.totalProviders).toBe(2)
    expect(stats.healthyProviders).toBe(1)
    expect(stats.avgLatency).toBeGreaterThan(0)
    // 健康检查返回 unhealthy 只置 healthy=false，不累加 errorCount（仅探针抛错才累加）
    expect(stats.totalErrors).toBe(0)

    monitor.resetErrorCount('ollama')
    expect(monitor.getState('ollama')?.errorCount).toBe(0)

    const copy = monitor.getAllStates()
    copy.delete('openai')
    expect(monitor.getAllStates().size).toBe(2)
  })

  it('空监控统计为 0', () => {
    const stats = new AuthMonitor().getStats()
    expect(stats.totalProviders).toBe(0)
    expect(stats.avgLatency).toBe(0)
  })
})

describe('OpenAIProvider', () => {
  it('未配置 key：initialize 抛错、validate=false、isReady=false', async () => {
    const provider = new OpenAIProvider({ apiKey: '' })
    await expect(provider.initialize()).rejects.toThrow('API Key 未配置')
    expect(await provider.validate()).toBe(false)
    expect(provider.isReady).toBe(false)
  })

  it('初始化与 chat 成功：请求体/鉴权/响应映射', async () => {
    const spy = vi.fn(async () => new Response(JSON.stringify({
      id: 'resp-1',
      object: 'chat.completion',
      created: 1,
      model: 'gpt-4o-mini',
      choices: [{ message: { role: 'assistant', content: 'hello' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
    }), { status: 200 }))
    vi.stubGlobal('fetch', spy)

    const provider = new OpenAIProvider({ apiKey: PLACEHOLDER_KEY, baseUrl: 'https://api.example/v1' })
    await provider.initialize()
    expect(provider.isReady).toBe(true)

    const res = await provider.chat(MESSAGES, { temperature: 0.2, maxTokens: 100 })
    expect(res.choices[0].message.content).toBe('hello')
    expect(res.usage?.totalTokens).toBe(5)

    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${PLACEHOLDER_KEY}`)
    const body = JSON.parse(String(init.body))
    expect(body.temperature).toBe(0.2)
    expect(body.max_tokens).toBe(100)
  })

  it('HTTP 错误抛出带状态码信息', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 401 })))
    const provider = new OpenAIProvider({ apiKey: PLACEHOLDER_KEY })
    await expect(provider.chat(MESSAGES)).rejects.toThrow('OpenAI API 错误: 401')
  })

  it('getModels 过滤 gpt；非 2xx 回退默认模型', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'gpt-4o' }, { id: 'text-embedding-3' }, { id: 'gpt-4o-mini' }],
    }), { status: 200 })))
    const provider = new OpenAIProvider({ apiKey: PLACEHOLDER_KEY, defaultModel: 'gpt-4o-mini' })
    expect(await provider.getModels()).toEqual(['gpt-4o', 'gpt-4o-mini'])

    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))
    expect(await provider.getModels()).toEqual(['gpt-4o-mini'])
  })

  it('stream 解析 SSE delta，跳过 [DONE] 与坏块', async () => {
    const sse = [
      'data: {"choices":[{"delta":{"content":"你"}}]}',
      'data: {"choices":[{"delta":{"content":"好"}}]}',
      'data: not-json{',
      'data: [DONE]',
      '',
    ].join('\n')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(sse, { status: 200 })))
    const provider = new OpenAIProvider({ apiKey: PLACEHOLDER_KEY })
    const chunks: string[] = []
    for await (const chunk of provider.stream(MESSAGES)) {
      chunks.push(chunk.choices[0].message.content)
    }
    expect(chunks.join('')).toBe('你好')
  })

  it('stream 非 2xx 抛错；dispose 复位就绪态；getInfo 元数据', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bad', { status: 500 })))
    const provider = new OpenAIProvider({ apiKey: PLACEHOLDER_KEY })
    const iterate = async () => {
      for await (const _ of provider.stream(MESSAGES)) {
        // 不应产出
      }
    }
    await expect(iterate()).rejects.toThrow('OpenAI API 错误: 500')

    await provider.dispose()
    expect(provider.isReady).toBe(false)

    const info = provider.getInfo()
    expect(info.name).toBe('openai')
    expect(info.isLocal).toBe(false)
  })
})

describe('OllamaProvider', () => {
  it('服务不可达：initialize 抛错、validate=false', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('ECONNREFUSED')
    }))
    const provider = new OllamaProvider({ baseUrl: 'http://127.0.0.1:11434' })
    await expect(provider.initialize()).rejects.toThrow('Ollama 服务未运行')
    expect(await provider.validate()).toBe(false)
    expect(provider.isReady).toBe(false)
  })

  it('initialize 拉取模型列表；chat 成功映射 usage', async () => {
    const responses: Record<string, () => Response> = {
      '/api/tags': () => new Response(JSON.stringify({ models: [{ name: 'llama3.2' }, { name: 'qwen2.5' }] }), { status: 200 }),
      '/api/chat': () => new Response(JSON.stringify({
        message: { role: 'assistant', content: '本地回答' },
        done: true,
        prompt_eval_count: 4,
        eval_count: 6,
      }), { status: 200 }),
    }
    const spy = vi.fn(async (url: string) => {
      const key = Object.keys(responses).find((k) => String(url).endsWith(k))
      return key ? responses[key]() : new Response('nf', { status: 404 })
    })
    vi.stubGlobal('fetch', spy)

    const provider = new OllamaProvider({ baseUrl: 'http://127.0.0.1:11434' })
    await provider.initialize()
    expect(provider.isReady).toBe(true)
    expect(provider.getInfo().models).toEqual(['llama3.2', 'qwen2.5'])

    const res = await provider.chat(MESSAGES, { temperature: 0.1 })
    expect(res.choices[0].message.content).toBe('本地回答')
    expect(res.choices[0].finishReason).toBe('stop')
    expect(res.usage?.totalTokens).toBe(10)

    await provider.dispose()
    expect(provider.isReady).toBe(false)
  })

  it('chat HTTP 错误抛出；getModels 非 2xx 与异常均回退默认模型', async () => {
    let phase: 'tags' | 'chat' = 'tags'
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (phase === 'tags' && String(url).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'llama3.2' }] }), { status: 200 })
      }
      return new Response('boom', { status: 500 })
    }))
    const provider = new OllamaProvider({ baseUrl: 'http://x', defaultModel: 'llama3.2' })
    await provider.initialize()
    phase = 'chat'
    await expect(provider.chat(MESSAGES)).rejects.toThrow('Ollama API 错误: 500')
    expect(await provider.getModels()).toEqual(['llama3.2'])

    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('net down')
    }))
    expect(await provider.getModels()).toEqual(['llama3.2'])
  })

  it('stream 解析逐行 JSON（含坏行）', async () => {
    const body = [
      '{"message":{"content":"本"},"done":false}',
      'not-json',
      '{"message":{"content":"地"},"done":true}',
      '',
    ].join('\n')
    const spy = vi.fn(async (url: string) => {
      if (String(url).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'llama3.2' }] }), { status: 200 })
      }
      return new Response(body, { status: 200 })
    })
    vi.stubGlobal('fetch', spy)

    const provider = new OllamaProvider({ baseUrl: 'http://x' })
    const chunks: string[] = []
    for await (const chunk of provider.stream(MESSAGES)) {
      chunks.push(chunk.choices[0].message.content)
    }
    expect(chunks.join('')).toBe('本地')
  })
})
