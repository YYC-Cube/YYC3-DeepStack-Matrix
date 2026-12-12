/**
 * @file: add-model-modal.test.tsx
 * @description: AddModelModal 组件测试 — 条件渲染/服务商与模型下拉/Ollama 分支/自定义模型/API Key/代理/提交回调
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai],[add-model-modal],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from './rtl';
import { AddModelModal } from '../AddModelModal';
import type { ModelProviderDef, OllamaModel } from '@yyc3-deepstack/core/types';

// i18n 使用真实默认上下文（I18nContext 自带 zh-CN 默认值，可裸渲染）

const ZHIPU: ModelProviderDef = {
  id: 'zhipu',
  label: 'Z.ai (智谱)',
  baseUrl: 'https://open.bigmodel.cn/api/coding/paas/v4',
  authType: 'api-key',
  models: ['glm-4-flash', 'glm-4-plus'],
  requiresApiKey: true,
  isLocal: false,
  isBuiltin: true,
};

const EMPTY_PROVIDER: ModelProviderDef = {
  id: 'acme',
  label: 'ACME Cloud',
  baseUrl: 'https://api.acme.com/v1',
  authType: 'bearer',
  models: [],
  requiresApiKey: true,
  isLocal: false,
  isCustom: true,
};

const OLLAMA: ModelProviderDef = {
  id: 'ollama',
  label: 'Ollama (本地)',
  baseUrl: 'http://localhost:11434',
  authType: 'none',
  models: [],
  requiresApiKey: false,
  isLocal: true,
  isBuiltin: true,
};

const PROVIDERS = [ZHIPU, EMPTY_PROVIDER, OLLAMA];

function makeOllamaModel(name: string, param: string, quant: string, size: number): OllamaModel {
  return {
    name,
    model: name,
    modified_at: '2026-04-01T00:00:00Z',
    size,
    digest: `sha256-${name}`,
    details: {
      parent_model: '',
      format: 'gguf',
      family: 'qwen2',
      parameter_size: param,
      quantization_level: quant,
    },
  };
}

const baseProps = () => ({
  isOpen: true,
  onClose: vi.fn(),
  providers: PROVIDERS,
  ollamaModels: [] as OllamaModel[],
  ollamaLoading: false,
  ollamaError: null as string | null,
  onFetchOllama: vi.fn(async () => [] as OllamaModel[]),
  onAdd: vi.fn(),
  onAddModelToProvider: vi.fn(),
});

/** 组件内部用 setTimeout(0) 清空已选模型 — 推进真实宏任务等待其落地 */
const flushMacrotasks = () => new Promise<void>((r) => setTimeout(r, 10));

describe('AddModelModal', () => {
  beforeEach(() => {
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('isOpen=false 时渲染 null', () => {
    const { container } = render(<AddModelModal {...baseProps()} isOpen={false} />);
    expect(container.querySelector('[data-testid="add-model-modal"]')).toBeNull();
    expect(container.textContent).toBe('');
  });

  it('打开时渲染标题/服务商占位/禁用的提交按钮', () => {
    const { container } = render(<AddModelModal {...baseProps()} />);
    // 「添加模型」同时出现在标题与提交按钮，取 h3 验证标题
    expect(container.querySelector('h3')?.textContent).toBe('添加模型');
    expect(screen.getByTestId('provider-select').textContent).toContain('选择模型服务商');
    expect(screen.getByText('服务商')).toBeTruthy();
    const submit = screen.getByTestId('submit-add-model') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
  });

  it('打开服务商下拉并选择 requiresApiKey 服务商 → 显示模型下拉/API Key/代理与自定义入口', () => {
    render(<AddModelModal {...baseProps()} />);

    // 下拉未打开前不渲染选项
    expect(screen.queryByTestId('provider-dropdown')).toBeNull();
    fireEvent.click(screen.getByTestId('provider-select'));
    expect(screen.getByTestId('provider-dropdown')).toBeTruthy();
    expect(screen.getByTestId('provider-option-zhipu').textContent).toContain('Z.ai (智谱)');

    fireEvent.click(screen.getByTestId('provider-option-zhipu'));
    expect(screen.getByTestId('provider-select').textContent).toContain('Z.ai (智谱)');
    // 下拉关闭
    expect(screen.queryByTestId('provider-dropdown')).toBeNull();

    // 模型下拉区出现（尚未展开）
    expect(screen.getByTestId('model-select').textContent).toContain('选择模型');
    expect(screen.queryByTestId('model-dropdown')).toBeNull();
    // API Key 输入（requiresApiKey）
    expect(screen.getByTestId('api-key-input')).toBeTruthy();
    expect(screen.getByText('API 密钥')).toBeTruthy();
    // 代理 URL 与自定义模型名折叠入口（非 ollama 专属）
    expect(screen.getByText('输入代理 URL')).toBeTruthy();
    expect(screen.getByText('输入自定义模型名')).toBeTruthy();
  });

  it('选择服务商并选模型后提交仍禁用（缺 API Key），填入 Key 后启用', () => {
    const props = baseProps();
    render(<AddModelModal {...props} />);
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-zhipu'));
    fireEvent.click(screen.getByTestId('model-select'));
    fireEvent.click(screen.getByTestId('model-option-glm-4-flash'));
    // 无 Key → 禁用，点击不触发 onAdd
    expect((screen.getByTestId('submit-add-model') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('submit-add-model'));
    expect(props.onAdd).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId('api-key-input'), { target: { value: '  sk-live-123  ' } });
    expect((screen.getByTestId('submit-add-model') as HTMLButtonElement).disabled).toBe(false);
  });

  it('完整提交 → onAdd 收到精确参数（含 trim 后的代理），表单重置并调用 onClose', () => {
    const props = baseProps();
    render(<AddModelModal {...props} />);

    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-zhipu'));
    fireEvent.click(screen.getByTestId('model-select'));
    fireEvent.click(screen.getByTestId('model-option-glm-4-plus'));
    fireEvent.change(screen.getByTestId('api-key-input'), { target: { value: 'sk-abc' } });

    // 展开代理输入并填入（验证 trim）
    fireEvent.click(screen.getByText('输入代理 URL'));
    fireEvent.change(screen.getByPlaceholderText('输入代理 URL，回车确认...'), {
      target: { value: '  http://proxy:8080  ' },
    });

    fireEvent.click(screen.getByTestId('submit-add-model'));

    expect(props.onAdd).toHaveBeenCalledTimes(1);
    expect(props.onAdd).toHaveBeenCalledWith('zhipu', 'glm-4-plus', 'sk-abc', undefined, 'http://proxy:8080');
    expect(props.onClose).toHaveBeenCalledTimes(1);
    // 表单已重置
    expect(screen.getByTestId('provider-select').textContent).toContain('选择模型服务商');
  });

  it('空模型服务商 → 模型下拉空态 + 自定义模型名回车提交路径', async () => {
    const props = baseProps();
    render(<AddModelModal {...props} />);
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-acme'));
    // 先推演 selectedProviderId 变更触发的 setTimeout(0) 清空定时器，避免其延迟误清后续选择
    await flushMacrotasks();

    fireEvent.click(screen.getByTestId('model-select'));
    // ACME 无预置模型 → 空态
    expect(screen.getByText('暂无可用模型')).toBeTruthy();

    // 自定义模型名 → 回车确认
    fireEvent.click(screen.getByText('输入自定义模型名'));
    const customInput = screen.getByPlaceholderText('输入模型名称，回车确认...') as HTMLInputElement;
    fireEvent.change(customInput, { target: { value: '  acme-large  ' } });
    fireEvent.keyDown(customInput, { key: 'Enter' });
    // 回车后输入框折叠并清空
    expect(screen.queryByPlaceholderText('输入模型名称，回车确认...')).toBeNull();

    fireEvent.change(screen.getByTestId('api-key-input'), { target: { value: 'k1' } });
    expect(screen.getByTestId('model-select').textContent).toContain('acme-large');
    fireEvent.click(screen.getByTestId('submit-add-model'));
    expect(props.onAdd).toHaveBeenCalledWith('acme', 'acme-large', 'k1', undefined, undefined);
  });

  it('自定义模型「确认」按钮路径 → 触发 onAddModelToProvider 且选中该模型', async () => {
    const props = baseProps();
    render(<AddModelModal {...props} />);
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-zhipu'));
    await flushMacrotasks();
    fireEvent.click(screen.getByText('输入自定义模型名'));
    // 空值时确认按钮禁用
    expect((screen.getByText('确认') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('输入模型名称，回车确认...'), { target: { value: 'glm-x' } });
    expect((screen.getByText('确认') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByText('确认'));

    expect(props.onAddModelToProvider).toHaveBeenCalledWith('zhipu', 'glm-x');
    expect(screen.getByTestId('model-select').textContent).toContain('glm-x');
    // 输入已清空并折叠
    expect(screen.queryByPlaceholderText('输入模型名称，回车确认...')).toBeNull();
  });

  it('选择 ollama → 显示端点输入并自动拉取模型，无 API Key/自定义入口；代理 URL 可配（回归：代理不再受 requiresApiKey 限制）', async () => {
    const props = baseProps();
    render(<AddModelModal {...props} />);
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-ollama'));

    const urlInput = screen.getByTestId('ollama-url-input') as HTMLInputElement;
    expect(urlInput.value).toBe('http://localhost:11434');
    // effect 自动拉取
    expect(screen.getByText('Ollama 端点')).toBeTruthy();
    await vi.waitFor(() => {
      expect(props.onFetchOllama).toHaveBeenCalledWith('http://localhost:11434');
    });
    expect(screen.queryByTestId('api-key-input')).toBeNull();
    // 回归：无 Key 服务商（Ollama）也渲染代理 URL 入口
    expect(screen.getByText('输入代理 URL')).toBeTruthy();
    expect(screen.queryByText('输入自定义模型名')).toBeNull();
  });

  it('ollama 场景代理输入可用 → 提交透传 proxyUrl（onAdd 第 5 参）', async () => {
    const props = baseProps();
    render(
      <AddModelModal
        {...props}
        ollamaModels={[makeOllamaModel('qwen2.5:7b', '7.6B', 'Q4_K_M', 4_683_087_332)]}
      />,
    );
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-ollama'));
    await vi.waitFor(() => {
      expect(props.onFetchOllama).toHaveBeenCalled();
    });
    // 推进 setTimeout(0) 清空定时器，避免误清后续选择
    await flushMacrotasks();

    // 展开代理输入并填入（trim 后透传）
    fireEvent.click(screen.getByText('输入代理 URL'));
    fireEvent.change(screen.getByPlaceholderText('输入代理 URL，回车确认...'), {
      target: { value: '  http://proxy-local:7890  ' },
    });

    fireEvent.click(screen.getByTestId('model-select'));
    fireEvent.click(screen.getByTestId('model-option-qwen2.5:7b'));
    fireEvent.click(screen.getByTestId('submit-add-model'));

    expect(props.onAdd).toHaveBeenCalledWith('ollama', 'qwen2.5:7b', '', 'http://localhost:11434', 'http://proxy-local:7890');
    expect(props.onClose).toHaveBeenCalledTimes(1);
    // 表单已重置：代理输入折叠
    expect(screen.queryByPlaceholderText('输入代理 URL，回车确认...')).toBeNull();
  });

  it('ollama 端点修改 → 重新拉取；刷新按钮点击也拉取', async () => {
    const props = baseProps();
    render(<AddModelModal {...props} />);
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-ollama'));

    await vi.waitFor(() => {
      expect(props.onFetchOllama.mock.calls.length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.change(screen.getByTestId('ollama-url-input'), { target: { value: 'http://192.168.1.5:11434' } });
    await vi.waitFor(() => {
      expect(props.onFetchOllama).toHaveBeenCalledWith('http://192.168.1.5:11434');
    });

    const refresh = screen.getByTestId('refresh-ollama') as HTMLButtonElement;
    expect(refresh.disabled).toBe(false);
    fireEvent.click(refresh);
    await vi.waitFor(() => {
      expect(props.onFetchOllama).toHaveBeenCalledWith('http://192.168.1.5:11434');
    });
  });

  it('ollama 模型列表展示详情（参数量/量化/GB）与「已检测到 N 个本地模型」', () => {
    const models = [
      makeOllamaModel('qwen2.5:7b', '7.6B', 'Q4_K_M', 4_683_087_332),
      makeOllamaModel('nomic-embed-text:latest', '137M', 'F16', 274_302_450),
    ];
    render(<AddModelModal {...baseProps()} ollamaModels={models} />);
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-ollama'));
    expect(screen.getByText('已检测到 2 个本地模型')).toBeTruthy();

    fireEvent.click(screen.getByTestId('model-select'));
    expect(screen.getByTestId('model-option-qwen2.5:7b').textContent).toContain('7.6B');
    expect(screen.getByTestId('model-option-qwen2.5:7b').textContent).toContain('Q4_K_M');
    expect(screen.getByTestId('model-option-qwen2.5:7b').textContent).toContain('4.7GB');
    expect(screen.getByTestId('model-option-nomic-embed-text:latest').textContent).toContain('137M');
  });

  it('ollama 修改端点后再选模型提交 → onAdd 第 4 参为新端点', async () => {
    const props = baseProps();
    render(
      <AddModelModal
        {...props}
        ollamaModels={[makeOllamaModel('qwen2.5:7b', '7.6B', 'Q4_K_M', 4_683_087_332)]}
      />,
    );
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-ollama'));
    await vi.waitFor(() => {
      expect(props.onFetchOllama).toHaveBeenCalled();
    });

    // 先改端点（会异步清空已选模型），再选模型
    fireEvent.change(screen.getByTestId('ollama-url-input'), { target: { value: 'http://10.0.0.2:11434' } });
    await flushMacrotasks();
    fireEvent.click(screen.getByTestId('model-select'));
    fireEvent.click(screen.getByTestId('model-option-qwen2.5:7b'));
    fireEvent.click(screen.getByTestId('submit-add-model'));
    expect(props.onAdd).toHaveBeenCalledWith('ollama', 'qwen2.5:7b', '', 'http://10.0.0.2:11434', undefined);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('ollamaLoading → 刷新按钮禁用 + 模型下拉显示加载中', () => {
    render(<AddModelModal {...baseProps()} ollamaLoading />);
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-ollama'));
    expect((screen.getByTestId('refresh-ollama') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('model-select'));
    expect(screen.getByTestId('model-dropdown').textContent).toContain('正在加载模型...');
  });

  it('ollamaError 渲染错误文案', () => {
    render(<AddModelModal {...baseProps()} ollamaError="连接失败 (Mock 模式): HTTP 404" />);
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-ollama'));
    expect(screen.getByText('连接失败 (Mock 模式): HTTP 404')).toBeTruthy();
  });

  it('关闭按钮与遮罩点击 → onClose', () => {
    const props = baseProps();
    const { container } = render(<AddModelModal {...props} />);
    fireEvent.click(screen.getByTestId('close-modal'));
    expect(props.onClose).toHaveBeenCalledTimes(1);

    // 遮罩是 modal-content 的前一个兄弟节点
    fireEvent.click(container.querySelector('[data-testid="modal-content"]')!
      .previousElementSibling as Element);
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('点击下拉外部（mousedown）→ 关闭下拉', () => {
    render(<AddModelModal {...baseProps()} />);
    fireEvent.click(screen.getByTestId('provider-select'));
    expect(screen.getByTestId('provider-dropdown')).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByTestId('provider-dropdown')).toBeNull();
  });
});
