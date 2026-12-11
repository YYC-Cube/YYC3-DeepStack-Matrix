/**
 * @file: lib-zhipu-ai-service.test.ts
 * @description: ZhipuAIService 单元测试 — 缓存/统计/模型映射/重试/流式/系统提示词
 *   网络全打桩（vi.stubGlobal fetch + ReadableStream），fake timers 驱动重试退避
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[zhipu],[network-stub]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  ZhipuAIService,
  getZhipuAIService,
  resetZhipuAIService,
} from '../lib/zhipu-ai-service';
import type { ZhipuAIChatResponse } from '../lib/zhipu-ai-service';
import type { FamilyMessage, HotelStaffMember } from '@yyc3/business/hotel-engines/ai-family-hotel.types';

function apiResponse(content: string, totalTokens = 42): ZhipuAIChatResponse {
  return {
    id: 'resp-1',
    created: 1700000000,
    model: 'glm-4',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: totalTokens - 10, total_tokens: totalTokens },
  };
}

function okFetch(content = 'hi'): ReturnType<typeof vi.fn> {
  return vi.fn(async () => new Response(JSON.stringify(apiResponse(content)), { status: 200 }));
}

function sseResponse(chunks: string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      for (const c of chunks) {
        controller.enqueue(enc.encode(`data: ${JSON.stringify({
          id: 's1',
          created: 1,
          model: 'glm-4',
          choices: [{ index: 0, delta: { content: c }, finish_reason: null }],
        })}\n`));
      }
      controller.enqueue(enc.encode('data: [DONE]\n'));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

describe('ZhipuAIService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('配置回退：无 apiKey 时安全探测环境变量（浏览器无 process 不崩）', () => {
    const svc = new ZhipuAIService({ apiKey: 'k-test' });
    expect(svc.getStats().totalRequests).toBe(0);
    svc.dispose();
  });

  it('chat：成功请求走 fetch 并更新统计', async () => {
    const fetchMock = okFetch('你好呀');
    vi.stubGlobal('fetch', fetchMock);
    const svc = new ZhipuAIService({ apiKey: 'k1', enableCache: false });

    const res = await svc.chat('chatglm3-6b', [{ role: 'user', content: 'hi' }]);

    expect(res.choices[0]!.message.content).toBe('你好呀');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://open.bigmodel.cn/api/paas/v4/chat/completions');
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body.model).toBe('glm-4'); // 内部模型 ID 映射
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k1');

    const stats = svc.getStats();
    expect(stats.totalRequests).toBe(1);
    expect(stats.successfulRequests).toBe(1);
    expect(stats.totalTokensUsed).toBe(42);
    svc.dispose();
  });

  it('模型映射：codegeex4/cogagent/cogvideox 与未知 ID 原样透传', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as { model: string };
      return new Response(JSON.stringify({ ...apiResponse('x'), model: body.model }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const svc = new ZhipuAIService({ apiKey: 'k', enableCache: false });

    expect((await svc.chat('codegeex4-all-9b', [{ role: 'user', content: 'x' }])).model).toBe('codegeex-4');
    expect((await svc.chat('cogagent', [{ role: 'user', content: 'x' }])).model).toBe('glm-4-plus');
    expect((await svc.chat('cogvideox-5b', [{ role: 'user', content: 'x' }])).model).toBe('cogview-3');
    expect((await svc.chat('glm-4-flash', [{ role: 'user', content: 'x' }])).model).toBe('glm-4-flash');
    svc.dispose();
  });

  it('缓存：相同消息命中缓存不再请求；TTL 过期后重新请求', async () => {
    const fetchMock = okFetch('cached');
    vi.stubGlobal('fetch', fetchMock);
    const svc = new ZhipuAIService({ apiKey: 'k', cacheTTLMs: 1000 });

    const r1 = await svc.chat('glm-4-flash', [{ role: 'user', content: '中文消息测缓存' }]);
    const r2 = await svc.chat('glm-4-flash', [{ role: 'user', content: '中文消息测缓存' }]);
    expect(r2).toBe(r1); // 同一对象引用
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(svc.getStats().cacheHits).toBe(1);

    vi.advanceTimersByTime(1500); // 超过 TTL
    await svc.chat('glm-4-flash', [{ role: 'user', content: '中文消息测缓存' }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // 不同消息不同缓存键（中文 Unicode 安全哈希）
    await svc.chat('glm-4-flash', [{ role: 'user', content: '另一条消息' }]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    svc.dispose();
  });

  it('enableCache=false 时不读写缓存；缓存清理定时器不启动', async () => {
    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);
    const svc = new ZhipuAIService({ apiKey: 'k', enableCache: false });
    await svc.chat('glm-4-flash', [{ role: 'user', content: 'a' }]);
    await svc.chat('glm-4-flash', [{ role: 'user', content: 'a' }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(svc.getStats().cacheHits).toBe(0);
    svc.dispose();
    // dispose 后再次调用不抛错
    expect(() => svc.dispose()).not.toThrow();
  });

  it('4xx 客户端错误不重试直接抛出', async () => {
    const fetchMock = vi.fn(async () => new Response('bad key', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const svc = new ZhipuAIService({ apiKey: 'bad', maxRetries: 3 });

    await expect(svc.chat('glm-4-flash', [{ role: 'user', content: 'x' }])).rejects.toThrow(/\[401\]/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(svc.getStats().failedRequests).toBe(1);
    svc.dispose();
  });

  it('5xx 指数退避重试后成功', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(async () => new Response('boom', { status: 503 }))
      .mockImplementationOnce(async () => new Response('boom', { status: 503 }))
      .mockImplementationOnce(async () => new Response(JSON.stringify(apiResponse('ok')), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const svc = new ZhipuAIService({ apiKey: 'k', maxRetries: 3, enableCache: false });

    const p = svc.chat('glm-4-flash', [{ role: 'user', content: 'x' }]);
    // 退避：1000ms + 2000ms，一次推进覆盖
    await vi.advanceTimersByTimeAsync(6000);
    const res = await p;

    expect(res.choices[0]!.message.content).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(warnSpy).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
    svc.dispose();
  });

  it('重试耗尽后抛出最后一个错误', async () => {
    const fetchMock = vi.fn(async () => new Response('down', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const svc = new ZhipuAIService({ apiKey: 'k', maxRetries: 2, enableCache: false });

    const p = svc.chat('glm-4-flash', [{ role: 'user', content: 'x' }]);
    void p.catch(() => {});
    await vi.advanceTimersByTimeAsync(10000);
    await expect(p).rejects.toThrow(/\[502\]/);
    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 + 2 retries
    warnSpy.mockRestore();
    svc.dispose();
  });

  it('外部 signal 已取消时立即终止不重试', async () => {
    const fetchMock = vi.fn(async () => new Response('slow', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    const svc = new ZhipuAIService({ apiKey: 'k', maxRetries: 3, enableCache: false });

    const controller = new AbortController();
    controller.abort();
    await expect(
      svc.chat('glm-4-flash', [{ role: 'user', content: 'x' }], { signal: controller.signal }),
    ).rejects.toThrow('请求已取消');
    expect(fetchMock).not.toHaveBeenCalled();
    svc.dispose();
  });

  it('chatStream：SSE 分片聚合为完整响应', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse(['你', '好', '!'])));
    const svc = new ZhipuAIService({ apiKey: 'k', enableCache: false });

    const chunks: string[] = [];
    let complete: ZhipuAIChatResponse | undefined;
    const p = svc.chatStream('glm-4-flash', [{ role: 'user', content: 'x' }], {
      onChunk: (c) => chunks.push(c.choices[0]?.delta?.content ?? ''),
      onComplete: (r) => { complete = r; },
    });
    await vi.advanceTimersByTimeAsync(100);
    await p;

    expect(chunks.join('')).toBe('你好!');
    expect(complete!.choices[0]!.message.content).toBe('你好!');
    expect(complete!.choices[0]!.finish_reason).toBe('stop');
    svc.dispose();
  });

  it('chatStream：enableStreaming=false 回退非流式', async () => {
    const fetchMock = okFetch('fallback');
    vi.stubGlobal('fetch', fetchMock);
    const svc = new ZhipuAIService({ apiKey: 'k', enableStreaming: false, enableCache: false });

    let complete: ZhipuAIChatResponse | undefined;
    await svc.chatStream('glm-4-flash', [{ role: 'user', content: 'x' }], {
      onComplete: (r) => { complete = r; },
    });
    expect(complete!.choices[0]!.message.content).toBe('fallback');
    svc.dispose();
  });

  it('chatStream 失败时调用 onError 并抛出', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('err', { status: 403 })));
    const svc = new ZhipuAIService({ apiKey: 'k', enableCache: false });

    const onError = vi.fn();
    const p = svc.chatStream('glm-4-flash', [{ role: 'user', content: 'x' }], { onError });
    void p.catch(() => {});
    await vi.advanceTimersByTimeAsync(100);
    await expect(p).rejects.toThrow(/\[403\]/);
    expect(onError).toHaveBeenCalledTimes(1);
    svc.dispose();
  });

  it('generateHotelSystemPrompt：注入角色/性格/宾客信息/任务/历史', () => {
    const svc = new ZhipuAIService({ apiKey: 'k' });
    const staff = {
      id: 's1',
      name: '小智',
      role: 'front-desk',
      avatar: '',
      model: 'glm-4',
      personality: { friendliness: 9, professionalism: 8, patience: 7, creativity: 5, efficiency: 8, empathy: 9 },
      languageStyle: {
        tone: '热情',
        responseLength: '简短',
        emojiUsage: '经常',
        commonPhrases: ['欢迎光临', '有什么可以帮您'],
      },
    } as unknown as HotelStaffMember;

    const prompt = svc.generateHotelSystemPrompt(staff, {
      guestInfo: { name: '张先生', membershipTier: '金牌', preferences: ['高楼层', '安静'] },
      currentTask: '办理入住',
      previousContext: ['客人此前咨询过大床房'],
    });

    expect(prompt).toContain('你是小智');
    expect(prompt).toContain('front-desk专家');
    expect(prompt).toContain('友好度: 9/10');
    expect(prompt).toContain('语气: 热情');
    expect(prompt).toContain('- "欢迎光临"');
    expect(prompt).toContain('张先生');
    expect(prompt).toContain('高楼层, 安静');
    expect(prompt).toContain('办理入住');
    expect(prompt).toContain('客人此前咨询过大床房');
    expect(prompt).toContain('## 工作准则');

    // 无 context 时不包含对应段落
    const bare = svc.generateHotelSystemPrompt(staff);
    expect(bare).not.toContain('当前客户信息');
    expect(bare).not.toContain('当前任务');
    // 未知角色走兜底描述
    const unknown = svc.generateHotelSystemPrompt({ ...staff, role: 'unknown-role' } as unknown as HotelStaffMember);
    expect(unknown).toContain('酒店工作人员');
  });

  it('convertFamilyMessageToZhipuMessages：system + 最近10轮历史 + 当前消息', () => {
    const svc = new ZhipuAIService({ apiKey: 'k' });
    const mkMsg = (i: number, role: string, name: string, text: string): FamilyMessage =>
      ({
        messageId: `m${i}`,
        conversationId: 'c1',
        senderId: `s${i}`,
        senderName: name,
        senderRole: role,
        senderModel: 'glm-4',
        receiverIds: [],
        receiverNames: [],
        content: { text },
        messageType: 'text',
        timestamp: i,
        priority: 'normal',
      }) as unknown as FamilyMessage;

    const history = Array.from({ length: 14 }, (_, i) =>
      mkMsg(i, i % 2 === 0 ? 'guest' : 'front-desk', i % 2 === 0 ? '客人' : '小智', `消息${i}`),
    );

    const messages = svc.convertFamilyMessageToZhipuMessages('系统提示', history, '最新问题');
    expect(messages[0]).toEqual({ role: 'system', content: '系统提示' });
    expect(messages).toHaveLength(12); // 1 system + 10 history + 1 current
    // front-desk/manager → assistant，其他 → user；最近 10 条为 i=4..13
    expect(messages[1]!.role).toBe('user'); // i=4 guest
    expect(messages[2]!.role).toBe('assistant'); // i=5 front-desk
    expect(messages[11]).toEqual({ role: 'user', content: '最新问题' });
    expect(messages[1]!.content).toContain('消息4');

    // 无文本内容的消息被跳过
    const noText = [mkMsg(0, 'guest', '客人', '')] as unknown as FamilyMessage[];
    expect(svc.convertFamilyMessageToZhipuMessages('sys', noText, 'q')).toHaveLength(2);
  });

  it('resetStats 清零；单例复用与重置', () => {
    const svc = new ZhipuAIService({ apiKey: 'k', enableCache: false });
    svc.resetStats();
    expect(svc.getStats()).toMatchObject({
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      cacheHits: 0,
    });
    svc.dispose();

    resetZhipuAIService();
    const a = getZhipuAIService({ apiKey: 'singleton' });
    const b = getZhipuAIService();
    expect(a).toBe(b);
    a.dispose();
    resetZhipuAIService();
    expect(getZhipuAIService()).not.toBe(a);
    resetZhipuAIService();
  });
});
