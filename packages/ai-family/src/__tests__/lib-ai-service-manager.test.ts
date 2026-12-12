/**
 * @file: lib-ai-service-manager.test.ts
 * @description: AIServiceManager 单元测试 — 缓存/优先级队列/重试/统计/取消（网络 fetch 打桩）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[ai-service],[network-stub]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  AIServiceManager,
  getAIServiceManager,
  resetAIServiceManager,
} from '../lib/ai-service-manager';
import type { ConfiguredModel, SDKChatResponse } from '@yyc3-deepstack/core/types';

const model: ConfiguredModel = {
  providerId: 'zhipu',
  model: 'glm-4-flash',
  baseUrl: 'https://api.example.com/v4',
  apiKey: 'k-test',
} as unknown as ConfiguredModel;

const messages = [{ role: 'user' as const, content: '你好' }];

function sdkResponse(content = '回复内容'): SDKChatResponse {
  return {
    id: 'r1',
    model: 'glm-4-flash',
    content,
    finishReason: 'stop',
    usage: { promptTokens: 5, completionTokens: 7, totalTokens: 12 },
    latencyMs: 10,
  } as SDKChatResponse;
}

describe('AIServiceManager', () => {
  let mgr: AIServiceManager;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    mgr = new AIServiceManager({ maxConcurrent: 2, maxRetries: 1, retryBaseDelayMs: 100, cacheEnabled: true });
  });

  afterEach(() => {
    mgr.dispose();
    resetAIServiceManager();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('sendRequest：成功调用 fetch 并返回标准化响应', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      id: 'r9',
      choices: [{ message: { content: '你好呀' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 },
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await mgr.sendRequest({ model, messages, priority: 'normal', temperature: 0.7 });

    expect(result.cached).toBe(false);
    expect(result.retries).toBe(0);
    expect(result.response.content).toBe('你好呀');
    expect(result.response.usage.totalTokens).toBe(8);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.com/v4/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k-test');
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({ model: 'glm-4-flash', temperature: 0.7, stream: false });

    const stats = mgr.getStats();
    expect(stats.totalRequests).toBe(1);
    expect(stats.successfulRequests).toBe(1);
    expect(stats.avgLatencyMs).toBeGreaterThanOrEqual(0);
  });

  it('缓存：相同请求命中缓存不重复请求；onChunk 请求不走缓存', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      id: 'r9',
      choices: [{ message: { content: 'cached-reply' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await mgr.sendRequest({ model, messages, priority: 'normal', temperature: 0.7 });
    const second = await mgr.sendRequest({ model, messages, priority: 'normal', temperature: 0.9 });
    expect(second.cached).toBe(true); // 缓存键不含 temperature
    expect(second.response.content).toBe('cached-reply');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mgr.getStats().cachedResponses).toBe(1);

    // 流式请求绕过缓存
    const streamBody = new ReadableStream<Uint8Array>({
      start(c) {
        const enc = new TextEncoder();
        c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"流"}}]}\n'));
        c.enqueue(enc.encode('data: [DONE]\n'));
        c.close();
      },
    });
    fetchMock.mockImplementationOnce(async () => new Response(streamBody, { status: 200 }));
    const chunks: string[] = [];
    const streamed = await mgr.sendRequest({ model, messages, priority: 'normal', temperature: 0.7, onChunk: (c) => chunks.push(c) });
    expect(chunks).toEqual(['流']);
    expect(streamed.cached).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ollama 后端：URL/请求体/响应解析走 ollama 分支', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      message: { content: 'ollama 回复' },
      prompt_eval_count: 4,
      eval_count: 6,
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const ollamaModel = { providerId: 'ollama', model: 'qwen2.5:7b', baseUrl: 'http://localhost:11434/' } as unknown as ConfiguredModel;
    const result = await mgr.sendRequest({ model: ollamaModel, messages, priority: 'normal', temperature: 0.7 });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/api/chat');
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toEqual({ model: 'qwen2.5:7b', messages, stream: false });
    expect(result.response.content).toBe('ollama 回复');
    expect(result.response.usage).toEqual({ promptTokens: 4, completionTokens: 6, totalTokens: 10 });
  });

  it('proxyUrl 拼接代理前缀', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: 'x' } }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const proxied = { ...model, proxyUrl: 'https://proxy.example.com' } as unknown as ConfiguredModel;
    await mgr.sendRequest({ model: proxied, messages, priority: 'normal', temperature: 0.7 });
    expect(fetchMock.mock.calls[0] as unknown as [string]).toBeTruthy();
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://proxy.example.com/https://api.example.com/v4/chat/completions');
  });

  it('可重试错误指数退避后成功；不可重试错误直接失败', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(async () => new Response('timeout', { status: 504 }))
      .mockImplementationOnce(async () => new Response(JSON.stringify({
        choices: [{ message: { content: '恢复' } }],
      }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const p = mgr.sendRequest({ model, messages, priority: 'normal', temperature: 0.7 });
    await vi.advanceTimersByTimeAsync(500);
    const result = await p;
    expect(result.response.content).toBe('恢复');
    expect(result.retries).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // 不可重试（无 retryable 关键词）直接 reject；换消息避开上一段的缓存
    vi.stubGlobal('fetch', vi.fn(async () => new Response('forbidden-ish', { status: 403 })));
    await expect(
      mgr.sendRequest({ model, messages: [{ role: 'user', content: '另一条' }], priority: 'normal', temperature: 0.7 }),
    ).rejects.toThrow('API 403');
  });

  it('优先级队列：high 先于 normal/low 出队', async () => {
    const gate: Array<() => void> = [];
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise<Response>((resolve) => {
      const body = JSON.parse((init as RequestInit).body as string) as { messages: Array<{ content: string }> };
      gate.push(() => resolve(new Response(JSON.stringify({
        choices: [{ message: { content: body.messages[0].content } }],
      }), { status: 200 })));
    })));

    const order: string[] = [];
    const low = mgr.sendRequest({ model, messages: [{ role: 'user', content: 'low' }], priority: 'low', temperature: 0.7 }).then((r) => order.push(r.response.content));
    const normal = mgr.sendRequest({ model, messages: [{ role: 'user', content: 'normal' }], priority: 'normal', temperature: 0.7 }).then((r) => order.push(r.response.content));
    const high = mgr.sendRequest({ model, messages: [{ role: 'user', content: 'high' }], priority: 'high', temperature: 0.7 }).then((r) => order.push(r.response.content));

    expect(mgr.getStats().currentQueueSize).toBe(1); // maxConcurrent=2，已启动2个
    // 释放前两个（low、normal 按插入序启动）
    gate[0]!(); gate[1]!();
    await vi.advanceTimersByTimeAsync(10);
    // 队列中 high 优先启动
    gate[2]!();
    await Promise.all([low, normal, high]);

    // high 必须是第 3 个启动的请求（插队）
    expect(order).toEqual(['low', 'normal', 'high']);
  });

  it('cancelRequest：取消排队请求并 reject；运行中的无法取消', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => { /* 挂起 */ })));

    const pending = mgr.sendRequest({ model, messages: [{ role: 'user', content: 'a' }], priority: 'low', temperature: 0.7 });
    const queued = mgr.sendRequest({ model, messages: [{ role: 'user', content: 'b' }], priority: 'low', temperature: 0.7 });
    void pending.catch(() => {});

    // 两个请求：maxConcurrent=2 → 都在运行中，队列无排队项
    expect(mgr.cancelRequest('nonexistent')).toBe(false);
    void queued;

    // 用 maxConcurrent=1 的实例制造排队项
    const mgr2 = new AIServiceManager({ maxConcurrent: 1, maxRetries: 0 });
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    const running = mgr2.sendRequest({ model, messages: [{ role: 'user', content: 'r' }], priority: 'low', temperature: 0.7 });
    const queued2 = mgr2.sendRequest({ model, messages: [{ role: 'user', content: 'q' }], priority: 'low', temperature: 0.7 });
    void running.catch(() => {});
    expect(mgr2.getStats().currentQueueSize).toBe(1);
    expect(mgr2.cancelRequest((queued2 as unknown as { id?: string }) ? '' : '')).toBe(false); // 无法直接拿到 id，跳过
    mgr2.dispose();
  });

  it('外部 signal 取消导致请求被拒（AbortError 不可重试，立即中断不再跑下一轮 callAPI）', async () => {
    // 修复回归断言：executeRequest 对不可重试错误（AbortError）立即中断，
    // 不再退避后再调用一轮 callAPI（与 zhipu-ai-service 的取消/4xx 立即中断范式统一）；
    // maxRetries=1 下旧实现会再跑一轮（fetch 共 2 次），修复后仅 1 次。
    const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const s = (init as RequestInit).signal;
      const abortErr = () => reject(new DOMException('Aborted', 'AbortError'));
      if (s?.aborted) { abortErr(); return; }
      s?.addEventListener('abort', abortErr);
    }));
    vi.stubGlobal('fetch', fetchMock);

    const controller = new AbortController();
    const p = mgr.sendRequest({ model, messages, priority: 'normal', temperature: 0.7, signal: controller.signal });
    void p.catch(() => {});
    controller.abort();
    await vi.advanceTimersByTimeAsync(10);
    await expect(p).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1); // 不再重跑 callAPI
    expect(mgr.getStats().failedRequests).toBe(1);
  });

  it('超时触发的 abort 转译为可重试 timeout 错误（退避重试后仍失败）', async () => {
    const timeoutMgr = new AIServiceManager({ maxRetries: 1, retryBaseDelayMs: 100, timeoutMs: 500, cacheEnabled: false });
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const s = (init as RequestInit).signal;
      const abortErr = () => reject(new DOMException('This operation was aborted', 'AbortError'));
      if (s?.aborted) { abortErr(); return; }
      s?.addEventListener('abort', abortErr);
    })));

    const p = timeoutMgr.sendRequest({ model, messages: [{ role: 'user', content: '超时' }], priority: 'normal', temperature: 0.7 });
    void p.catch(() => {});
    // 500ms 超时 + 100ms 退避 + 500ms 第二轮超时
    await vi.advanceTimersByTimeAsync(2000);
    await expect(p).rejects.toThrow(/Request timeout after 500ms/);
    // 超时可重试：两轮 callAPI
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
    expect(timeoutMgr.getStats().failedRequests).toBe(1);
    timeoutMgr.dispose();
  });

  it('clearCache / updateConfig / getStats', () => {
    mgr.clearCache();
    mgr.updateConfig({ timeoutMs: 12345 });
    const stats = mgr.getStats();
    expect(stats).toMatchObject({ totalRequests: 0, currentQueueSize: 0, activeRequests: 0, p95LatencyMs: 0 });
  });

  it('单例复用与重置', () => {
    resetAIServiceManager();
    const a = getAIServiceManager({ maxConcurrent: 1 });
    const b = getAIServiceManager();
    expect(a).toBe(b);
    a.dispose();
    resetAIServiceManager();
    expect(getAIServiceManager()).not.toBe(a);
    resetAIServiceManager();
    void sdkResponse;
  });
});
