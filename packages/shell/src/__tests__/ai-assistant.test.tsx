/**
 * @file: ai-assistant.test.tsx
 * @description: AIAssistant 组件测试 — 浮窗开合/全量 Chat 分支（fake timers 推进 mock 延迟）/命令与提示词 Tab/速览指标与一键诊断/设置页参数双向同步/拖拽定位
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[ai-assistant],[zustand],[fake-timers],[test]
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { AIAssistant } from '../AIAssistant';
import { useNodeSlice } from '@yyc3-deepstack/store/node-slice';
import { useProviderSlice } from '@yyc3-deepstack/store/provider-slice';
import { useUIPrefsSlice } from '@yyc3-deepstack/store/ui-prefs-slice';
import type { ConfiguredModel, NodeData } from '@yyc3-deepstack/core/types';
import type { ConnectionTestResult, SystemDiagnosticResult } from '@yyc3-deepstack/core/connection-test-engine';

/* ── 网络打桩：provider-slice 模块加载 100ms 后自动 fetchOllamaModels（tags）── */
/** fetch 桩引用（provider-slice 挂载后的手动刷新按钮走同一全局桩） */
const fetchMock = vi.fn(async () => new Response(JSON.stringify({ models: [] }), { status: 200 }));

beforeAll(async () => {
  vi.stubGlobal('fetch', fetchMock);
  // jsdom 未实现 scrollIntoView（AIAssistant 新消息滚动链路）
  Element.prototype.scrollIntoView = vi.fn();
  await new Promise((r) => setTimeout(r, 300));
});

/* ── WebSocket 数据打桩（速览指标消费）── */
vi.mock('@yyc3-deepstack/store/use-websocket-data', () => ({
  useWebSocketData: () => ({
    connectionState: 'connected',
    isSimulated: false,
    reconnectCount: 0,
    lastSyncTime: '2026/12/12 10:00:00',
    liveQPS: 4200,
    liveLatency: 95.3,
    manualReconnect: () => {},
  }),
}));

/* ── 连接测试引擎打桩（testConnection / runDiagnostic 双链路）── */
const CONN_PASS: ConnectionTestResult = {
  id: 'test-1',
  category: 'ai',
  name: 'AI 连接测试',
  color: '#00ff88',
  steps: [
    { label: '网络可达性', status: 'pass', detail: 'endpoint reachable', latencyMs: 10 },
    { label: '认证校验', status: 'pass', detail: 'auth ok', latencyMs: 12 },
  ],
  overallStatus: 'pass',
  totalLatencyMs: 42,
  startedAt: 0,
};
const DIAG_RESULT: SystemDiagnosticResult = {
  timestamp: Date.now(),
  tests: [
    {
      id: 'diag-ai',
      category: 'ai',
      name: 'AI 连接',
      color: '#00d4ff',
      steps: [{ label: 'AI 端点', status: 'fail', detail: 'no model', latencyMs: null as unknown as number }],
      overallStatus: 'fail',
      totalLatencyMs: 88,
      startedAt: 0,
      suggestion: '请先配置可用模型',
    },
  ],
  summary: { total: 1, passed: 0, warned: 0, failed: 1, skipped: 0 },
  healthScore: 42,
  topIssues: ['AI 模型未配置'],
};

vi.mock('@yyc3-deepstack/core/connection-test-engine', () => ({
  runFullSystemDiagnostic: vi.fn(async () => DIAG_RESULT),
  testAIConnection: vi.fn(async () => CONN_PASS),
}));

/* ── 测试种子 ── */
function seedNodes() {
  const nodes: NodeData[] = [
    { id: 'GPU-A100-01', status: 'active', gpu: 92, mem: 70, temp: 65, model: 'LLaMA-70B', tasks: 3 },
    { id: 'GPU-A100-02', status: 'warning', gpu: 75, mem: 85, temp: 78, model: 'Qwen-72B', tasks: 2 },
    { id: 'GPU-A100-03', status: 'inactive', gpu: 5, mem: 10, temp: 35, model: '', tasks: 0 },
  ];
  useNodeSlice.setState({ nodes, lastSource: 'initialization', lastUpdateAt: new Date().toISOString() });
}

function seedConfiguredModel(): ConfiguredModel {
  return {
    id: 'zhipu-glm-4-flash',
    providerId: 'zhipu',
    providerLabel: 'Z.ai (智谱)',
    model: 'glm-4-flash',
    apiKey: 'sk-test',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    createdAt: Date.now(),
    lastUsed: null,
    status: 'unchecked',
  };
}

function resetStores() {
  localStorage.clear();
  useProviderSlice.setState({
    configuredModels: [],
    ollamaModels: [],
    ollamaLoading: false,
    ollamaError: null,
    activeModelId: null,
    testingIds: [],
  });
  seedNodes();
  useUIPrefsSlice.setState({ aiFloatPosition: { x: 100, y: 100 }, terminalHeight: 300 });
}

/** 打开主面板（点击浮动球） */
async function openPanel(isMobile = false) {
  render(<AIAssistant isMobile={isMobile} />);
  fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
  return screen.getByTestId('ai-assistant-close-btn');
}

const switchTab = (label: string) => {
  fireEvent.click(screen.getByText(label, { selector: 'button' }));
};

/** 断言存在叶子节点文本包含 target（防止祖先容器重复命中） */
function expectLeafText(target: string) {
  const hits = screen.getAllByText(
    (_, el) => Boolean(el) && el!.children.length === 0 && (el!.textContent ?? '').includes(target),
  );
  expect(hits.length).toBeGreaterThanOrEqual(1);
}

/** 断言存在按钮文本包含 target（按钮内含 svg 图标，非叶子节点） */
function expectButtonIncludes(target: string) {
  const hits = screen.getAllByText(
    (_, el) => el?.tagName === 'BUTTON' && (el.textContent ?? '').includes(target),
  );
  expect(hits.length).toBeGreaterThanOrEqual(1);
}

describe('AIAssistant 浮窗开合', () => {
  beforeEach(() => {
    cleanup();
    resetStores();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('关闭态浮动球：tooltip 桌面/移动位置差异；移动端尺寸 48', () => {
    const { container } = render(<AIAssistant isMobile={false} />);
    const btn = screen.getByTestId('ai-assistant-float-btn');
    expect(btn.getAttribute('style')).toContain('bottom: 24');
    expect(btn.getAttribute('style')).toContain('right: 24');
    expect(container.textContent).toContain('AI 智能助理 (⌘J)');

    cleanup();
    const mobile = render(<AIAssistant isMobile />);
    const mbtn = screen.getByTestId('ai-assistant-float-btn');
    expect(mbtn.getAttribute('style')).toContain('bottom: 80');
    expect(mbtn.getAttribute('style')).toContain('right: 16');
    void mobile;
  });

  it('打开面板：标题/5 个 Tab/欢迎消息/输入框占位；关闭按钮回到浮动球', () => {
    render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));

    expect(screen.getByText('AI 智能助理')).toBeTruthy();
    for (const tab of ['对话', '速览', '命令', '提示词', '配置']) {
      expect(screen.getByText(tab, { selector: 'button' })).toBeTruthy();
    }
    expectLeafText('CP-IM AI 智能助理');
    expect(screen.getByPlaceholderText('输入指令... (Enter 发送, Shift+Enter 换行)')).toBeTruthy();
    // 空输入 → 发送按钮禁用
    expect((screen.getByTestId('ai-assistant-send-btn') as HTMLButtonElement).disabled).toBe(true);

    // 关闭
    fireEvent.click(screen.getByTestId('ai-assistant-close-btn'));
    expect(screen.getByTestId('ai-assistant-float-btn')).toBeTruthy();
  });

  it('最大化切换（仅桌面）；移动端无最大化按钮', () => {
    openPanel(false);
    const maxBtn = screen.getByTestId('ai-assistant-maximize-btn');
    expect(maxBtn.getAttribute('title')).toBe('最大化');
    fireEvent.click(maxBtn);
    expect(screen.getByTestId('ai-assistant-maximize-btn').getAttribute('title')).toBe('还原');
    fireEvent.click(screen.getByTestId('ai-assistant-maximize-btn'));

    cleanup();
    render(<AIAssistant isMobile />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    expect(screen.queryByTestId('ai-assistant-maximize-btn')).toBeNull();
  });

  it('拖拽定位：头部 mousedown + document mousemove → 位置写回 ui-prefs 且面板 style 生效；isMobile 不触发', () => {
    const { container } = render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));

    const headerEl = container.querySelector('.cursor-grab')!;
    fireEvent.mouseDown(headerEl, { clientX: 0, clientY: 0 });
    fireEvent.mouseMove(document, { clientX: 500, clientY: 600 });
    fireEvent.mouseUp(document);

    // x = 100+500=600 → 钳到 1024-480-12=532；y = 100+600=700 → 钳到 768-640-12=116
    expect(useUIPrefsSlice.getState().aiFloatPosition).toEqual({ x: 532, y: 116 });
    const panel = container.querySelector('.fixed') as HTMLElement;
    expect(panel.style.left).toBe('532px');
    expect(panel.style.top).toBe('116px');

    // 移动端：拖拽被忽略
    cleanup();
    const mobile = render(<AIAssistant isMobile />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    fireEvent.mouseDown(mobile.container.querySelector('.fixed')!.firstElementChild!, { clientX: 0, clientY: 0 });
    fireEvent.mouseMove(document, { clientX: 500, clientY: 600 });
    fireEvent.mouseUp(document);
    expect(useUIPrefsSlice.getState().aiFloatPosition).toEqual({ x: 532, y: 116 });
  });
});

describe('AIAssistant Chat 全链路（fake timers）', () => {
  beforeEach(() => {
    cleanup();
    resetStores();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('Enter 发送 → typing 指示 → 2s 内 mock 回复（状态关键词 → 集群状态报告）', async () => {
    await openPanel(false);
    const input = screen.getByPlaceholderText('输入指令... (Enter 发送, Shift+Enter 换行)') as HTMLTextAreaElement;

    fireEvent.change(input, { target: { value: '查看集群状态' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // 用户消息上屏 + typing 指示
    expect(screen.getByText('查看集群状态')).toBeTruthy();
    expect(screen.getAllByText((_, el) => Boolean(el?.classList?.contains('animate-bounce'))).length).toBeGreaterThanOrEqual(1);

    // mock 延迟 800-2000ms → 推进后回复
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expectLeafText('集群状态报告');
    expectLeafText('GPU-A100-03 负载过高');
  });

  it('发送按钮链路 + mock 回复各关键词分支（部署/优化/安全/数据库/默认）', async () => {
    await openPanel(false);
    const input = screen.getByPlaceholderText('输入指令... (Enter 发送, Shift+Enter 换行)') as HTMLTextAreaElement;
    const send = screen.getByTestId('ai-assistant-send-btn') as HTMLButtonElement;

    const cases: Array<[string, string]> = [
      ['部署 DeepSeek 模型', '模型部署方案'],
      ['帮我优化系统配置', 'AI 优化建议'],
      ['执行安全审计', '安全审计摘要'],
      ['检查数据库健康', '数据库健康报告'],
      ['你好呀', '收到您的请求'],
    ];
    for (const [msg, expectKey] of cases) {
      fireEvent.change(input, { target: { value: msg } });
      expect(send.disabled).toBe(false);
      fireEvent.click(send);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
      expectLeafText(expectKey);
    }
    // 回复后输入已清空 → 按钮随空输入禁用（disabled = 空输入 || typing，真实行为）；重新键入恢复可用
    expect(send.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '再次输入' } });
    expect((screen.getByTestId('ai-assistant-send-btn') as HTMLButtonElement).disabled).toBe(false);
  });

  it('Shift+Enter 换行不发送；空输入不触发', () => {
    void openPanel;
    render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    const input = screen.getByPlaceholderText('输入指令... (Enter 发送, Shift+Enter 换行)') as HTMLTextAreaElement;

    fireEvent.change(input, { target: { value: '第一行' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    // 未发送：输入值未被清空（发送会立即置空）
    expect(input.value).toBe('第一行');

    // 空白输入 Enter 不发送
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('   ');
  });

  it('清空对话：替换为「对话已清空」占位消息', () => {
    void openPanel;
    render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    fireEvent.click(screen.getByTitle('清空对话'));
    expect(screen.getByText('对话已清空。请输入新的指令开始操作。')).toBeTruthy();
    expect(screen.queryByText((_, el) => Boolean(el) && el!.children.length === 0 && (el!.textContent ?? '').includes('CP-IM AI 智能助理'))).toBeNull();
  });

  it('助手消息复制按钮：点击后图标切换为 Check（copiedId 命中）', () => {
    void openPanel;
    const { container } = render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));

    const copyBtn = container.querySelector('.lucide-copy')!.closest('button')!;
    fireEvent.click(copyBtn);
    expect(container.querySelector('.lucide-check')).toBeTruthy();
  });
});

describe('AIAssistant 命令与提示词 Tab', () => {
  beforeEach(() => {
    cleanup();
    resetStores();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('命令 Tab：10 条命令全量；分类过滤；点击命令跳回对话并发送 action', async () => {
    await openPanel(false);
    switchTab('命令');

    expect(screen.getAllByTestId(/^cmd-cat-/)).toHaveLength(6);
    expect(screen.getByText('集群状态总览')).toBeTruthy();
    expect(screen.getByText('WebSocket 重连')).toBeTruthy();

    // 过滤「模型」分类 → 2 条
    fireEvent.click(screen.getByTestId('cmd-cat-model'));
    expect(screen.getByText('部署模型')).toBeTruthy();
    expect(screen.getByText('推理性能报告')).toBeTruthy();
    expect(screen.queryByText('集群状态总览')).toBeNull();

    // 过滤「数据」→ 数据库健康检查/存储空间分析
    fireEvent.click(screen.getByTestId('cmd-cat-data'));
    expect(screen.getByText('数据库健康检查')).toBeTruthy();
    expect(screen.queryByText('部署模型')).toBeNull();

    // 全部恢复
    fireEvent.click(screen.getByTestId('cmd-cat-all'));
    expect(screen.getByText('集群状态总览')).toBeTruthy();

    // 执行命令 → 切回对话 + 用户消息（action 文案）
    fireEvent.click(screen.getByText('集群状态总览'));
    expect(screen.getByText('查看当前集群所有节点的运行状态、GPU利用率和温度')).toBeTruthy();
    // typing 指示在（真实 timers 下 2s 内）
    await waitFor(() => {
      expectLeafText('集群状态报告');
    }, { timeout: 3000 });
  });

  it('速览 Tab 快捷操作：4 个入口点击同样触发命令执行', async () => {
    await openPanel(false);
    switchTab('速览');
    expect(screen.getByText('快捷操作')).toBeTruthy();
    fireEvent.click(screen.getByText('重启异常节点'));
    expect(screen.getByText('检测并重启所有状态异常的推理节点')).toBeTruthy();
  });

  it('提示词 Tab：5 个预设 + 当前项勾选 + 应用后系统消息 + 自定义编辑器字数', async () => {
    await openPanel(false);
    switchTab('提示词');

    expect(screen.getByText('系统提示词预设')).toBeTruthy();
    // 默认勾选第 5 个（智能运维助手）
    const defaultPreset = screen.getByText('智能运维助手').closest('div.cursor-pointer')!;
    expect(defaultPreset.querySelector('.lucide-check')).toBeTruthy();

    // 应用第 1 个 → 切回对话 + 系统消息
    fireEvent.click(screen.getByText('运维诊断专家'));
    expect(screen.getByText('✅ 已切换系统角色为「运维诊断专家」')).toBeTruthy();

    // 回到提示词 Tab：勾选已迁移
    switchTab('提示词');
    expect(screen.getByText('运维诊断专家').closest('div.cursor-pointer')!.querySelector('.lucide-check')).toBeTruthy();
    // 智能运维助手仍在列表中但勾选已迁移
    expect(screen.getByText('智能运维助手').closest('div.cursor-pointer')!.querySelector('.lucide-check')).toBeNull();

    // 自定义编辑器：预设 prompt 回显 + 字数统计
    const editor = screen.getByPlaceholderText('输入自定义系统提示词...') as HTMLTextAreaElement;
    expect(editor.value).toContain('运维诊断专家');
    expect(screen.getByText((_, el) => Boolean(el?.textContent?.startsWith('字数:')))).toBeTruthy();

    // 编辑自定义 prompt → 字数联动
    fireEvent.change(editor, { target: { value: '自定义角色' } });
    expectLeafText('字数: 5');
  });
});

describe('AIAssistant 速览 Tab（ws 打桩数据）', () => {
  beforeEach(() => {
    cleanup();
    resetStores();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('实时指标：QPS 千分位/延迟/活跃节点/连接状态', () => {
    void openPanel;
    const { container } = render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    switchTab('速览');

    expect(screen.getByText('系统实时指标')).toBeTruthy();
    expect(screen.getByText((_, el) => el?.children.length === 0 && /^4[,.]?200$/.test(el?.textContent ?? ''))).toBeTruthy();
    expect(screen.getByText('95.3ms')).toBeTruthy();
    // 活跃节点 1/3（种子仅 1 个 active；ws mock 只供指标，不改节点）
    expect(screen.getByText((_, el) => el?.children.length === 0 && el?.textContent === '1/3')).toBeTruthy();
    expect(screen.getByText('connected')).toBeTruthy();
    void container;
  });

  it('节点速览：状态/GPU/内存/温度色档 + 溢出提示「还有 N 个节点」', () => {
    const big: NodeData[] = Array.from({ length: 10 }, (_, i) => ({
      id: `NODE-${String(i + 1).padStart(2, '0')}`,
      status: i === 1 ? 'warning' : i === 2 ? 'inactive' : 'active',
      gpu: [95, 80, 60][i % 3],
      mem: i === 1 ? 90 : 50,
      temp: [80, 70, 50][i % 3],
      model: 'm',
      tasks: 1,
    }));
    useNodeSlice.setState({ nodes: big, lastSource: 'initialization', lastUpdateAt: new Date().toISOString() });

    render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    switchTab('速览');

    expect(screen.getByText('NODE-01')).toBeTruthy();
    expect(screen.getByText((_, el) => el?.children.length === 0 && el?.textContent?.includes('还有 2 个节点'))).toBeTruthy();
    // 高温/高 GPU title（色档值循环出现多次）
    expect(screen.getAllByTitle('GPU 95%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByTitle('80°C').length).toBeGreaterThanOrEqual(1);
  });

  it('节点为空：空态提示', () => {
    useNodeSlice.setState({ nodes: [], lastSource: 'initialization', lastUpdateAt: new Date().toISOString() });
    render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    switchTab('速览');
    expect(screen.getByText('暂无节点数据')).toBeTruthy();
    expect(screen.getByText('节点数据将通过 WebSocket 实时同步')).toBeTruthy();
  });

  it('一键全系统检测：mock 引擎结果渲染（健康评分/步骤明细/建议/待处理问题）', async () => {
    render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    switchTab('速览');

    fireEvent.click(screen.getByText('执行全系统连接诊断'));
    expect(screen.getByText('正在检测 AI / WebSocket / 网络...')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText('系统健康评分')).toBeTruthy();
    });
    expect(screen.getByText('42/100')).toBeTruthy();
    expect(screen.getByText('✅ 0 通过')).toBeTruthy();
    expect(screen.getByText('❌ 1 失败')).toBeTruthy();
    expect(screen.getByText('AI 连接')).toBeTruthy();
    expect(screen.getByText('88ms · 失败')).toBeTruthy();
    expectLeafText('请先配置可用模型');
    expect(screen.getByText('待处理问题')).toBeTruthy();
    expect(screen.getByText('• AI 模型未配置')).toBeTruthy();
    // 按钮复位
    expect(screen.getByText('执行全系统连接诊断')).toBeTruthy();
  });
});

describe('AIAssistant 配置 Tab（settings store 双向同步）', () => {
  beforeEach(() => {
    cleanup();
    resetStores();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('默认无模型：未选择模型提示 + 刷新按钮触发 Ollama 拉取 + 空态文案', async () => {
    await openPanel(false);
    switchTab('配置');

    expect(screen.getByText('未选择模型')).toBeTruthy();
    expect(screen.getByText('暂无可用模型，请前往「模型设置」页面添加')).toBeTruthy();

    const callsBefore = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByTitle('刷新 Ollama 模型列表'));
    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore);
    });
  });

  it('已配置模型：自动选中首个 + 模型列表按钮切换（写回 settings store）', async () => {
    useProviderSlice.setState({ configuredModels: [seedConfiguredModel()] });
    await openPanel(false);
    switchTab('配置');

    // 自动选中 effect → settings store aiModel = zhipu-glm-4-flash
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('yyc3_system_settings') ?? '{}');
      expect(saved.values?.aiModel).toBe('zhipu-glm-4-flash');
    });
    // 头部 + 模型按钮两处显示模型名
    expect(screen.getAllByText('glm-4-flash (Z.ai (智谱))').length).toBeGreaterThanOrEqual(2);

    // 列表按钮高亮当前选中
    const modelBtn = screen.getByTestId('model-btn-zhipu-glm-4-flash');
    expect(modelBtn.className).toContain('bg-[rgba(0,212,255,0.12)]');
    expect(modelBtn.textContent).toContain('Z.ai (智谱)');
  });

  it('API Key 输入：双向写入 settings store（localStorage 落盘）+ 显隐切换', () => {
    void openPanel;
    const { container } = render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    switchTab('配置');

    const keyInput = screen.getByPlaceholderText('sk-xxxxxxxxxxxxxxxxxxxxxxxx') as HTMLInputElement;
    expect(keyInput.getAttribute('type')).toBe('password');
    expect(container.textContent).toContain('未配置 Key，将使用本地模拟模式');

    fireEvent.change(keyInput, { target: { value: 'sk-shell-test' } });
    const saved = JSON.parse(localStorage.getItem('yyc3_system_settings') ?? '{}');
    expect(saved.values?.aiApiKey).toBe('sk-shell-test');
    expect(container.textContent).toContain('API Key 已配置');

    // 显示密钥
    fireEvent.click(screen.getByText('显示'));
    expect((screen.getByPlaceholderText('sk-xxxxxxxxxxxxxxxxxxxxxxxx') as HTMLInputElement).getAttribute('type')).toBe('text');
    fireEvent.click(screen.getByText('隐藏'));
    expect((screen.getByPlaceholderText('sk-xxxxxxxxxxxxxxxxxxxxxxxx') as HTMLInputElement).getAttribute('type')).toBe('password');
  });

  it('采样参数滑杆：三档联动写回 store + 恢复默认参数', () => {
    void openPanel;
    render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    switchTab('配置');

    const temp = screen.getByTitle('温度');
    fireEvent.change(temp, { target: { value: '1.5' } });
    expect(screen.getByText('1.50')).toBeTruthy();
    const saved1 = JSON.parse(localStorage.getItem('yyc3_system_settings') ?? '{}');
    expect(saved1.values?.aiTemperature).toBe('1.5');

    const topP = screen.getByTitle('核采样 Top-P');
    fireEvent.change(topP, { target: { value: '0.3' } });
    const saved2 = JSON.parse(localStorage.getItem('yyc3_system_settings') ?? '{}');
    expect(saved2.values?.aiTopP).toBe('0.3');

    const maxTokens = screen.getByTitle('最大 Token');
    fireEvent.change(maxTokens, { target: { value: '4096' } });
    const saved3 = JSON.parse(localStorage.getItem('yyc3_system_settings') ?? '{}');
    expect(saved3.values?.aiMaxTokens).toBe('4096');

    // 恢复默认
    fireEvent.click(screen.getByText('恢复默认参数'));
    expect(screen.getByText('0.70')).toBeTruthy();
    expect(screen.getByText('0.90')).toBeTruthy();
    expect(screen.getByText('2048')).toBeTruthy();
  });

  it('测试模型连接（引擎 mock pass）：按钮转「连接成功」+ 步骤明细', async () => {
    useProviderSlice.setState({ configuredModels: [seedConfiguredModel()] });
    await openPanel(false);
    switchTab('配置');

    fireEvent.click(screen.getByText('测试模型连接'));
    expect(screen.getByText('测试连接中...')).toBeTruthy();

    await waitFor(() => {
      expectButtonIncludes('连接成功');
    });
    expectButtonIncludes('(42ms)');
    // 步骤明细两条 pass
    expect(screen.getByText('网络可达性')).toBeTruthy();
    expect(screen.getByText('认证校验')).toBeTruthy();
    expect(screen.getAllByText('10ms').length).toBeGreaterThanOrEqual(1);
  });

  it('测试模型连接（引擎 reject）：catch 分支错误消息随状态渲染在结果区（connTestResult 死状态修复回归）', async () => {
    const { testAIConnection } = await import('@yyc3-deepstack/core/connection-test-engine');
    vi.mocked(testAIConnection).mockRejectedValueOnce(new Error('request timeout after 30s'));

    useProviderSlice.setState({ configuredModels: [seedConfiguredModel()] });
    await openPanel(false);
    switchTab('配置');

    fireEvent.click(screen.getByText('测试模型连接'));
    await waitFor(() => {
      expectButtonIncludes('连接失败');
    });
    // 修复前：错误消息（含「连接超时…」）仅写入 state，UI 从不渲染，用户只见「连接失败」无原因
    expect(screen.getByTestId('conn-test-result-msg').textContent).toBe('连接超时，请检查网络或服务地址');

    // 非 timeout 错误 → 直接展示原始消息（三元 else 分支）
    vi.mocked(testAIConnection).mockRejectedValueOnce(new Error('ECONNREFUSED 127.0.0.1:11434'));
    fireEvent.click(screen.getByText('连接失败').closest('button')!);
    await waitFor(() => {
      expect(screen.getByTestId('conn-test-result-msg').textContent).toBe('ECONNREFUSED 127.0.0.1:11434');
    });
  });

  it('一键诊断引擎 reject：console.error 捕获，按钮复位不崩溃', async () => {
    const { runFullSystemDiagnostic } = await import('@yyc3-deepstack/core/connection-test-engine');
    vi.mocked(runFullSystemDiagnostic).mockRejectedValueOnce(new Error('diag network down'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    switchTab('速览');
    fireEvent.click(screen.getByText('执行全系统连接诊断'));
    await waitFor(() => {
      expect(errSpy).toHaveBeenCalled();
    });
    // diagRunning 复位
    expect(screen.getByText('执行全系统连接诊断')).toBeTruthy();
  });

  it('ollamaLoading 中：刷新按钮禁用 + 加载文案（模型行加载态）', () => {
    void openPanel;
    useProviderSlice.setState({ ollamaLoading: true });
    render(<AIAssistant isMobile={false} />);
    fireEvent.click(screen.getByTestId('ai-assistant-float-btn'));
    switchTab('配置');
    expect(screen.getByText('正在检测 Ollama 本地模型...')).toBeTruthy();
    expect((screen.getByTitle('刷新 Ollama 模型列表') as HTMLButtonElement).disabled).toBe(true);
  });

  it('测试模型连接（引擎 fail）：按钮转「连接失败」', async () => {
    const { testAIConnection } = await import('@yyc3-deepstack/core/connection-test-engine');
    vi.mocked(testAIConnection).mockResolvedValueOnce({ ...CONN_PASS, overallStatus: 'fail' });

    useProviderSlice.setState({ configuredModels: [seedConfiguredModel()] });
    await openPanel(false);
    switchTab('配置');

    fireEvent.click(screen.getByText('测试模型连接'));
    await waitFor(() => {
      expect(screen.getByText('连接失败')).toBeTruthy();
    });
  });
});
