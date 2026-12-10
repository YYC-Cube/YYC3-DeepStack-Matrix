/**
 * @file: yyc3-core-batch5.test.ts
 * @description: yyc3-core 批次 5 — AgentCollaboration 五策略/消息队列/会话统计 + MCP Stdio/HTTP 传输
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [yyc3-core],[ai-family],[collaboration],[mcp],[coverage]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentCollaboration } from '../lib/yyc3-core/ai-family/agent-collaboration'
import type { BaseAgent } from '../lib/yyc3-core/ai-family/base-agent'
import { StdioTransport, HTTPTransport } from '../lib/yyc3-core/mcp/transport'
import type { AgentRole, CollaborationTask, TaskContext, TaskResult } from '../lib/yyc3-core/ai-family/types'
import type { MCPMessage } from '../lib/yyc3-core/mcp/types'

const CTX = {} as TaskContext

function taskResult(overrides: Partial<TaskResult> = {}): TaskResult {
  return { success: true, data: { ok: true }, duration: 1, ...overrides } as TaskResult
}

function fakeAgent(result: TaskResult = taskResult(), capability = 0.8): BaseAgent {
  return {
    execute: vi.fn(async () => result),
    estimateCapability: vi.fn(async () => ({ score: capability })),
  } as unknown as BaseAgent
}

function collabTask(overrides: Partial<CollaborationTask> = {}): CollaborationTask {
  return {
    id: 'ct-1',
    mode: 'sequential',
    agents: ['coder', 'quality'],
    participants: ['coder', 'quality'],
    leader: 'coder',
    tasks: [],
    ...overrides,
  } as CollaborationTask
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AgentCollaboration 会话与消息', () => {
  it('registerAgent 初始化队列；createSession 建立会话并广播', () => {
    const collab = new AgentCollaboration({ maxConcurrentSessions: 2 })
    const events: string[] = []
    collab.on('session_started', (e) => events.push(e.sessionId))

    collab.registerAgent('coder', fakeAgent())
    const session = collab.createSession(['coder', 'quality'], 'coder', collabTask())
    expect(session.status).toBe('active')
    expect(session.messages).toEqual([])
    expect(events).toContain(session.id)
    expect(collab.getSession(session.id)?.id).toBe(session.id)
    expect(collab.getActiveSessions()).toHaveLength(1)
  })

  it('sendMessage：单收/多收入队、会话记录、事件；未知收件人忽略', async () => {
    const collab = new AgentCollaboration()
    collab.registerAgent('coder', fakeAgent())
    collab.registerAgent('quality', fakeAgent())
    const session = collab.createSession(['coder', 'quality'], 'coder', collabTask())
    const sent: string[] = []
    collab.on('message_sent', (e) => sent.push(String(e.message.id)))

    await collab.sendMessage({
      id: 'm1', type: 'request', from: 'coder', to: ['quality'], content: {}, priority: 'high',
      timestamp: new Date(), requiresResponse: false,
    })
    expect(session.messages).toHaveLength(1)
    expect(sent).toContain('m1')

    const received = collab.receiveMessage('quality')
    expect(received?.id).toBe('m1')
    expect(collab.receiveMessage('quality')).toBeUndefined()

    await collab.sendMessage({
      id: 'm2', type: 'broadcast', from: 'coder', to: 'coder', content: {}, priority: 'low',
      timestamp: new Date(), requiresResponse: false,
    })
    expect(collab.receiveMessage('coder')?.id).toBe('m2')
  })

  it('requiresResponse：收到同 id 响应后 resolve', async () => {
    const collab = new AgentCollaboration({ messageTimeout: 5000 })
    collab.registerAgent('coder', fakeAgent())
    const pending = collab.sendMessage({
      id: 'm-wait', type: 'request', from: 'coder', to: 'coder', content: {}, priority: 'high',
      timestamp: new Date(), requiresResponse: true,
    })
    collab.receiveMessage('coder')
    await expect(pending).resolves.toBeUndefined()
  })

  it('requiresResponse：超时 reject', async () => {
    vi.useFakeTimers()
    const collab = new AgentCollaboration({ messageTimeout: 50 })
    collab.registerAgent('coder', fakeAgent())
    const pending = collab.sendMessage({
      id: 'm-timeout', type: 'request', from: 'coder', to: 'coder', content: {}, priority: 'high',
      timestamp: new Date(), requiresResponse: true,
    })
    const assertion = expect(pending).rejects.toThrow('消息响应超时')
    await vi.advanceTimersByTimeAsync(100)
    await assertion
  })

  it('getStats 汇总会话/消息/参与度', () => {
    const collab = new AgentCollaboration()
    collab.registerAgent('coder', fakeAgent())
    const s1 = collab.createSession(['coder', 'quality'], 'coder', collabTask())
    collab.createSession(['coder'], 'coder', collabTask({ id: 'ct-2' }))
    s1.messages.push({
      id: 'm', type: 'request', from: 'coder', to: 'quality', content: {}, priority: 'low',
      timestamp: new Date(), requiresResponse: false,
    })

    const stats = collab.getStats()
    expect(stats.totalSessions).toBe(2)
    expect(stats.activeSessions).toBe(2)
    expect(stats.totalMessages).toBe(1)
    expect(stats.agentParticipation.get('coder')).toBe(2)
  })
})

describe('AgentCollaboration 五种协同策略', () => {
  it('sequential：按参与者顺序执行，缺注册者跳过，子任务按 participant 分发', async () => {
    const collab = new AgentCollaboration()
    const coder = fakeAgent()
    collab.registerAgent('coder', coder)
    vi.spyOn(collab as unknown as { sendMessage: () => Promise<void> }, 'sendMessage').mockResolvedValue(undefined)

    const results = await collab.collaborate(
      collabTask({ participants: ['coder', 'ghost' as AgentRole], subtasks: undefined }),
      'sequential',
      CTX,
    )
    expect(results).toHaveLength(1)
    expect(coder.execute).toHaveBeenCalled()
  })

  it('parallel：并发执行全部已注册参与者', async () => {
    const collab = new AgentCollaboration()
    const coder = fakeAgent()
    const quality = fakeAgent()
    collab.registerAgent('coder', coder)
    collab.registerAgent('quality', quality)

    const results = await collab.collaborate(collabTask(), 'parallel', CTX)
    expect(results).toHaveLength(2)
    expect(coder.execute).toHaveBeenCalled()
    expect(quality.execute).toHaveBeenCalled()
  })

  it('hierarchical：缺 leader 失败；leader 无 assignments 直接返回；有 assignments 追加子结果', async () => {
    const missing = new AgentCollaboration()
    missing.registerAgent('coder', fakeAgent())
    const r1 = await missing.collaborate(collabTask({ leader: 'quality', participants: ['coder'] }), 'hierarchical', CTX)
    expect(r1[0].error).toContain('领导者Agent不存在')

    const noPlan = new AgentCollaboration()
    noPlan.registerAgent('coder', fakeAgent(taskResult({ data: {} })))
    const r2 = await noPlan.collaborate(collabTask({ leader: 'coder', participants: ['coder'] }), 'hierarchical', CTX)
    expect(r2).toHaveLength(1)

    const withPlan = new AgentCollaboration()
    withPlan.registerAgent('coder', fakeAgent(taskResult({ data: { assignments: [{ to: 'quality' }] } })))
    withPlan.registerAgent('quality', fakeAgent())
    const r3 = await withPlan.collaborate(collabTask({ leader: 'coder', participants: ['coder', 'quality'] }), 'hierarchical', CTX)
    expect(r3.length).toBeGreaterThanOrEqual(3)
  })

  it('consensus：按 decision 投票，多数结果写入每条 data；无 decision 时为 null', async () => {
    const collab = new AgentCollaboration()
    collab.registerAgent('coder', fakeAgent(taskResult({ data: { decision: 'A' } })))
    collab.registerAgent('quality', fakeAgent(taskResult({ data: { decision: 'A' } })))
    const majority = await collab.collaborate(collabTask(), 'consensus', CTX)
    expect((majority[0].data as { consensus: string }).consensus).toBe('A')
    expect((majority[0].data as { votes: number }).votes).toBe(2)

    const none = new AgentCollaboration()
    none.registerAgent('coder', fakeAgent(taskResult({ data: { other: 1 } })))
    const noDecision = await none.collaborate(collabTask({ participants: ['coder'], agents: ['coder'], leader: 'coder' }), 'consensus', CTX)
    expect((noDecision[0].data as { consensus: unknown }).consensus).toBeNull()
    expect((noDecision[0].data as { votes: number }).votes).toBe(0)
  })

  it('auction：按能力分选胜者并执行；无竞标者失败', async () => {
    const collab = new AgentCollaboration()
    collab.registerAgent('coder', fakeAgent(taskResult(), 0.6))
    collab.registerAgent('quality', fakeAgent(taskResult(), 0.9))
    const auction = await collab.collaborate(collabTask({ leader: 'coder' }), 'auction', CTX)
    expect(auction).toHaveLength(1)
    expect((auction[0].data as { auctionWinner: string }).auctionWinner).toBe('quality')
    expect((auction[0].data as { bidScore: number }).bidScore).toBe(0.9)

    const empty = new AgentCollaboration()
    const none = await empty.collaborate(collabTask({ participants: ['coder'], agents: ['coder'], leader: 'coder' }), 'auction', CTX)
    expect(none[0].error).toContain('没有Agent竞标')
  })

  it('未知策略回落 parallel；执行抛错 → failed 单结果', async () => {
    const collab = new AgentCollaboration()
    collab.registerAgent('coder', fakeAgent())
    const fallback = await collab.collaborate(collabTask({ participants: ['coder'], agents: ['coder'], leader: 'coder' }), 'unknown' as never, CTX)
    expect(fallback).toHaveLength(1)

    const broken = new AgentCollaboration()
    broken.registerAgent('coder', {
      execute: async () => {
        throw new Error('agent boom')
      },
    } as unknown as BaseAgent)
    const failed = await broken.collaborate(collabTask({ participants: ['coder'], agents: ['coder'], leader: 'coder' }), 'parallel', CTX)
    expect(failed[0].success).toBe(false)
    expect(failed[0].error).toContain('agent boom')
  })

  it('会话完成事件携带聚合结果', async () => {
    const collab = new AgentCollaboration()
    collab.registerAgent('coder', fakeAgent())
    const completed: string[] = []
    collab.on('session_completed', (e) => completed.push(e.result.agentId || 'none'))
    await collab.collaborate(collabTask({ participants: ['coder'], agents: ['coder'], leader: 'coder' }), 'parallel', CTX)
    expect(completed).toContain('meta-oracle')
  })
})

function mcpMessage(overrides: Partial<MCPMessage> = {}): MCPMessage {
  return { jsonrpc: '2.0', id: '1', method: 'ping', ...overrides } as MCPMessage
}

describe('MCP StdioTransport', () => {
  it('浏览器环境 connect 抛错；未连接 send 抛错；close 幂等', async () => {
    const transport = new StdioTransport({ command: 'node' })
    await expect(transport.connect()).rejects.toThrow('仅在 Node.js 环境中可用')
    await expect(transport.send(mcpMessage())).rejects.toThrow('传输未连接')
    await expect(transport.close()).resolves.toBeUndefined()
    expect(transport.connected).toBe(false)
  })

  it('onMessage 注册不抛错', () => {
    const transport = new StdioTransport({ command: 'node', args: ['-v'] })
    expect(() => transport.onMessage(() => {})).not.toThrow()
  })
})

class FakeWebSocket {
  static OPEN = 1
  static CLOSED = 3
  static instances: FakeWebSocket[] = []
  readyState = FakeWebSocket.OPEN
  onopen: ((e?: unknown) => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  send = vi.fn()
  close = vi.fn()
  constructor(public url: string, public mode: 'ok' | 'fail' = 'ok') {
    FakeWebSocket.instances.push(this)
  }
}

describe('MCP HTTPTransport', () => {
  it('WebSocket 成功：connect 置 connected，send 走 ws', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', class extends FakeWebSocket {
      constructor(url: string) {
        super(url, 'ok')
        this.readyState = 0
        setTimeout(() => {
          this.readyState = FakeWebSocket.OPEN
          this.onopen?.()
        }, 0)
      }
    })

    const transport = new HTTPTransport({ url: 'http://mcp.example/v1' })
    const pending = transport.connect()
    await vi.advanceTimersByTimeAsync(10)
    await pending
    expect(transport.connected).toBe(true)

    await transport.send(mcpMessage())
    const ws = FakeWebSocket.instances.at(-1)!
    expect(ws.send).toHaveBeenCalled()

    ws.onmessage?.({ data: JSON.stringify({ jsonrpc: '2.0', id: '2', result: 'pong' }) })
    ws.onclose?.()
    expect(transport.connected).toBe(false)
    await transport.close()
  })

  it('WebSocket 失败：connect 降级为 connected，send 走 HTTP 回退', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', class extends FakeWebSocket {
      constructor(url: string) {
        super(url, 'fail')
        this.readyState = 0
        setTimeout(() => this.onerror?.(new Error('refused')), 0)
      }
    })
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: '1', result: 'ok' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)

    const transport = new HTTPTransport({ url: 'http://mcp.example/v1', headers: { 'X-Token': 't' } })
    const pending = transport.connect()
    await vi.advanceTimersByTimeAsync(10)
    await pending
    expect(transport.connected).toBe(true)

    const handler = vi.fn()
    transport.onMessage(handler)
    await transport.send(mcpMessage())
    expect(fetchSpy).toHaveBeenCalled()
    expect(handler).toHaveBeenCalled()
  })

  it('HTTP 回退非 2xx 抛错；未连接 send 抛错；坏 JSON 消息忽略', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', class extends FakeWebSocket {
      constructor(url: string) {
        super(url, 'fail')
        this.readyState = 0
        setTimeout(() => this.onerror?.(new Error('refused')), 0)
      }
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))

    const transport = new HTTPTransport({ url: 'http://mcp.example/v1' })
    await expect(transport.send(mcpMessage())).rejects.toThrow('传输未连接')

    const pending = transport.connect()
    await vi.advanceTimersByTimeAsync(10)
    await pending
    await expect(transport.send(mcpMessage())).rejects.toThrow('HTTP 请求失败: 500')

    const ws = FakeWebSocket.instances.at(-1)!
    expect(() => ws.onmessage?.({ data: 'not-json{' })).not.toThrow()
  })

  it('close 关闭 WebSocket 并复位连接态', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', class extends FakeWebSocket {
      constructor(url: string) {
        super(url, 'ok')
        setTimeout(() => this.onopen?.(), 0)
      }
    })
    const transport = new HTTPTransport({ url: 'http://mcp.example/v1' })
    const pending = transport.connect()
    await vi.advanceTimersByTimeAsync(10)
    await pending
    await transport.close()
    expect(transport.connected).toBe(false)
    expect(FakeWebSocket.instances.at(-1)?.close).toHaveBeenCalled()
  })
})
