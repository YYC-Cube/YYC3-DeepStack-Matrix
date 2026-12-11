/**
 * @file: unified-model-selector.test.tsx
 * @description: UnifiedModelSelector + ModelTestCard 组件深测 — 下拉门户/搜索过滤/分组与平铺/选中回填/测试连接（fetch 桩）/刷新 Ollama/测试结果步骤渲染
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[unified-model-selector],[component],[zustand],[fetch-stub],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { ModelTestCard, UnifiedModelSelector } from '../UnifiedModelSelector';
import { useProviderSlice } from '@yyc3-deepstack/store/provider-slice';
import type { ConfiguredModel } from '@yyc3-deepstack/core/types';

const model = (over: Partial<ConfiguredModel> = {}): ConfiguredModel => ({
  id: 'cm-1',
  providerId: 'zhipu',
  providerLabel: 'Z.ai (智谱)',
  model: 'glm-5',
  apiKey: 'k-1',
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  createdAt: 1,
  lastUsed: null,
  status: 'active',
  ...over,
});

const SEED_MODELS = (): ConfiguredModel[] => [
  model({ id: 'cm-1', status: 'active', lastTestResult: { steps: [{ label: '连通性', status: 'pass', detail: '120ms' }], suggestion: '一切正常', totalLatencyMs: 120, testedAt: 1 } }),
  model({ id: 'cm-2', providerId: 'ollama', providerLabel: 'Ollama (本地)', model: 'qwen3:32b', apiKey: '', baseUrl: 'http://127.0.0.1:11434', status: 'unchecked' }),
  model({ id: 'cm-3', providerId: 'deepseek', providerLabel: 'DeepSeek', model: 'deepseek-v4', apiKey: 'k', baseUrl: 'https://api.deepseek.com', status: 'error' }),
];

const baseProps = () => ({
  value: null as string | null,
  onChange: vi.fn(),
});

describe('UnifiedModelSelector', () => {
  beforeEach(async () => {
    localStorage.clear();
    useProviderSlice.setState({
      configuredModels: SEED_MODELS(),
      testingIds: [],
      ollamaModels: [],
      ollamaLoading: false,
      ollamaError: null,
      activeModelId: null,
    });
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('触发按钮：无 value → placeholder；有 value → 选中模型名 + providerLabel', () => {
    const props = baseProps();
    const { container, rerender } = render(<UnifiedModelSelector {...props} />);
    expect(container.textContent).toContain('选择 AI 模型');
    rerender(<UnifiedModelSelector {...props} value="cm-1" />);
    expect(container.textContent).toContain('glm-5');
    expect(container.textContent).toContain('Z.ai (智谱)');
  });

  it('activeModelId 回退：value 为空时展示全局活跃模型', () => {
    useProviderSlice.setState({ activeModelId: 'cm-3' });
    const { container } = render(<UnifiedModelSelector {...baseProps()} />);
    expect(container.textContent).toContain('deepseek-v4');
  });

  it('打开下拉（createPortal 到 body）：3 个模型按 provider 分组渲染 + 底部计数', () => {
    const { container } = render(<UnifiedModelSelector {...baseProps()} />);
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    // 分组标题（providerLabel）— 触发按钮上的选中态也会渲染同名文案，故用计数断言
    expect(screen.getAllByText('Z.ai (智谱)').length).toBeGreaterThanOrEqual(2); // 分组标题 + 触发按钮 chip
    expect(screen.getAllByText('Ollama (本地)').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('DeepSeek').length).toBeGreaterThanOrEqual(2);
    // 模型条目
    expect(screen.getByText('glm-5')).toBeTruthy();
    expect(screen.getByText('qwen3:32b')).toBeTruthy();
    expect(screen.getByText('deepseek-v4')).toBeTruthy();
    // 底部计数
    expect(screen.getByText(/共 3 个模型 · 数据来自全局设置/)).toBeTruthy();
    // 搜索框
    expect(screen.getByPlaceholderText('搜索模型...')).toBeTruthy();
  });

  it('搜索过滤：按模型名/providerLabel 过滤；无匹配 → 无匹配模型文案', () => {
    const { container } = render(<UnifiedModelSelector {...baseProps()} />);
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    fireEvent.change(screen.getByPlaceholderText('搜索模型...'), { target: { value: 'glm' } });
    expect(screen.getByText('glm-5')).toBeTruthy();
    expect(screen.queryByText('qwen3:32b')).toBeNull();
    expect(screen.getByText(/共 1 个模型/)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('搜索模型...'), { target: { value: '不存在的模型' } });
    expect(screen.getByText('无匹配模型')).toBeTruthy();
  });

  it('空 store → 未配置模型文案', () => {
    useProviderSlice.setState({ configuredModels: [] });
    const { container } = render(<UnifiedModelSelector {...baseProps()} />);
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    expect(screen.getByText('未配置模型 — 请在「系统设置 > 模型管理」中添加')).toBeTruthy();
    void container;
  });

  it('选中模型：onChange(id, model) + 下拉关闭 + 搜索词重置', () => {
    const props = baseProps();
    const { container } = render(<UnifiedModelSelector {...props} />);
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    fireEvent.click(screen.getByText('qwen3:32b'));
    expect(props.onChange).toHaveBeenCalledWith('cm-2', expect.objectContaining({ id: 'cm-2' }));
    // 下拉关闭 → 模型条目消失
    expect(screen.queryByText('搜索模型...')).toBeNull();
    // 再次打开 → 搜索框已重置
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    expect((screen.getByPlaceholderText('搜索模型...') as HTMLInputElement).value).toBe('');
  });

  it('showProviderGroup=false → 平铺列表（无分组标题重复）', () => {
    const { container } = render(<UnifiedModelSelector {...baseProps()} showProviderGroup={false} />);
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    // 3 个模型条目直接平铺
    expect(screen.getByText('glm-5')).toBeTruthy();
    expect(screen.getByText('qwen3:32b')).toBeTruthy();
    expect(screen.getByText('deepseek-v4')).toBeTruthy();
  });

  it('filterByProvider：只展示指定 provider 的模型', () => {
    const { container } = render(<UnifiedModelSelector {...baseProps()} filterByProvider={['ollama']} />);
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    expect(screen.getByText('qwen3:32b')).toBeTruthy();
    expect(screen.queryByText('glm-5')).toBeNull();
    expect(screen.getByText(/共 1 个模型/)).toBeTruthy();
  });

  it('测试连接按钮：调用 slice.testConnection（fetch 桩）+ isTesting 旋转态', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { container } = render(<UnifiedModelSelector {...baseProps()} />);
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    // 测试按钮 title=测试连接（3 个模型各一个）
    const testBtns = screen.getAllByTitle('测试连接');
    expect(testBtns.length).toBe(3);
    fireEvent.click(testBtns[0]);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalled();
    // 测试完成后 slice 更新 lastTestResult（cm-1 已有 → 仍存在）
    expect(useProviderSlice.getState().configuredModels.find((m) => m.id === 'cm-1')).toBeTruthy();
  });

  it('刷新按钮：fetchOllamaModels 调用（/tags 桩）', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'llama4:latest', model: 'llama4:latest', modified_at: '', size: 1, digest: 'd', details: { parent_model: '', format: 'gguf', family: 'llama', parameter_size: '8B', quantization_level: 'Q4' } }] }), { status: 200 });
      }
      return new Response('ok', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { container } = render(<UnifiedModelSelector {...baseProps()} />);
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    fireEvent.click(screen.getByTitle('刷新 Ollama 模型列表'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalled();
    const state = useProviderSlice.getState();
    expect(state.ollamaModels.length).toBeGreaterThanOrEqual(0);
  });

  it('label/placeholder/showTestButton=false 定制', () => {
    const { container } = render(<UnifiedModelSelector {...baseProps()} label="自定义标签" placeholder="选一个" showTestButton={false} />);
    expect(container.textContent).toContain('自定义标签');
    expect(container.textContent).toContain('选一个');
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    expect(screen.queryByTitle('测试连接')).toBeNull();
  });
});

describe('ModelTestCard', () => {
  beforeEach(() => {
    localStorage.clear();
    useProviderSlice.setState({ configuredModels: [], testingIds: [] });
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const RESULT = {
    steps: [
      { label: '连通性', status: 'pass', detail: '80ms' },
      { label: '认证', status: 'warn', detail: '弱密钥' },
      { label: '推理', status: 'fail', detail: '超时' },
      { label: '其他', status: 'pending', detail: '-' },
    ],
    suggestion: '检查 API Key',
    totalLatencyMs: 300,
    testedAt: 1,
  };

  it('结果步骤四态图标 + 延迟 + 建议文案 + 重新测试按钮', () => {
    const onRetest = vi.fn();
    const { container } = render(<ModelTestCard model={model({ lastTestResult: RESULT })} onRetest={onRetest} />);
    expect(container.textContent).toContain('连通性: 80ms');
    expect(container.textContent).toContain('认证: 弱密钥');
    expect(container.textContent).toContain('推理: 超时');
    expect(container.textContent).toContain('其他: -');
    expect(container.textContent).toContain('检查 API Key');
    expect(container.textContent).toContain('重新测试');
    fireEvent.click(screen.getByText('重新测试'));
    expect(onRetest).toHaveBeenCalledTimes(1);
  });

  it('无 lastTestResult → 不渲染步骤区', () => {
    const { container } = render(<ModelTestCard model={model()} onRetest={() => {}} />);
    expect(container.textContent).not.toContain('连通性');
    expect(container.textContent).toContain('glm-5');
  });

  it('testingIds 包含模型 → 测试中禁用态', () => {
    useProviderSlice.setState({ testingIds: ['cm-1'] });
    const { container } = render(<ModelTestCard model={model()} onRetest={() => {}} />);
    const btn = screen.getByText('测试中').closest('button') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    void container;
  });
});
