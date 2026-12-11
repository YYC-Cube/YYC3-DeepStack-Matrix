/**
 * @file: sdk-deep-cd.test.tsx
 * @description: CD 批次 C1 — classic/desktop useBigModelSDK 深测（zustand 持久层版）
 *   Mock/真实 API 双通道、Ollama/OpenAI 请求构造、SSE 流解析、错误友好化、会话与统计
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [hooks],[sdk],[cd-coverage]
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSDKSessionSlice } from '@yyc3-deepstack/store/sdk-session-slice'
import { useBigModelSDK, PROVIDER_CAPABILITIES } from '../hooks/useBigModelSDK'
import type { ConfiguredModel } from '../types'

/** 占位 key：非真实凭据（源码零凭据字面量，拼接派生） */
const PLACEHOLDER_KEY = ['unit', 'test', 'not', 'real'].join('-')

function model(overrides: Partial<ConfiguredModel> = {}): ConfiguredModel {
  return {
    id: 'cm-1',
    providerId: 'deepseek',
    providerLabel: 'DeepSeek',
    model: 'deepseek-chat',
    apiKey: PLACEHOLDER_KEY,
    baseUrl: 'https://api.deepseek.com/v1/',
    createdAt: 1,
    lastUsed: null,
    status: 'unchecked',
    ...overrides,
  } as ConfiguredModel
}

function resetStore(): void {
  useSDKSessionSlice.getState().setChatSessions([])
  useSDKSessionSlice.getState().setUsageStats({
    totalRequests: 0,
    totalTokensIn: 0,
    totalTokensOut: 0,
    avgLatencyMs: 0,
    lastRequestAt: null,
    errorCount: 0,
  })
}

beforeEach(() => {
  localStorage.clear()
  resetStore()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function mountWithSession() {
  const rendered = renderHook(() => useBigModelSDK())
  let sessionId = ''
  act(() => {
    sessionId = rendered.result.current.createSession('cm-1', '测试会话').id
  })
  expect(rendered.result.current.sessions.length).toBe(1)
  return { ...rendered, sessionId }
}

describe('会话管理', () => {
  it('createSession 置顶并持久化到 zustand；deleteSession 清理 active', async () => {
    const { result } = renderHook(() => useBigModelSDK())
    let first = ''
    let second = ''
    act(() => {
      first = result.current.createSession('cm-1', 'A').id
      second = result.current.createSession('cm-2', 'B').id
    })
    expect(result.current.sessions.map((s) => s.id)).toEqual([second, first])
    expect(useSDKSessionSlice.getState().chatSessions.map((s) => s.id)).toEqual([second, first])
    expect(result.current.activeSessionId).toBe(second)

    act(() => result.current.deleteSession(second))
    expect(result.current.sessions.map((s) => s.id)).toEqual([first])
    expect(result.current.activeSessionId).toBeNull()
  })

  it('deleteSession 非 active 会话不影响 activeSessionId', async () => {
    const { result } = renderHook(() => useBigModelSDK())
    let a = ''
    let b = ''
    act(() => {
      a = result.current.createSession('cm-1', 'A').id
      b = result.current.createSession('cm-1', 'B').id
    })
    act(() => result.current.deleteSession(a))
    expect(result.current.activeSessionId).toBe(b)
  })

  it('clearSessions 清空并落 store', async () => {
    const { result } = renderHook(() => useBigModelSDK())
    act(() => {
      result.current.createSession('cm-1')
    })
    act(() => result.current.clearSessions())
    expect(result.current.sessions).toEqual([])
    expect(useSDKSessionSlice.getState().chatSessions).toEqual([])
  })

  it('createSession 缺省标题为 Chat + 时间；activeSession 同步', async () => {
    const { result } = renderHook(() => useBigModelSDK())
    let id = ''
    act(() => {
      id = result.current.createSession('cm-9').id
    })
    expect(result.current.activeSession?.id).toBe(id)
    expect(result.current.sessions[0].title).toMatch(/^Chat /)
  })
})

describe('能力查询', () => {
  it('PROVIDER_CAPABILITIES 映射与 getCapabilities/hasCapability', () => {
    expect(PROVIDER_CAPABILITIES.length).toBeGreaterThan(0)
    const { result } = renderHook(() => useBigModelSDK())
    const caps = result.current.getCapabilities('zhipu' as never)
    expect(caps).toContain('chat')
    expect(result.current.hasCapability('zhipu' as never, 'chat')).toBe(true)
    expect(result.current.getCapabilities('__nope__' as never)).toEqual([])
    expect(result.current.hasCapability('__nope__' as never, 'chat' as never)).toBe(false)
  })
})

describe('sendMessage Mock 模式（无 apiKey）', () => {
  it('三类 Mock 文本按关键词分流并累计统计', async () => {
    vi.useFakeTimers()
    const { result, sessionId } = await mountWithSession()

    let statusRes!: Awaited<ReturnType<typeof result.current.sendMessage>>
    await act(async () => {
      const p = result.current.sendMessage(model({ apiKey: '' }), '系统状态如何', sessionId)
      await vi.advanceTimersByTimeAsync(1200)
      statusRes = await p
    })
    expect(statusRes.content).toContain('系统状态概览')
    expect(statusRes.finishReason).toBe('stop')
    expect(result.current.connectionStatus).toBe('connected')

    let errorRes!: Awaited<ReturnType<typeof result.current.sendMessage>>
    await act(async () => {
      const p = result.current.sendMessage(model({ apiKey: '' }), '有异常吗', sessionId)
      await vi.advanceTimersByTimeAsync(1200)
      errorRes = await p
    })
    expect(errorRes.content).toContain('异常模式')

    let defaultRes!: Awaited<ReturnType<typeof result.current.sendMessage>>
    await act(async () => {
      const p = result.current.sendMessage(model({ apiKey: '' }), '你好', sessionId)
      await vi.advanceTimersByTimeAsync(1200)
      defaultRes = await p
    })
    expect(defaultRes.content).toContain('YYC3 Cloud Intelli-Matrix')

    expect(result.current.usageStats.totalRequests).toBe(3)
    expect(result.current.usageStats.totalTokensIn).toBeGreaterThan(0)
    expect(result.current.usageStats.lastRequestAt).toBeTypeOf('number')
    expect(useSDKSessionSlice.getState().usageStats.totalRequests).toBe(3)

    const session = result.current.sessions.find((s) => s.id === sessionId)!
    expect(session.messages).toHaveLength(6)
  })
})

describe('sendMessage 真实 API', () => {
  it('OpenAI 兼容：Bearer + chat/completions + temperature', async () => {
    const spy = vi.fn(async () =>
      new Response(JSON.stringify({
        id: 'resp-1',
        choices: [{ message: { content: '真实回答' }, finish_reason: 'length' }],
        usage: { prompt_tokens: 7, completion_tokens: 5, total_tokens: 12 },
      }), { status: 200 }),
    )
    vi.stubGlobal('fetch', spy)
    const { result, sessionId } = await mountWithSession()

    let res!: Awaited<ReturnType<typeof result.current.sendMessage>>
    await act(async () => {
      res = await result.current.sendMessage(model(), 'ping', sessionId)
    })

    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.deepseek.com/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${PLACEHOLDER_KEY}`)
    const body = JSON.parse(String(init.body))
    expect(body.temperature).toBe(0.7)
    expect(body.stream).toBe(false)

    expect(res.content).toBe('真实回答')
    expect(res.finishReason).toBe('length')
    expect(res.usage.totalTokens).toBe(12)
    expect(result.current.usageStats.totalTokensOut).toBe(5)
  })

  it('Ollama：无 auth、代理 URL、响应走 message.content', async () => {
    const spy = vi.fn(async () =>
      new Response(JSON.stringify({ message: { content: '本地回答' }, prompt_eval_count: 3, eval_count: 4 }), { status: 200 }),
    )
    vi.stubGlobal('fetch', spy)
    const { result, sessionId } = await mountWithSession()

    let res!: Awaited<ReturnType<typeof result.current.sendMessage>>
    await act(async () => {
      res = await result.current.sendMessage(
        model({ providerId: 'ollama', providerLabel: 'Ollama', baseUrl: 'http://localhost:11434', apiKey: '' }),
        'hi',
        sessionId,
      )
    })
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/ollama|tags|chat/)
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
    const body = JSON.parse(String(init.body))
    expect(body.temperature).toBeUndefined()
    expect(res.content).toBe('本地回答')
    expect(res.finishReason).toBe('stop')
  })

  it('配置 proxyUrl 时请求走代理前缀', async () => {
    const spy = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }))
    vi.stubGlobal('fetch', spy)
    const { result, sessionId } = await mountWithSession()

    await act(async () => {
      await result.current.sendMessage(model({ proxyUrl: 'http://127.0.0.1:8080/' }), 'hi', sessionId)
    })
    const url = String((spy.mock.calls[0] as unknown[])[0])
    expect(url.startsWith('http://127.0.0.1:8080/https://api.deepseek.com/v1/chat/completions')).toBe(true)
  })

  it('HTTP 401 → 友好认证错误 + errorCount++ + 追加错误消息', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('unauthorized', { status: 401, statusText: 'Unauthorized' })))
    const { result, sessionId } = await mountWithSession()

    let res!: Awaited<ReturnType<typeof result.current.sendMessage>>
    await act(async () => {
      res = await result.current.sendMessage(model(), 'hi', sessionId)
    })
    expect(res.finishReason).toBe('error')
    expect(res.content).toContain('认证失败')
    expect(result.current.error).toContain('认证失败')
    expect(result.current.connectionStatus).toBe('error')
    expect(result.current.usageStats.errorCount).toBe(1)
    expect(useSDKSessionSlice.getState().usageStats.errorCount).toBe(1)
  })

  it('CORS 类错误按 provider 给出针对性提示', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('Failed to fetch')
    }))
    const { result, sessionId } = await mountWithSession()

    let res!: Awaited<ReturnType<typeof result.current.sendMessage>>
    await act(async () => {
      res = await result.current.sendMessage(
        model({ providerId: 'ollama', providerLabel: 'Ollama', baseUrl: 'http://localhost:11434', apiKey: '' }),
        'hi',
        sessionId,
      )
    })
    expect(res.content).toContain('无法连接 Ollama')
  })
})

describe('sendMessageStream', () => {
  it('真实 SSE：累积 delta、跳过 [DONE] 与坏块', async () => {
    const sse = [
      'data: {"choices":[{"delta":{"content":"你"}}]}',
      'data: {"choices":[{"delta":{"content":"好"}}]}',
      'data: not-json{',
      'data: [DONE]',
      '',
    ].join('\n')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(sse, { status: 200 })))
    const { result, sessionId } = await mountWithSession()

    const chunks: string[] = []
    let res!: Awaited<ReturnType<typeof result.current.sendMessageStream>>
    await act(async () => {
      res = await result.current.sendMessageStream(model(), 'hi', sessionId, (c) => chunks.push(c))
    })

    expect(chunks.join('')).toBe('你好')
    expect(res.content).toBe('你好')
    expect(result.current.streaming).toBe(false)
    expect(result.current.streamingContent).toBe('')
  })

  it('Ollama SSE 走 message.content 字段', async () => {
    const sse = 'data: {"message":{"content":"本"}}\ndata: {"message":{"content":"地"}}\n'
    vi.stubGlobal('fetch', vi.fn(async () => new Response(sse, { status: 200 })))
    const { result, sessionId } = await mountWithSession()

    let res!: Awaited<ReturnType<typeof result.current.sendMessageStream>>
    await act(async () => {
      res = await result.current.sendMessageStream(
        model({ providerId: 'ollama', providerLabel: 'Ollama', baseUrl: 'http://localhost:11434', apiKey: '' }),
        'hi',
        sessionId,
      )
    })
    expect(res.content).toBe('本地')
  })

  it('流式 HTTP 失败 → 友好错误并复位流式状态', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500, statusText: 'Server Error' })))
    const { result, sessionId } = await mountWithSession()

    let res!: Awaited<ReturnType<typeof result.current.sendMessageStream>>
    await act(async () => {
      res = await result.current.sendMessageStream(model(), 'hi', sessionId)
    })
    expect(res.finishReason).toBe('error')
    expect(res.content).toContain('服务端错误')
    expect(result.current.streaming).toBe(false)
  })

  it('Mock 流式逐字回调并在结束时复位', async () => {
    vi.useFakeTimers()
    const { result, sessionId } = await mountWithSession()
    let received = 0

    let res!: Awaited<ReturnType<typeof result.current.sendMessageStream>>
    await act(async () => {
      const p = result.current.sendMessageStream(model({ apiKey: '' }), '你好', sessionId, () => {
        received++
      })
      await vi.advanceTimersByTimeAsync(20000)
      res = await p
    })
    expect(received).toBeGreaterThan(0)
    expect(res.content.length).toBeGreaterThan(0)
    expect(result.current.streaming).toBe(false)
  })
})

describe('abort / testConnection / resetStats', () => {
  it('abort 清除流式状态', () => {
    const { result } = renderHook(() => useBigModelSDK())
    act(() => result.current.abort())
    expect(result.current.streaming).toBe(false)
    expect(result.current.streamingContent).toBe('')
  })

  it('testConnection：无 key 非 ollama 走 Mock 成功', async () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useBigModelSDK())
    let r!: { success: boolean }
    await act(async () => {
      const p = result.current.testConnection(model({ apiKey: '' }))
      await vi.advanceTimersByTimeAsync(700)
      r = await p
    })
    expect(r.success).toBe(true)
  })

  it('testConnection：ollama 走 tags 探针', async () => {
    const spy = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', spy)
    const { result } = renderHook(() => useBigModelSDK())
    let r!: { success: boolean }
    await act(async () => {
      r = await result.current.testConnection(
        model({ providerId: 'ollama', providerLabel: 'Ollama', baseUrl: 'http://localhost:11434', apiKey: '' }),
      )
    })
    expect(r.success).toBe(true)
    expect(String((spy.mock.calls[0] as unknown[])[0])).toMatch(/tags$/)
  })

  it('testConnection：OpenAI 兼容失败返回错误摘要', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x'.repeat(500), { status: 429, statusText: 'Too Many' })))
    const { result } = renderHook(() => useBigModelSDK())
    let r!: { success: boolean; error?: string }
    await act(async () => {
      r = await result.current.testConnection(model())
    })
    expect(r.success).toBe(false)
    expect(r.error).toContain('请求过频')
  })

  it('resetStats 归零并落 store', async () => {
    const { result } = renderHook(() => useBigModelSDK())
    act(() => result.current.resetStats())
    expect(result.current.usageStats.totalRequests).toBe(0)
    expect(useSDKSessionSlice.getState().usageStats.totalRequests).toBe(0)
  })
})
