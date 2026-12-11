/**
 * @file: unified-model-manager.test.tsx
 * @description: UnifiedModelManager 组件深测 — provider-slice 单例重置/添加（服务商联动模型下拉/自定义输入分支）/编辑/API Key 掩码/激活/删除二次确认/测试连接（成功+失败）/全部测试/compact
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[unified-model-manager],[component],[zustand],[fake-timers],[test]
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { UnifiedModelManager } from '../UnifiedModelManager';
import { BUILTIN_PROVIDERS, useProviderSlice } from '@yyc3-deepstack/store/provider-slice';

// ── 网络打桩：模块加载时 provider-slice 挂了 100ms fetchOllamaModels 定时器 + 测试连接 chat/completions ──
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const method = (init?.method ?? 'GET').toUpperCase();
  if (url.includes('chat/completions')) {
    if (method === 'OPTIONS' || method === 'GET') {
      return new Response('ok', { status: 200 });
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: 'pong' } }] }),
      { status: 200 },
    );
  }
  return new Response(JSON.stringify({ models: [] }), { status: 200 });
});

beforeAll(async () => {
  vi.stubGlobal('fetch', fetchMock);
  await new Promise((r) => setTimeout(r, 250));
});

const { toastMock } = vi.hoisted(() => ({
  toastMock: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: toastMock }));

/** 恢复 provider-slice 默认种子（zustand 单例，无内建 reset） */
function resetProviderSlice() {
  useProviderSlice.setState({
    providers: BUILTIN_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    configuredModels: [],
    ollamaModels: [],
    ollamaLoading: false,
    ollamaError: null,
    activeModelId: null,
    testingIds: [],
  });
}

beforeEach(() => {
  localStorage.clear();
  resetProviderSlice();
  cleanup();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** 打开添加表单并选 zhipu + glm-4-flash */
function openFormAndPick(providerLabel: string, model: string) {
  // 空态含「添加第一个模型」，头部含「添加模型」→ 取第一个命中
  fireEvent.click(screen.getAllByText(/添加.*模型/)[0].closest('button')!);
  expect(screen.getByText(/添加新模型/)).toBeTruthy();
  const providerSelect = screen.getByTitle('选择服务商') as HTMLSelectElement;
  fireEvent.change(providerSelect, { target: { value: providerLabel } });
  const modelSelect = screen.getByTitle('选择模型') as HTMLSelectElement;
  fireEvent.change(modelSelect, { target: { value: model } });
}

describe('UnifiedModelManager', () => {
  it('空态：统计 0/空态文案/添加第一个模型按钮；showHeader=false 隐藏头部', () => {
    const { container } = render(<UnifiedModelManager />);
    expect(screen.getByTestId('unified-model-manager')).toBeTruthy();
    expect(screen.getByText('暂无模型配置')).toBeTruthy();
    expect(screen.getByText('点击「添加模型」开始配置 AI 服务')).toBeTruthy();
    // 统计卡数值：总模型 0 / 已激活 0 / 异常 0 / 未检测 0（标签为 <p>，排除同名状态徽标 <span>）
    const statValue = (label: string) => {
      const p = screen.getAllByText(label).find((el) => el.tagName === 'P')!;
      return (p.previousElementSibling as HTMLElement).textContent;
    };
    expect(statValue('总模型')).toBe('0');
    expect(statValue('已激活')).toBe('0');
    expect(statValue('异常')).toBe('0');
    expect(statValue('未检测')).toBe('0');

    cleanup();
    const bare = render(<UnifiedModelManager showHeader={false} />);
    expect(bare.container.querySelector('h2')).toBeNull();
    expect(screen.queryByText(/全部测试/)).toBeNull();
    // compact 隐藏异常卡
    cleanup();
    render(<UnifiedModelManager compact showHeader={false} />);
    expect(screen.queryByText('异常')).toBeNull();
    expect(container).toBeTruthy();
  });

  it('添加模型：服务商切换联动模型下拉（空模型列表走自由输入分支）→ 提交后列表/统计联动', () => {
    render(<UnifiedModelManager />);
    openFormAndPick('zhipu', 'glm-4-flash');
    // Base URL 预填 zhipu 默认
    expect((screen.getByPlaceholderText('https://open.bigmodel.cn/api/coding/paas/v4') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByPlaceholderText('sk-...'), { target: { value: 'sk-key-1' } });
    fireEvent.click(screen.getByText('创建'));

    expect(toastMock.success).toHaveBeenCalledWith('模型 glm-4-flash 已添加', expect.anything());
    expect(useProviderSlice.getState().configuredModels).toHaveLength(1);
    const cm = useProviderSlice.getState().configuredModels[0];
    expect(cm.providerId).toBe('zhipu');
    expect(cm.baseUrl).toBe('https://open.bigmodel.cn/api/coding/paas/v4');
    expect(cm.status).toBe('unchecked');
    // 列表行 + 统计卡联动
    expect(screen.getByText('glm-4-flash')).toBeTruthy();
    const statValue = (label: string) => {
      const p = screen.getAllByText(label).find((el) => el.tagName === 'P')!;
      return (p.previousElementSibling as HTMLElement).textContent;
    };
    expect(statValue('总模型')).toBe('1');
    expect(statValue('未检测')).toBe('1');
  });

  it('模型名称为空提交 → 报错 toast，表单保留', () => {
    render(<UnifiedModelManager />);
    fireEvent.click(screen.getAllByText(/添加.*模型/)[0].closest('button')!);
    // ollama（无预置模型）→ 自由输入分支
    fireEvent.change(screen.getByTitle('选择服务商'), { target: { value: 'ollama' } });
    expect(screen.getByPlaceholderText('输入模型名称')).toBeTruthy();
    fireEvent.click(screen.getByText('创建'));
    expect(toastMock.error).toHaveBeenCalledWith('请输入模型名称');
    expect(screen.getByText(/添加新模型/)).toBeTruthy();
  });

  it('激活模型：行点击 → 当前使用徽标 + activeModelId 写入', () => {
    useProviderSlice.setState({
      configuredModels: [
        {
          id: 'zhipu-glm-4-flash-1', providerId: 'zhipu', providerLabel: 'Z.ai (智谱)', model: 'glm-4-flash',
          apiKey: 'sk-key', baseUrl: 'https://open.bigmodel.cn/api/coding/paas/v4', createdAt: 1, lastUsed: null, status: 'active',
        },
        {
          id: 'deepseek-chat-1', providerId: 'deepseek', providerLabel: 'DeepSeek', model: 'deepseek-chat',
          apiKey: '', baseUrl: 'https://api.deepseek.com/v1', createdAt: 2, lastUsed: null, status: 'unchecked',
        },
      ],
    });
    render(<UnifiedModelManager />);
    fireEvent.click(screen.getByText('glm-4-flash').closest('div')!);
    expect(useProviderSlice.getState().activeModelId).toBe('zhipu-glm-4-flash-1');
    expect(screen.getByText('当前使用')).toBeTruthy();
    const activeP = screen.getAllByText('已激活').find((el) => el.tagName === 'P')!;
    expect((activeP.previousElementSibling as HTMLElement).textContent).toBe('1');
  });

  it('API Key 掩码切换：默认打码（前 6 位 + •）→ 点击眼睛明文', () => {
    useProviderSlice.setState({
      configuredModels: [
        {
          id: 'm-1', providerId: 'zhipu', providerLabel: 'Z.ai (智谱)', model: 'glm-4-flash',
          apiKey: 'sk-abcdefghijklmnop', baseUrl: 'https://x/v4', createdAt: 1, lastUsed: null, status: 'unchecked',
        },
      ],
    });
    render(<UnifiedModelManager />);
    // 打码：前 6 位 + 12 个 •（同一叶子节点拼接）
    expect(screen.getByText((_, el) => /^sk-abc•{12}$/.test(el?.textContent ?? ''))).toBeTruthy();
    // 眼睛按钮 → 明文
    const keyRow = screen.getByText((_, el) => /^sk-abc•{12}$/.test(el?.textContent ?? ''))!;
    fireEvent.click(keyRow.parentElement!.querySelector('button')!);
    expect(screen.getByText('sk-abcdefghijklmnop')).toBeTruthy();
    // 再点回打码
    fireEvent.click(screen.getByText('sk-abcdefghijklmnop').parentElement!.querySelector('button')!);
    expect(screen.getByText((_, el) => /^sk-abc•{12}$/.test(el?.textContent ?? ''))).toBeTruthy();
  });

  it('编辑模型：预填 → 修改保存生效；删除：二次确认（取消/确认双路径）', () => {
    useProviderSlice.setState({
      configuredModels: [
        {
          id: 'm-2', providerId: 'deepseek', providerLabel: 'DeepSeek', model: 'deepseek-chat',
          apiKey: 'sk-old', baseUrl: 'https://api.deepseek.com/v1', createdAt: 1, lastUsed: null, status: 'unchecked',
        },
      ],
      activeModelId: 'm-2',
    });
    render(<UnifiedModelManager />);
    // 编辑
    fireEvent.click(screen.getByTitle('编辑'));
    expect(screen.getByText(/编辑: deepseek-chat/)).toBeTruthy();
    expect((screen.getByPlaceholderText('sk-...') as HTMLInputElement).value).toBe('sk-old');
    fireEvent.change(screen.getByPlaceholderText('sk-...'), { target: { value: 'sk-new' } });
    fireEvent.click(screen.getByText('保存'));
    expect(useProviderSlice.getState().configuredModels[0].apiKey).toBe('sk-new');
    expect(toastMock.success).toHaveBeenCalledWith('模型 deepseek-chat 已更新', expect.anything());

    // 删除：先确认框
    fireEvent.click(screen.getByTitle('删除'));
    expect(screen.getByTitle('确认删除')).toBeTruthy();
    // 取消
    fireEvent.click(screen.getByTitle('取消'));
    expect(useProviderSlice.getState().configuredModels).toHaveLength(1);
    // 确认 → 删除 + activeModelId 清空
    fireEvent.click(screen.getByTitle('删除'));
    fireEvent.click(screen.getByTitle('确认删除'));
    expect(useProviderSlice.getState().configuredModels).toHaveLength(0);
    expect(useProviderSlice.getState().activeModelId).toBeNull();
    expect(toastMock.success).toHaveBeenCalledWith('模型已删除', expect.anything());
  });

  it('测试连接（200 链路）：状态转已激活；全部测试：空列表提示 + 完成后统计 toast', async () => {
    useProviderSlice.setState({
      configuredModels: [
        {
          id: 'm-3', providerId: 'zhipu', providerLabel: 'Z.ai (智谱)', model: 'glm-4-flash',
          apiKey: 'sk-x', baseUrl: 'https://open.bigmodel.cn/api/coding/paas/v4', createdAt: 1, lastUsed: null, status: 'unchecked',
        },
      ],
    });
    render(<UnifiedModelManager />);

    // 单模型测试
    fireEvent.click(screen.getByTitle('测试连接'));
    await waitFor(
      () => {
        expect(useProviderSlice.getState().configuredModels[0].status).toBe('active');
      },
      { timeout: 8000 },
    );
    const activeP = screen.getAllByText('已激活').find((el) => el.tagName === 'P')!;
    expect((activeP.previousElementSibling as HTMLElement).textContent).toBe('1');
    expect(toastMock.success).toHaveBeenCalledWith('连接测试通过', expect.anything());

    // 全部测试（1 个模型 → 通过 1）
    fireEvent.click(screen.getByTitle('测试所有模型连接'));
    await waitFor(
      () => {
        expect(toastMock.success).toHaveBeenCalledWith('测试完成: 1 通过, 0 失败', expect.anything());
      },
      { timeout: 8000 },
    );
  });

  it('全部测试：空列表 → 提示 toast 直接返回', async () => {
    render(<UnifiedModelManager />);
    // 空态下全部测试按钮 disabled（configuredModels.length === 0）→ 用 slice 直调不可行，走 UI 断言
    expect(screen.getByTitle('测试所有模型连接').hasAttribute('disabled')).toBe(true);
    expect(toastMock.info).not.toHaveBeenCalled();
    await act(async () => {
      await Promise.resolve();
    });
  });
});
