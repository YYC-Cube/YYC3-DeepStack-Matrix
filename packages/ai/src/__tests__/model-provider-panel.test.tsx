/**
 * @file: model-provider-panel.test.tsx
 * @description: ModelProviderPanel 组件测试 — 真实 zustand 单例 store（setState 重置种子）/统计/服务商注册表/增删改/导入导出/测试连接双链路
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai],[model-provider-panel],[component],[zustand],[test]
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { ModelProviderPanel } from '../ModelProviderPanel';
import {
  BUILTIN_PROVIDERS,
  useProviderSlice,
} from '@yyc3-deepstack/store/provider-slice';

// ── 网络打桩：Ollama tags/chat + 云服务商探测（网络可达/CORS 预检 ok，认证 POST 401 走失败链路）──
const TAGS_PAYLOAD = {
  models: [
    { name: 'qwen2.5:7b', model: 'qwen2.5:7b', modified_at: '2026-04-01T00:00:00Z', size: 4_683_087_332, digest: 'sha256-a', details: { parent_model: '', format: 'gguf', family: 'qwen2', parameter_size: '7.6B', quantization_level: 'Q4_K_M' } },
    { name: 'codegeex4:latest', model: 'codegeex4:latest', modified_at: '2026-04-02T00:00:00Z', size: 5_455_323_291, digest: 'sha256-b', details: { parent_model: '', format: 'gguf', family: 'chatglm', parameter_size: '9.4B', quantization_level: 'Q4_0' } },
    // 小容量条目：覆盖 formatSize 的 MB/B 分支
    { name: 'mid:3b', model: 'mid:3b', modified_at: '2026-04-03T00:00:00Z', size: 5_455_323, digest: 'sha256-c', details: { parent_model: '', format: 'gguf', family: 'qwen2', parameter_size: '3B', quantization_level: 'Q4_K_M' } },
    { name: 'tiny:latest', model: 'tiny:latest', modified_at: '2026-04-04T00:00:00Z', size: 512, digest: 'sha256-d', details: { parent_model: '', format: 'gguf', family: 'bert', parameter_size: '12M', quantization_level: 'F16' } },
  ],
};

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const method = (init?.method ?? 'GET').toUpperCase();
  if (url.includes('/tags')) {
    return new Response(JSON.stringify(TAGS_PAYLOAD), { status: 200 });
  }
  if (url.endsWith('/chat') || url.includes('/api/chat')) {
    return new Response(JSON.stringify({ message: { content: 'pong' } }), { status: 200 });
  }
  if (url.includes('chat/completions')) {
    if (method === 'OPTIONS' || method === 'GET') {
      return new Response('ok', { status: 200 });
    }
    // 云服务商认证 → 401 走失败分支
    return new Response(JSON.stringify({ error: { message: 'Unauthorized' } }), { status: 401 });
  }
  return new Response('ok', { status: 200 });
});

// provider-slice 模块加载时挂了 100ms 的 fetchOllamaModels 定时器（window 环境副作用），
// beforeAll 安装 fetch 桩并真实等待其落定，避免串扰首个用例的断言
beforeAll(async () => {
  vi.stubGlobal('fetch', fetchMock);
  await new Promise((r) => setTimeout(r, 250));
});

/** 恢复 provider-slice 默认种子（模块级 zustand 单例，无内建 reset → 用 setState 手动重置） */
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
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  // jsdom 未实现 Blob URL / 锚点导航
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:mock-id'),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

const expandRegistry = () => {
  fireEvent.click(screen.getByText('展开'));
};

describe('ModelProviderPanel', () => {
  it('默认渲染：标题/统计（3 服务商）/折叠 chips/已配置空态；挂载后自动拉取 Ollama 模型', async () => {
    const { container } = render(<ModelProviderPanel />);
    expect(screen.getByTestId('model-provider-panel').textContent).toContain('模型管理');
    expect(container.querySelector('h2')?.textContent).toBe('模型管理');
    // 折叠态 chips
    expect(screen.getByText('Z.ai (智谱)')).toBeTruthy();
    expect(screen.getByText('DeepSeek')).toBeTruthy();
    expect(screen.getByText('Ollama (本地)')).toBeTruthy();
    expect(screen.getByText('服务商注册表 (3)')).toBeTruthy();
    // 已配置模型空态
    expect(screen.getByText('暂无已配置模型')).toBeTruthy();
    expect(screen.getByText('点击「添加模型」配置你的第一个 AI 模型')).toBeTruthy();
    // render 的 act 已冲刷挂载 effect：fetch 桩填充的 2 个 Ollama 模型出现
    await waitFor(() => {
      expect(screen.getByTestId('ollama-model-qwen2.5:7b')).toBeTruthy();
    });
    expect(screen.getByTestId('ollama-model-codegeex4:latest').textContent).toContain('9.4B');
    // 统计卡：Ollama 模型数 = 4
    const ollamaStat = screen.getByText('Ollama 模型').previousElementSibling as HTMLElement;
    expect(ollamaStat.textContent).toBe('4');
  });

  it('展开服务商注册表：内置徽标/baseUrl/模型数与认证类型；收起恢复 chips', async () => {
    render(<ModelProviderPanel />);
    // 等挂载时的 Ollama 自动拉取落定（会影响 ollama 行的模型数）
    await waitFor(() => {
      expect(useProviderSlice.getState().ollamaModels).toHaveLength(4);
    });
    expandRegistry();
    expect(screen.getByText('收起')).toBeTruthy();
    expect(screen.getByText('https://open.bigmodel.cn/api/coding/paas/v4')).toBeTruthy();
    expect(screen.getByText('· 10 模型 · api-key')).toBeTruthy();
    expect(screen.getByText('· 5 模型 · bearer')).toBeTruthy();
    expect(screen.getByText('· 4 模型 · none')).toBeTruthy();
    // 内置徽标 ×3
    const badges = screen.getAllByText('内置');
    expect(badges.length).toBe(3);
    // 编辑按钮 ×3；内置服务商无删除按钮（回归：isBuiltin 双层守卫 — UI 隐藏 + slice early-return）
    expect(screen.getAllByTitle('编辑服务商')).toHaveLength(3);
    expect(screen.queryByTitle('删除服务商')).toBeNull();

    fireEvent.click(screen.getByText('收起'));
    expect(screen.getByText('展开')).toBeTruthy();
    expect(screen.queryByText('· 10 模型 · api-key')).toBeNull();
    expect(screen.getByText('Z.ai (智谱)')).toBeTruthy();
  });

  it('编辑服务商 → ProviderEditorModal 预填，保存后 updateProvider 生效回显', async () => {
    render(<ModelProviderPanel />);
    expandRegistry();
    fireEvent.click(screen.getAllByTitle('编辑服务商')[0]);
    // 编辑态弹窗预填（label 输入框）
    const labelInput = screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...') as HTMLInputElement;
    expect(labelInput.value).toBe('Z.ai (智谱)');
    expect(labelInput.disabled).toBe(true);
    expect(screen.getByText('恢复默认')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('https://api.example.com/v1'), {
      target: { value: 'https://open.bigmodel.cn/api/edited' },
    });
    fireEvent.click(screen.getByText('保存修改'));

    // 弹窗关闭，注册表行回显新 baseUrl
    await waitFor(() => {
      expect(screen.queryByText('恢复默认')).toBeNull();
    });
    expect(screen.getByText('https://open.bigmodel.cn/api/edited')).toBeTruthy();
    // slice 内也生效（updatedAt 被写入）
    const zhipu = useProviderSlice.getState().providers.find((p) => p.id === 'zhipu');
    expect(zhipu?.baseUrl).toBe('https://open.bigmodel.cn/api/edited');
  });

  it('删除服务商：内置不可删（按钮隐藏 + slice 守卫）；自定义 confirm 拒绝 → 不删除，允许 → 从 slice 与列表移除', async () => {
    render(<ModelProviderPanel />);

    // 先新增一个自定义服务商（内置 3 个不可删，删除按钮仅出现在自定义行）
    fireEvent.click(screen.getByText('自定义服务商'));
    fireEvent.change(screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...'), {
      target: { value: 'Deletable' },
    });
    fireEvent.change(screen.getByPlaceholderText('https://api.example.com/v1'), {
      target: { value: 'http://10.9.9.9:8000/v1' },
    });
    fireEvent.click(screen.getByText('添加服务商'));
    await waitFor(() => {
      expect(useProviderSlice.getState().providers).toHaveLength(4);
    });

    expandRegistry();
    // 仅自定义服务商有删除按钮
    expect(screen.getAllByTitle('删除服务商')).toHaveLength(1);

    // confirm 拒绝 → 不删除
    fireEvent.click(screen.getAllByTitle('删除服务商')[0]);
    await waitFor(() => {
      expect(window.confirm).toHaveBeenCalled();
    });
    expect(useProviderSlice.getState().providers).toHaveLength(4);
    expect(screen.getByText('服务商注册表 (4)')).toBeTruthy();

    // confirm 允许 → 自定义服务商从 slice 与列表移除，内置 3 个保留
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getAllByTitle('删除服务商')[0]);
    await waitFor(() => {
      expect(useProviderSlice.getState().providers).toHaveLength(3);
    });
    expect(screen.getByText('服务商注册表 (3)')).toBeTruthy();
    expect(useProviderSlice.getState().providers.every((p) => p.isBuiltin)).toBe(true);
    expect(screen.queryByText('http://10.9.9.9:8000/v1')).toBeNull();
    expect(screen.getByText('https://open.bigmodel.cn/api/coding/paas/v4')).toBeTruthy();
    expect(screen.getByText('https://api.deepseek.com/v1')).toBeTruthy();
  });

  it('新增自定义服务商 → chips 出现星标，统计与服务商徽标联动', () => {
    render(<ModelProviderPanel />);
    fireEvent.click(screen.getByText('自定义服务商'));
    expect(screen.getByText('添加自定义服务商')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...'), {
      target: { value: 'My vLLM' },
    });
    fireEvent.change(screen.getByPlaceholderText('https://api.example.com/v1'), {
      target: { value: 'http://10.1.1.5:8000/v1' },
    });
    fireEvent.click(screen.getByText('添加服务商'));

    expect(screen.queryByText('添加自定义服务商')).toBeNull();
    // chips 出现新条目（带 * 星标；label 与星标同按钮 → 用子串匹配）
    const chip = screen.getByText('My vLLM', { exact: false }).closest('button')!;
    expect(chip.textContent).toContain('*');
    expect(screen.getByText('服务商注册表 (4)')).toBeTruthy();
    expect(screen.getByText('1 自定义')).toBeTruthy();

    expandRegistry();
    expect(screen.getByText('自定义')).toBeTruthy();

    // 服务商总数统计 = 4
    const totalProviders = screen.getByText('服务商总数').previousElementSibling as HTMLElement;
    expect(totalProviders.textContent).toBe('4');
  });

  it('添加模型全流程：弹窗选择 zhipu/glm-4-flash + Key → 提交后已配置列表与统计联动，删除恢复空态', async () => {
    const { container } = render(<ModelProviderPanel />);
    // 等挂载 effect 的 Ollama 拉取落定（ollamaLoading=true 会令模型下拉显示加载态）
    await waitFor(() => {
      expect(useProviderSlice.getState().ollamaLoading).toBe(false);
    });
    fireEvent.click(screen.getByTestId('open-add-model'));
    expect(screen.getByTestId('add-model-modal')).toBeTruthy();

    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-zhipu'));
    fireEvent.click(screen.getByTestId('model-select'));
    fireEvent.click(screen.getByTestId('model-option-glm-4-flash'));
    fireEvent.change(screen.getByTestId('api-key-input'), { target: { value: 'sk-panel-test' } });
    fireEvent.click(screen.getByTestId('submit-add-model'));

    // 弹窗关闭
    await waitFor(() => {
      expect(screen.queryByTestId('add-model-modal')).toBeNull();
    });
    // 已配置模型行出现（id 形如 zhipu-glm-4-flash-<ts><seq>，用前缀定位）
    const row = container.querySelector('[data-testid^="configured-model-zhipu-glm-4-flash"]');
    expect(row).toBeTruthy();
    expect(row!.textContent).toContain('glm-4-flash');
    expect(row!.textContent).toContain('Z.ai (智谱)');
    // 默认未测试状态：状态图标带 title 文案「未测试」（回归：statusConfig label 必须渲染为可访问提示）
    expect(screen.getByTitle('未测试')).toBeTruthy();
    expect(useProviderSlice.getState().configuredModels[0].status).toBe('unchecked');

    // 统计：总模型数 1 / 活跃 0
    const totalStat = screen.getByText('总模型数').previousElementSibling as HTMLElement;
    expect(totalStat.textContent).toBe('1');
    const activeStat = screen.getByText('活跃模型').previousElementSibling as HTMLElement;
    expect(activeStat.textContent).toBe('0');

    // 删除已配置模型
    fireEvent.click(screen.getByTitle('删除'));
    await waitFor(() => {
      expect(useProviderSlice.getState().configuredModels).toHaveLength(0);
    });
    expect(screen.getByText('暂无已配置模型')).toBeTruthy();
  });

  it('测试连接（云服务商 401 链路）：步骤明细 + 建议出现，状态转「异常」', async () => {
    const { container } = render(<ModelProviderPanel />);
    await waitFor(() => {
      expect(useProviderSlice.getState().ollamaLoading).toBe(false);
    });
    fireEvent.click(screen.getByTestId('open-add-model'));
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-zhipu'));
    fireEvent.click(screen.getByTestId('model-select'));
    fireEvent.click(screen.getByTestId('model-option-glm-4-flash'));
    fireEvent.change(screen.getByTestId('api-key-input'), { target: { value: 'bad-key' } });
    fireEvent.click(screen.getByTestId('submit-add-model'));
    await waitFor(() => {
      expect(container.querySelector('[data-testid^="configured-model-zhipu"]')).toBeTruthy();
    });

    // POST chat/completions 桩返回 401 → 认证失败（step.label 渲染为 “标签:” 前缀 → 子串匹配）
    fireEvent.click(screen.getByTitle('测试连接'));
    await waitFor(
      () => {
        expect(screen.getByText('API Key 无效或已过期')).toBeTruthy();
      },
      { timeout: 8000 },
    );
    expect(screen.getByText('请检查 Z.ai (智谱) 的 API Key 是否正确')).toBeTruthy();
    expect(screen.getByText('网络可达性', { exact: false })).toBeTruthy();
    // 状态转 error：状态图标带 title 文案「异常」（回归：状态文案可达）
    expect(screen.getByTitle('异常')).toBeTruthy();
    expect(useProviderSlice.getState().configuredModels[0].status).toBe('error');
    // 失败步骤 ❌
    expect(container.textContent).toContain('❌');
  });

  it('测试连接（Ollama 本地成功链路）：步骤 pass，状态转「正常」', async () => {
    const { container } = render(<ModelProviderPanel />);
    await waitFor(() => {
      expect(screen.getByTestId('ollama-model-qwen2.5:7b')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('open-add-model'));
    fireEvent.click(screen.getByTestId('provider-select'));
    fireEvent.click(screen.getByTestId('provider-option-ollama'));
    // 展开模型下拉（选项在 effect 拉取落定后渲染）
    fireEvent.click(screen.getByTestId('model-select'));
    await waitFor(() => {
      expect(screen.getByTestId('model-option-qwen2.5:7b')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('model-option-qwen2.5:7b'));
    fireEvent.click(screen.getByTestId('submit-add-model'));
    await waitFor(() => {
      expect(container.querySelector('[data-testid^="configured-model-ollama"]')).toBeTruthy();
    });

    fireEvent.click(screen.getByTitle('测试连接'));
    await waitFor(
      () => {
        expect(screen.getByText('Ollama 端点', { exact: false })).toBeTruthy();
      },
      { timeout: 8000 },
    );
    // 全部步骤 pass → 正常（状态图标带 title 文案「正常」，回归：状态文案可达）
    await waitFor(() => {
      expect(screen.getByTitle('正常')).toBeTruthy();
    });
    expect(container.textContent).toContain('✅');
    const zhipuModels = useProviderSlice.getState().configuredModels;
    expect(zhipuModels[0].status).toBe('active');
  });

  it('导入/导出：confirm 拦截导出；非法 JSON 报错；合法 JSON 导入成功并合入列表', async () => {
    render(<ModelProviderPanel />);

    // 导出被 confirm 拦截 → 不产生 Blob URL
    fireEvent.click(screen.getByTitle('导出配置'));
    expect(window.confirm).toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    // 放行 → 走 Blob URL + 下载
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getByTitle('导出配置'));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-id');

    // 导入面板
    fireEvent.click(screen.getByTitle('导入配置'));
    expect(screen.getByText('导入配置 (JSON)')).toBeTruthy();
    const importBtn = screen.getByText('执行导入') as HTMLButtonElement;
    expect(importBtn.disabled).toBe(true);

    const textarea = screen.getByPlaceholderText('粘贴从「导出」获取的 JSON 配置...');
    fireEvent.change(textarea, { target: { value: '{not-json' } });
    expect(importBtn.disabled).toBe(false);
    fireEvent.click(importBtn);
    expect(screen.getByText('导入失败，请检查 JSON 格式')).toBeTruthy();

    const payload = JSON.stringify({
      providers: [{
        id: 'imported-x', label: 'Imported X', baseUrl: 'https://x.api/v1', authType: 'bearer',
        models: ['x-1'], requiresApiKey: true, isLocal: false, isCustom: true,
      }],
      configuredModels: [],
    });
    fireEvent.change(textarea, { target: { value: payload } });
    fireEvent.click(importBtn);
    expect(screen.getByText('导入成功')).toBeTruthy();
    // 合入列表（chips 出现 Imported X → 与 slice 一致；带 * 星标 → 子串匹配）
    expect(screen.getByText('Imported X', { exact: false })).toBeTruthy();
    expect(useProviderSlice.getState().providers.some((p) => p.id === 'imported-x')).toBe(true);
  });

  it('折叠 chips 点击进编辑器 / 刷新 Ollama 按钮 / 小容量 B/MB 格式化', async () => {
    const { container } = render(<ModelProviderPanel />);
    await waitFor(() => {
      expect(useProviderSlice.getState().ollamaModels).toHaveLength(4);
    });

    // 折叠态 chips 也可进入编辑（ProviderEditorModal 预填）
    fireEvent.click(screen.getByText('DeepSeek'));
    expect(screen.getByText('编辑服务商')).toBeTruthy();
    expect(
      (screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...') as HTMLInputElement).value,
    ).toBe('DeepSeek');
    // 遮罩关闭
    fireEvent.click(container.querySelector('div.fixed')!.firstElementChild as Element);
    expect(screen.queryByText('编辑服务商')).toBeNull();

    // 刷新按钮 → 再次触发 Ollama tags 拉取
    const callsBefore = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByTestId('refresh-ollama-models'));
    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore);
    });

    // formatSize 分支：< 1e6 → B；< 1e9 → MB
    expect(screen.getByTestId('ollama-model-tiny:latest').textContent).toContain('512B');
    expect(screen.getByTestId('ollama-model-mid:3b').textContent).toContain('5MB');
  });

  it('一键预设模型 → 写入 7 个预置模型并更新统计', () => {
    render(<ModelProviderPanel />);
    fireEvent.click(screen.getByText('一键预设模型'));
    const models = useProviderSlice.getState().configuredModels;
    expect(models).toHaveLength(7);
    expect(models.filter((m) => m.providerId === 'zhipu')).toHaveLength(4);
    expect(models.filter((m) => m.providerId === 'deepseek')).toHaveLength(3);
    const totalStat = screen.getByText('总模型数').previousElementSibling as HTMLElement;
    expect(totalStat.textContent).toBe('7');
  });
});
