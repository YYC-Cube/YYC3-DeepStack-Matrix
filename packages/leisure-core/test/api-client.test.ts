/**
 * @file: api-client.test.ts
 * @description: LeisureApiClient 契约测试 — FetchTransport(fetch mock)、幂等键三分支、全命名空间方法路径契约
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [api-client],[transport],[contract],[unit]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FetchTransport,
  LeisureApiClient,
  newIdempotencyKey,
  type Transport,
  type TransportRequest,
} from '../src/api-client.js';
import { LeisureError } from '../src/errors.js';

/* ─────────────── FetchTransport ─────────────── */

function mockFetchResponse(
  body: unknown,
  opts: { status?: number; jsonThrows?: boolean } = {},
) {
  const status = opts.status ?? 200;
  return vi.fn().mockResolvedValue({
    status,
    json: opts.jsonThrows
      ? () => Promise.reject(new Error('bad json'))
      : () => Promise.resolve(body),
  });
}

describe('FetchTransport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('成功信封 → 返回 data，且 URL/头正确', async () => {
    const fetchMock = mockFetchResponse({ code: 0, data: { ok: true } });
    vi.stubGlobal('fetch', fetchMock);
    const t = new FetchTransport({ baseUrl: 'http://h:1/api/v1/', getToken: () => 'tk-1' });
    const out = await t.request<{ ok: boolean }>({ method: 'GET', path: '/me' });
    expect(out).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://h:1/api/v1/me');
    expect(init.method).toBe('GET');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer tk-1');
    expect(headers['Content-Type']).toBe('application/json');
    expect(init.body).toBeUndefined();
  });

  it('query 只序列化非 undefined 值', async () => {
    const fetchMock = mockFetchResponse({ code: 0, data: null });
    vi.stubGlobal('fetch', fetchMock);
    const t = new FetchTransport({ baseUrl: 'http://h', getToken: () => undefined });
    await t.request({
      method: 'GET',
      path: '/list',
      query: { a: 'x', b: 2, c: true, d: undefined },
    });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('http://h/list?a=x&b=2&c=true');
  });

  it('body 与幂等键头透传', async () => {
    const fetchMock = mockFetchResponse({ code: 0, data: { id: 1 } });
    vi.stubGlobal('fetch', fetchMock);
    const t = new FetchTransport({ baseUrl: 'http://h' });
    await t.request({ method: 'POST', path: '/x', body: { a: 1 }, idempotencyKey: 'idem-9' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(JSON.stringify({ a: 1 }));
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('idem-9');
  });

  it('显式 headers 覆盖默认', async () => {
    const fetchMock = mockFetchResponse({ code: 0, data: null });
    vi.stubGlobal('fetch', fetchMock);
    const t = new FetchTransport({ baseUrl: 'http://h' });
    await t.request({ method: 'GET', path: '/x', headers: { 'X-Trace': 'abc' } });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['X-Trace']).toBe('abc');
  });

  it('业务错误码 → 抛 LeisureError（携带 code/msg/detail）', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchResponse({ code: 40001, msg: '未登录', data: { x: 1 } }),
    );
    const t = new FetchTransport({ baseUrl: 'http://h' });
    await expect(t.request({ method: 'GET', path: '/me' })).rejects.toMatchObject({
      name: 'LeisureError',
      code: 40001,
      message: '未登录',
      detail: { code: 40001, msg: '未登录', data: { x: 1 } },
    });
  });

  it('错误码缺 msg → 回落 error 文案', async () => {
    vi.stubGlobal('fetch', mockFetchResponse({ code: 50001 }));
    const t = new FetchTransport({ baseUrl: 'http://h' });
    await expect(t.request({ method: 'GET', path: '/x' })).rejects.toMatchObject({
      message: 'error',
    });
  });

  it('响应非 JSON → 抛 LeisureError(HTTP status)', async () => {
    vi.stubGlobal('fetch', mockFetchResponse(null, { status: 502, jsonThrows: true }));
    const t = new FetchTransport({ baseUrl: 'http://h' });
    await expect(t.request({ method: 'GET', path: '/x' })).rejects.toMatchObject({
      code: 502,
      message: 'HTTP 502',
    });
  });

  it('超时 → AbortSignal 触发 abort', async () => {
    vi.useFakeTimers();
    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      capturedSignal = init.signal as AbortSignal;
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const t = new FetchTransport({ baseUrl: 'http://h', timeoutMs: 50 });
    const p = t.request({ method: 'GET', path: '/slow' });
    // 先挂断言再推时钟：避免 rejection 先于 handler 附加触发 unhandled rejection
    const assertion = expect(p).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(60);
    await assertion;
    expect(capturedSignal?.aborted).toBe(true);
  });

  it('请求级 timeoutMs 覆盖构造默认', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const t = new FetchTransport({ baseUrl: 'http://h', timeoutMs: 10_000 });
    const p = t.request({ method: 'GET', path: '/slow', timeoutMs: 20 });
    const assertion = expect(p).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(25);
    await assertion;
  });
});

/* ─────────────── 幂等键 ─────────────── */

describe('newIdempotencyKey', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('优先 crypto.randomUUID', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-fixed' });
    expect(newIdempotencyKey()).toBe('uuid-fixed');
  });

  it('无 randomUUID 时用 getRandomValues 生成 32 位十六进制', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: <T extends Uint8Array>(buf: T): T => {
        buf.fill(0xab);
        return buf;
      },
    });
    const key = newIdempotencyKey();
    expect(key).toHaveLength(32);
    expect(key).toBe('ab'.repeat(16));
  });

  it('crypto 完全缺失 → 时间戳+序号兜底且单调', () => {
    vi.stubGlobal('crypto', undefined);
    const a = newIdempotencyKey();
    const b = newIdempotencyKey();
    expect(a).toMatch(/^idem-\d+-\d+$/);
    expect(a).not.toBe(b);
  });
});

/* ─────────────── 客户端全命名空间契约 ─────────────── */

class RecordingTransport implements Transport {
  calls: TransportRequest[] = [];
  async request<T>(req: TransportRequest): Promise<T> {
    this.calls.push(req);
    return {} as T;
  }
}

/** 通用深代理：任意属性访问返回自身，原始转换给 1 —— 用于批量触发路径拼接分支 */
function deepArg(): unknown {
  const proxy: unknown = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === Symbol.toPrimitive) return () => 1;
        if (prop === Symbol.iterator) return function* () {};
        if (prop === 'map') return () => [];
        if (prop === 'length') return 0;
        if (prop === 'then') return undefined;
        return proxy;
      },
    },
  );
  return proxy;
}

function walkAndCall(obj: Record<string, unknown>, bag: Array<[string, (...a: unknown[]) => unknown]>) {
  for (const [k, v] of Object.entries(obj)) {
    // 跳过构造注入的传输与选项（非 API 方法面）
    if (k === 'transport' || k === 'opts') continue;
    if (typeof v === 'function') {
      bag.push([k, v as (...a: unknown[]) => unknown]);
    } else if (v !== null && typeof v === 'object') {
      walkAndCall(v as Record<string, unknown>, bag);
    }
  }
}

describe('LeisureApiClient 契约（假传输记录）', () => {
  let transport: RecordingTransport;
  let client: LeisureApiClient;

  beforeEach(() => {
    transport = new RecordingTransport();
    client = new LeisureApiClient(transport, {
      baseUrl: 'http://h',
      getToken: () => 'tk',
      cutTime: '08:00',
    });
  });

  it('全部命名空间方法可调用且产生一次传输请求', async () => {
    const methods: Array<[string, (...a: unknown[]) => unknown]> = [];
    walkAndCall(client as unknown as Record<string, unknown>, methods);
    expect(methods.length).toBeGreaterThan(40);

    for (const [, fn] of methods) {
      transport.calls.length = 0;
      await fn(deepArg());
      expect(transport.calls.length).toBe(1);
    }
  });

  it('GET 方法带 query，POST 自动生成幂等键', async () => {
    transport.calls.length = 0;
    await client.attendance.reports({ businessDate: '2026-12-04' });
    expect(transport.calls[0]).toMatchObject({
      method: 'GET',
      path: '/attendance/reports',
      query: { businessDate: '2026-12-04' },
    });

    transport.calls.length = 0;
    await client.sessions.start({ artistId: 7, roomId: 3 });
    expect(transport.calls[0]).toMatchObject({
      method: 'POST',
      path: '/sessions/start',
      body: { artistId: 7, roomId: 3 },
    });
    expect(transport.calls[0].idempotencyKey).toBeTruthy();
  });

  it('路径含 id 的方法正确拼接', async () => {
    transport.calls.length = 0;
    await client.sessions.finish({ sessionId: 42 });
    expect(transport.calls[0].path).toBe('/sessions/42/finish');

    transport.calls.length = 0;
    await client.fees.rules.remove(9);
    expect(transport.calls[0]).toMatchObject({ method: 'DELETE', path: '/stage-fee-rules/9' });
  });
});
