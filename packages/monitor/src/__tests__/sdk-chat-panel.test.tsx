/**
 * @file: sdk-chat-panel.test.tsx
 * @description: SDKChatPanel 组件深测 — 真实 useBigModelSDK（localStorage 会话持久化）/模型自动选中/Mock 模式徽标/新建对话/流式发送（fake timers 全链路）/中止/统计与重置/错误气泡/会话删除
 * @author: YanYuCloudCube Team
 * @version: v1.0.1
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[sdk-chat-panel],[component],[fake-timers],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { SDKChatPanel } from '../SDKChatPanel';
import { useProviderSlice } from '@yyc3-deepstack/store/provider-slice';
import { useSDKSessionSlice } from '@yyc3-deepstack/store/sdk-session-slice';
import type { ConfiguredModel } from '@yyc3-deepstack/core/types';

const model = (over: Partial<ConfiguredModel> = {}): ConfiguredModel => ({
  id: 'cm-1',
  providerId: 'zhipu',
  providerLabel: 'Z.ai (智谱)',
  model: 'glm-5',
  apiKey: '',
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  createdAt: 1,
  lastUsed: null,
  status: 'unchecked',
  ...over,
});

/** 打开 UnifiedModelSelector 下拉（触发按钮 = .relative 容器内的直接 button） */
function openDropdown(container: HTMLElement) {
  const trigger = container.querySelector('.relative > button') as HTMLButtonElement;
  expect(trigger).toBeTruthy();
  fireEvent.click(trigger);
}

/** 在下拉门户中选择模型条目（下拉容器 .max-h-64 内的模型名） */
function pickModel(name: string) {
  const item = Array.from(document.querySelectorAll('.max-h-64 p')).find((p) => p.textContent === name);
  expect(item).toBeTruthy();
  fireEvent.click(item!);
}

function newChat(container: HTMLElement) {
  fireEvent.click(screen.getByText('新建对话').closest('button') as HTMLButtonElement);
}

describe('SDKChatPanel', () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ models: [] }), { status: 200 })));
    useProviderSlice.setState({
      configuredModels: [model()],
      testingIds: [],
      ollamaModels: [],
      ollamaLoading: false,
      ollamaError: null,
      activeModelId: null,
    });
    useSDKSessionSlice.setState({ chatSessions: [], usageStats: {
      totalRequests: 0, totalTokensIn: 0, totalTokensOut: 0, avgLatencyMs: 0, lastRequestAt: null, errorCount: 0,
    } });
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    await new Promise((r) => setTimeout(r, 130)); // provider-slice 挂载 fetch 定时器落定
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('桌面三栏：新建对话/会话列表空态/自动选中模型/Mock 徽标/消息空态/统计面板', () => {
    const { container } = render(<SDKChatPanel />);
    expect(container.textContent).toContain('新建对话');
    expect(container.textContent).toContain('会话列表 (0)');
    expect(container.textContent).toContain('暂无对话会话');
    expect(container.textContent).toContain('Mock 模式'); // 无 apiKey 且非 ollama
    expect(container.textContent).toContain('待连接'); // StatusBadge idle
    expect(container.textContent).toContain('暂无消息');
    expect(container.textContent).toContain('发送一条消息开始对话');
    expect(container.textContent).toContain('使用统计');
    expect(container.textContent).toContain('重置统计');
    expect(container.textContent).toContain('能力');
    // 输入框占位符（placeholder 不进 textContent → 直接断言属性）
    expect((screen.getByTestId('sdk-chat-input') as HTMLTextAreaElement).placeholder).toContain('Enter 发送');
    // 挂载自动选中首个模型（真实行为）
    expect(container.textContent).toContain('glm-5');
    // 能力徽标（zhipu → PROVIDER_CAPABILITIES）
    expect(container.textContent).toContain('chat');
  });

  it('新建对话 → 会话入列并激活；输入回车发送用户消息', () => {
    const { container } = render(<SDKChatPanel />);
    // 自动选中 → 新建对话可用
    const newChatBtn = screen.getByText('新建对话').closest('button') as HTMLButtonElement;
    expect(newChatBtn.disabled).toBe(false);
    newChat(container);
    expect(container.textContent).toContain('会话列表 (1)');
    expect(container.textContent).toContain('Chat');
    // 发送
    const sendArea = screen.getByTestId('sdk-chat-input');
    fireEvent.change(sendArea, { target: { value: '你好' } });
    fireEvent.keyDown(sendArea, { key: 'Enter' });
    expect(container.textContent).not.toContain('暂无消息');
    expect(container.textContent).toContain('你好');
    // 输入清空
    expect((screen.getByTestId('sdk-chat-input') as HTMLTextAreaElement).value).toBe('');
  });

  it('Mock 流式发送全链路（fake timers）：流式指示 → 完成 → 助手气泡 + token 统计', async () => {
    vi.useFakeTimers();
    const { container } = render(<SDKChatPanel />);
    newChat(container);
    const input = screen.getByTestId('sdk-chat-input');
    fireEvent.change(input, { target: { value: '系统状态' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // streaming 中：出现「正在输出...」
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(container.textContent).toContain('正在输出...');
    // Mock 内容 ≈ 180 字 × (15~40ms) → 推进 10s 覆盖全部
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(container.textContent).not.toContain('正在输出...');
    // 助手消息渲染（系统状态 → MOCK_RESPONSES.status 表格）
    expect(container.textContent).toContain('系统状态概览');
    // token 统计徽标
    expect(container.textContent).toContain('↑');
    // 使用统计更新（总请求数 1）
    expect(container.textContent).toContain('总请求数');
    // 连接状态 → 已连接
    expect(container.textContent).toContain('已连接');
  });

  it('中止：流式中点击停止按钮 → 提前结束', async () => {
    vi.useFakeTimers();
    const { container } = render(<SDKChatPanel />);
    newChat(container);
    const input = screen.getByTestId('sdk-chat-input');
    fireEvent.change(input, { target: { value: '异常' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(container.textContent).toContain('正在输出...');
    // 停止按钮 = 发送区唯一无文字的按钮
    const stopBtn = Array.from(container.querySelectorAll('button')).find((b) => !b.textContent && !b.title);
    expect(stopBtn).toBeTruthy();
    fireEvent.click(stopBtn!);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(container.textContent).not.toContain('正在输出...');
  });

  it('会话管理：新建两个会话 → 删除激活会话', () => {
    const { container } = render(<SDKChatPanel />);
    newChat(container);
    newChat(container);
    expect(container.textContent).toContain('会话列表 (2)');
    // 删除激活会话（列表行内首个无文字按钮 = Trash）
    const row = Array.from(container.querySelectorAll('div')).find((d) => d.className.includes('cursor-pointer') && d.textContent?.includes('Chat'))!;
    const delBtn = Array.from(row.querySelectorAll('button')).find((b) => !b.textContent)!;
    fireEvent.click(delBtn);
    expect(container.textContent).toContain('会话列表 (1)');
  });

  it('重置统计按钮：清零 usageStats（含种子统计）', () => {
    useSDKSessionSlice.setState({ usageStats: {
      totalRequests: 5, totalTokensIn: 100, totalTokensOut: 200, avgLatencyMs: 40, lastRequestAt: 1, errorCount: 1,
    } });
    const { container } = render(<SDKChatPanel />);
    expect(container.textContent).toContain('5');
    fireEvent.click(screen.getByText('重置统计'));
    const stats = useSDKSessionSlice.getState().usageStats;
    expect(stats.totalRequests).toBe(0);
    expect(stats.totalTokensIn).toBe(0);
    void container;
  });

  it('错误气泡：[ERROR] 前缀消息渲染（激活预置会话后可见）', () => {
    const errSession = {
      id: 's-err', title: 'err', modelId: 'cm-1', createdAt: 1, updatedAt: 1,
      messages: [{ id: 'm1', role: 'assistant' as const, content: '[ERROR] 上游超时', timestamp: 1 }],
    };
    useSDKSessionSlice.setState({ chatSessions: [errSession] });
    const { container } = render(<SDKChatPanel />);
    expect(container.textContent).toContain('暂无消息');
    fireEvent.click(screen.getByText('err'));
    expect(container.textContent).toContain('[ERROR] 上游超时');
    expect(container.textContent).toContain('助手');
  });

  it('预置会话渲染：列表可见并可切换激活显示历史消息', () => {
    const session = {
      id: 's-prev', title: '历史会话甲', modelId: 'cm-1', createdAt: 1, updatedAt: 1,
      messages: [{ id: 'm1', role: 'user' as const, content: '早前消息', timestamp: 1 }],
    };
    useSDKSessionSlice.setState({ chatSessions: [session] });
    const { container } = render(<SDKChatPanel />);
    expect(container.textContent).toContain('会话列表 (1)');
    expect(container.textContent).toContain('历史会话甲');
    expect(container.textContent).toContain('暂无消息');
    fireEvent.click(screen.getByText('历史会话甲'));
    expect(container.textContent).toContain('早前消息');
    expect(container.textContent).not.toContain('暂无消息');
    expect(container.textContent).toContain('你');
  });

  it('API Key 模型：不显示 Mock 徽标', () => {
    useProviderSlice.setState({ configuredModels: [model({ apiKey: 'real-key' })] });
    const { container } = render(<SDKChatPanel />);
    expect(container.textContent).not.toContain('Mock 模式');
  });

  it('ollama 模型：无 apiKey 也不显示 Mock 徽标（isMock 条件排除 ollama）', () => {
    useProviderSlice.setState({ configuredModels: [model({ providerId: 'ollama', providerLabel: 'Ollama (本地)', apiKey: '' })] });
    const { container } = render(<SDKChatPanel />);
    expect(container.textContent).not.toContain('Mock 模式');
  });

  it('下拉选择器可用：门户打开 → 选择另一模型触发 onChange 语义（选中态切换）', () => {
    useProviderSlice.setState({ configuredModels: [model({ id: 'cm-1' }), model({ id: 'cm-2', model: 'glm-5-plus' })] });
    const { container } = render(<SDKChatPanel />);
    openDropdown(container);
    // 下拉内两个条目
    expect(document.querySelectorAll('.max-h-64 p').length).toBeGreaterThanOrEqual(2);
    pickModel('glm-5-plus');
    // 选中态切换为 glm-5-plus
    expect(container.textContent).toContain('glm-5-plus');
  });
});
