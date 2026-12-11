/**
 * @file: lib-family-ai-service.test.ts
 * @description: FamilyAIService 单元测试 — 三层降级（LLM fetch 打桩→Agent 引擎→Mock）、群聊路由、配置
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[chat],[network-stub]
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import { FamilyAIService, FamilyAIServiceImpl } from '../lib/family-ai-service';
import type { FamilyChatMessage } from '../lib/family-ai-service';

function historyEntry(sender: string, text: string): FamilyChatMessage {
  return { id: `m-${Math.random().toString(36).slice(2)}`, sender, text, time: '12:00', type: 'text' };
}

describe('FamilyAIService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('配置默认 enableLLM/enableAgentEngine 为 true', () => {
    expect(FamilyAIService.getConfig()).toMatchObject({ enableLLM: true, enableAgentEngine: true });
  });

  it('chat：LLM 层成功时返回 llm 来源', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: 'LLM 生成的回复' } }],
    }), { status: 200 })));

    const svc = new FamilyAIServiceImpl({ apiKey: 'k-test', baseUrl: 'https://api.test/v4' });
    const res = await svc.chat({
      memberId: 'navigator',
      userMessage: '你好',
      conversationHistory: [],
      channelType: 'private',
    });

    expect(res.source).toBe('llm');
    expect(res.text).toBe('LLM 生成的回复');
    expect(res.senderId).toBe('navigator');
    expect(res.latencyMs).toBeGreaterThanOrEqual(0);
    expect(res.timestamp).toBeTruthy();
  });

  it('chat：LLM 失败（401）降级到 Agent 引擎层', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('unauthorized', { status: 401 })));

    const svc = new FamilyAIServiceImpl({ apiKey: 'k-test', baseUrl: 'https://api.test/v4' });
    const res = await svc.chat({
      memberId: 'thinker',
      userMessage: '为什么这个数据会这样？',
      conversationHistory: [historyEntry('user', '之前的问题')],
      channelType: 'private',
    });

    expect(res.source).toBe('agent');
    // question 意图回复引用成员第一项专长（thinker: 数据洞察）
    expect(res.text).toContain('数据洞察');
    expect(res.senderId).toBe('thinker');
  });

  it('chat：enableLLM=false 直接走 Agent 层；问候/任务/情绪意图各有话术', async () => {
    const svc = new FamilyAIServiceImpl({ enableLLM: false });

    const greet = await svc.chat({ memberId: 'creative', userMessage: '你好呀', conversationHistory: [], channelType: 'private' });
    expect(greet.source).toBe('agent');
    expect(greet.text.length).toBeGreaterThan(0);

    const task = await svc.chat({ memberId: 'bolero', userMessage: '帮我处理一下这个任务', conversationHistory: [], channelType: 'private' });
    expect(task.source).toBe('agent');
    expect(task.text).toContain('伯乐'); // bolero 短名

    const emo = await svc.chat({ memberId: 'navigator', userMessage: '最近压力好大心情不好', conversationHistory: [], channelType: 'private' });
    expect(emo.source).toBe('agent');

    const q = await svc.chat({ memberId: 'master', userMessage: '什么是九层架构？', conversationHistory: [], channelType: 'private' });
    expect(q.source).toBe('agent');
    expect(q.text).toContain('架构'); // master 核心能力
  });

  it('chat：enableLLM/enableAgentEngine 全关时走 Mock 层（关键词命中）', async () => {
    const svc = new FamilyAIServiceImpl({ enableLLM: false, enableAgentEngine: false });
    const res = await svc.chat({ memberId: 'prophet', userMessage: '谢谢', conversationHistory: [], channelType: 'private' });
    expect(res.source).toBe('mock');
    // 关键词命中后从响应池随机取一条
    expect(['不客气！家人之间不用这么客气啦~', '哈哈，能帮到你我也很开心！', '这是我应该做的～有事随时找我！'])
      .toContain(res.text);

    // 未命中关键词 → AI_RESPONSES 成员池
    const res2 = await svc.chat({ memberId: 'prophet', userMessage: '随机奇怪内容xyz', conversationHistory: [], channelType: 'private' });
    expect(res2.source).toBe('mock');
    expect(res2.text.length).toBeGreaterThan(0);
  });

  it('chat：未知 memberId 回退第一个成员', async () => {
    const svc = new FamilyAIServiceImpl({ enableLLM: false });
    const res = await svc.chat({ memberId: 'ghost', userMessage: '你好', conversationHistory: [], channelType: 'private' });
    expect(res.senderId).toBe('ghost'); // 原样返回请求的 memberId
    expect(res.text.length).toBeGreaterThan(0);
  });

  it('chatGroup：LLM 成功 → llm；失败 → agent；按意图路由回复者', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: '群聊 LLM 回复' } }],
    }), { status: 200 })));

    const svcLlm = new FamilyAIServiceImpl({ apiKey: 'k-test', baseUrl: 'https://api.test/v4' });
    const ok = await svcLlm.chatGroup('大家好', [historyEntry('user', '在吗')]);
    expect(ok.source).toBe('llm');
    expect(ok.text).toBe('群聊 LLM 回复');

    vi.stubGlobal('fetch', vi.fn(async () => new Response('err', { status: 500 })));
    const svcAgent = new FamilyAIServiceImpl({ apiKey: 'k-test', baseUrl: 'https://api.test/v4' });
    const degraded = await svcAgent.chatGroup('为什么会出现这个问题', []);
    expect(degraded.source).toBe('agent');
    expect(degraded.senderId).toBe('thinker'); // question → thinker

    const svc = new FamilyAIServiceImpl({ enableLLM: false });
    const emotional = await svc.chatGroup('我心情很低落', []);
    expect(emotional.source).toBe('agent');
    expect(emotional.senderId).toBe('meta-oracle'); // emotional → meta-oracle
    expect(emotional.text.length).toBeGreaterThan(0);
  });

  it('chatGroup：全关时走 mock 层', async () => {
    const svc = new FamilyAIServiceImpl({ enableLLM: false, enableAgentEngine: false });
    const res = await svc.chatGroup('谢谢大家', []);
    expect(res.source).toBe('mock');
    expect(['不客气！家人之间不用这么客气啦~', '哈哈，能帮到你我也很开心！', '这是我应该做的～有事随时找我！'])
      .toContain(res.text);
  });

  it('updateConfig 生效', () => {
    FamilyAIService.updateConfig({ temperature: 0.3 });
    expect(FamilyAIService.getConfig().temperature).toBe(0.3);
    FamilyAIService.updateConfig({ temperature: undefined });
  });

  it('未配置 apiKey/baseUrl 时 LLM 层静默跳过', async () => {
    const svc = new FamilyAIServiceImpl({ apiKey: '', baseUrl: '' });
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const res = await svc.chat({ memberId: 'navigator', userMessage: '你好', conversationHistory: [], channelType: 'private' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.source).toBe('agent');
  });

  it('FamilyAIServiceImpl 可独立实例化', () => {
    expect(new FamilyAIServiceImpl()).not.toBe(FamilyAIService);
  });
});
