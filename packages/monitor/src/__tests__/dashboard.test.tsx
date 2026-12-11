/**
 * @file: dashboard.test.tsx
 * @description: Dashboard 组件深测 — 连接状态五态（null/connected/connecting/reconnecting/disconnected/simulated）/统计卡/节点矩阵增删查看/模型状态条/实时操作流/移动端 Tab 切换/路由跳转
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[dashboard],[component],[websocket-context],[react-router],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { MemoryRouter, Route, Routes } from 'react-router';
import { cleanup, fireEvent, render, screen } from './rtl';
import { Dashboard } from '../Dashboard';
import { ViewContext, WebSocketContext } from '@yyc3-deepstack/core/view-context';
import { useNodeSlice } from '@yyc3-deepstack/store/node-slice';
import { useProviderSlice } from '@yyc3-deepstack/store/provider-slice';
import { useFollowUpSlice } from '@yyc3-deepstack/store/follow-up-slice';
import type { ViewState, WebSocketDataState } from '@yyc3-deepstack/core/types';

// recharts ResponsiveContainer 依赖 ResizeObserver；jsdom 缺失 → 极简桩
if (typeof globalThis.ResizeObserver === 'undefined') {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
}

const WS_BASE: WebSocketDataState = {
  connectionState: 'connected',
  liveQPS: 4200,
  qpsTrend: '+8.8%',
  liveLatency: 30,
  latencyTrend: '-1%',
  tokenThroughput: '200K/s',
  storageUsed: '15TB',
  throughputHistory: [
    { time: '10.001', qps: 3800, latency: 48, tokens: 138000 },
    { time: '10.002', qps: 3900, latency: 47, tokens: 139000 },
  ],
  reconnectCount: 0,
} as unknown as WebSocketDataState;

function renderDashboard(ws: WebSocketDataState | null = null, view: ViewState | null = null) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <WebSocketContext.Provider value={ws}>
        <ViewContext.Provider value={view}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/audit" element={<div data-testid="audit-page">审计页</div>} />
            <Route path="/follow-up" element={<div data-testid="followup-page">跟进步</div>} />
          </Routes>
        </ViewContext.Provider>
      </WebSocketContext.Provider>
    </MemoryRouter>,
  );
}

describe('Dashboard', () => {
  beforeEach(async () => {
    localStorage.clear();
    // provider-slice 模块加载副作用（100ms 后 fetchOllamaModels）→ fetch 桩避免真实网络
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ models: [] }), { status: 200 })));
    vi.spyOn(toast, 'success').mockImplementation(() => undefined as never);
    vi.spyOn(toast, 'info').mockImplementation(() => undefined as never);
    useProviderSlice.setState({
      configuredModels: [],
      testingIds: [],
      ollamaModels: [],
      ollamaLoading: false,
      ollamaError: null,
      activeModelId: null,
    });
    useFollowUpSlice.setState({ followUps: [] });
    await new Promise((r) => setTimeout(r, 130)); // 等 provider-slice 挂载定时器落定
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('无 WS 上下文（null）：默认指标 3842/48ms/138K/s/12.8TB + 「等待连接...」提示 + 重连按钮无效', () => {
    const { container } = renderDashboard(null);
    const text = container.textContent ?? '';
    expect(text).toContain('3,842'); // liveQPS 默认 3842 → toLocaleString
    expect(text).toContain('48ms');
    expect(text).toContain('138K/s');
    expect(text).toContain('12.8TB');
    expect(text).toContain('等待连接...');
    expect(text).toContain('QPS: 3,842');
    // 节点派生指标：默认 9 节点（8 活跃）→ activeRatio 8/9，avgGpu = 74.6
    expect(text).toContain('8/9');
    expect(text).toContain('74.6%');
    // 重连按钮存在但 ws 为 null → 点击无 toast（manualReconnect 不存在）
    const reconnect = screen.getByText('重连').closest('button') as HTMLButtonElement;
    fireEvent.click(reconnect);
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('connected：已连接文案/通道质量（30ms → 优）/WS 值替换默认/图表卡标题', () => {
    const { container } = renderDashboard(WS_BASE);
    const text = container.textContent ?? '';
    expect(text).toContain('● 已连接');
    expect(text).toContain('通道质量');
    expect(text).toContain('优'); // 30ms < 50
    expect(text).toContain('延迟: 30ms');
    expect(text).toContain('QPS: 4,200');
    expect(text).toContain('200K/s');
    expect(text).not.toContain('等待连接...');
    expect(text).toContain('推理吞吐量趋势');
    expect(text).toContain('模型负载分布');
  });

  it('connected 通道质量分档：80ms → 良；150ms → 差', () => {
    const first = renderDashboard({ ...WS_BASE, liveLatency: 80 } as WebSocketDataState);
    expect(screen.getByText('良')).toBeTruthy();
    first.unmount();
    cleanup();
    const second = renderDashboard({ ...WS_BASE, liveLatency: 150 } as WebSocketDataState);
    expect(screen.getByText('差')).toBeTruthy();
    second.unmount();
  });

  it('disconnected：断开文案 + 重连按钮触发 manualReconnect + toast.info', () => {
    const manualReconnect = vi.fn();
    renderDashboard({ ...WS_BASE, connectionState: 'disconnected', manualReconnect } as unknown as WebSocketDataState);
    expect(screen.getByText('✕ 已断开')).toBeTruthy();
    expect(screen.getByText('WebSocket 未连接 — 数据为模拟值')).toBeTruthy();
    fireEvent.click(screen.getByText('重连').closest('button') as HTMLButtonElement);
    expect(manualReconnect).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith('正在尝试重新连接...', expect.objectContaining({ style: expect.anything() }));
  });

  it('connecting/reconnecting/simulated 三态文案与徽标', () => {
    const r1 = renderDashboard({ ...WS_BASE, connectionState: 'connecting' } as WebSocketDataState);
    expect(r1.container.textContent).toContain('◌ 连接中...');
    r1.unmount();
    cleanup();

    const r2 = renderDashboard({ ...WS_BASE, connectionState: 'reconnecting' } as WebSocketDataState);
    expect(r2.container.textContent).toContain('◌ 重连中...');
    expect(r2.container.textContent).toContain('正在尝试重新连接...');
    r2.unmount();
    cleanup();

    const r3 = renderDashboard({ ...WS_BASE, connectionState: 'simulated' } as WebSocketDataState);
    expect(r3.container.textContent).toContain('◇ 模拟模式');
    expect(r3.container.textContent).toContain('使用模拟数据 — 可在设置中配置 WebSocket');
    r3.unmount();
  });

  it('模型状态条三态：未配置 / 测试中 (n/total) / 活跃模型名', () => {
    const { container, unmount } = renderDashboard(null);
    expect(container.textContent).toContain('未配置模型');
    unmount();
    cleanup();

    useProviderSlice.setState({
      configuredModels: [{
        id: 'cm-1', providerId: 'zhipu', providerLabel: 'Z.ai (智谱)', model: 'glm-5',
        apiKey: 'k', baseUrl: 'https://x', createdAt: 1, lastUsed: null, status: 'active',
      }],
      testingIds: ['cm-1'],
    });
    const r2 = renderDashboard(null);
    expect(r2.container.textContent).toContain('测试中 (1/1)');
    r2.unmount();
    cleanup();

    useProviderSlice.setState({ testingIds: [] });
    const r3 = renderDashboard(null);
    expect(r3.container.textContent).toContain('glm-5');
    r3.unmount();
  });

  it('统计卡：活跃节点/GPU/Token/存储标签 + 趋势徽标', () => {
    const { container } = renderDashboard(null);
    expect(container.textContent).toContain('活跃节点');
    expect(container.textContent).toContain('GPU 利用率');
    expect(container.textContent).toContain('Token 吞吐量');
    expect(container.textContent).toContain('存储占用');
    expect(container.textContent).toContain('+12.3%');
    expect(container.textContent).toContain('-5.2%');
  });

  it('节点矩阵：节点卡渲染 + 点击开详情弹窗（遮罩关闭）+ 添加节点入列 + toast', () => {
    const { container } = renderDashboard(null);
    expect(container.textContent).toContain('GPU-A100-01');
    expect(container.textContent).toContain('GPU-H100-01');
    expect(container.textContent).toContain('LLaMA-70B');
    expect(container.textContent).toContain('87%');
    expect(screen.queryByText('历史负载趋势')).toBeNull();

    // 点击节点 → NodeDetailModal
    fireEvent.click(screen.getByText('GPU-A100-01'));
    expect(screen.getByText('历史负载趋势')).toBeTruthy();
    // 遮罩（modal root 内的 absolute 背板）点击关闭
    fireEvent.click(container.querySelector('div.fixed > div.absolute') as Element);
    expect(screen.queryByText('历史负载趋势')).toBeNull();

    // 添加节点 → node-slice 增加一条 inactive 节点 + toast
    const before = useNodeSlice.getState().nodes.length;
    fireEvent.click(screen.getByText('添加节点'));
    const after = useNodeSlice.getState().nodes.length;
    expect(after).toBe(before + 1);
    const added = useNodeSlice.getState().nodes[after - 1];
    expect(added.status).toBe('inactive');
    expect(added.id).toMatch(/^GPU-/);
    expect(toast.success).toHaveBeenCalledWith(
      `节点 ${added.id} 已添加`,
      expect.objectContaining({ style: expect.anything() }),
    );
    // 活跃比更新 8/9 → 8/10
    expect(container.textContent).toContain('8/10');
  });

  it('实时操作流：5 条种子记录渲染 + 查看全部 → /audit 路由', () => {
    const { container } = renderDashboard(null);
    expect(container.textContent).toContain('实时操作流');
    expect(container.textContent).toContain('模型部署');
    expect(container.textContent).toContain('DeepSeek-V3 → GPU-A100-03');
    expect(container.textContent).toContain('告警处理');
    expect(container.textContent).toContain('14:28:32');
    expect(container.textContent).toContain('完成');
    expect(container.textContent).toContain('进行中');
    expect(container.textContent).toContain('等待');
    expect(container.textContent).toContain('告警');

    fireEvent.click(screen.getByText('查看全部 →'));
    expect(screen.getByTestId('audit-page')).toBeTruthy();
  });

  it('桌面端布局：三个分析卡（雷达/对比/预测）+ 周期按钮 1H/6H/24H/7D + 全屏按钮', () => {
    const { container } = renderDashboard(null);
    expect(container.textContent).toContain('模型性能雷达');
    expect(container.textContent).toContain('模型性能对比');
    expect(container.textContent).toContain('负载预测');
    expect(container.textContent).toContain('AI 预测');
    for (const p of ['1H', '6H', '24H', '7D']) {
      expect(screen.getByText(p)).toBeTruthy();
    }
    expect(container.querySelector('button[title="全屏"]')).toBeTruthy();
  });

  it('移动端布局（ViewContext.isMobile）：Tab 切换 + 指示点 + 周期仅 24H/7D', () => {
    const { container } = renderDashboard(null, { isMobile: true } as ViewState);
    // 桌面三卡标题不再并排出现
    expect(container.textContent).not.toContain('模型性能雷达');
    expect(screen.getByText('性能雷达')).toBeTruthy();
    expect(screen.getByText('模型对比')).toBeTruthy();
    expect(screen.getByText('负载预测')).toBeTruthy();
    expect(screen.queryByText('1H')).toBeNull();
    expect(screen.getByText('24H')).toBeTruthy();
    expect(screen.getByText('7D')).toBeTruthy();
    expect(container.querySelector('button[title="全屏"]')).toBeNull();
    expect(screen.queryByText('全景')).toBeNull();

    // 指示点 3 个
    const dots = container.querySelectorAll('.rounded-full.transition-all.duration-300');
    expect(dots.length).toBe(3);

    // 切换 Tab → 模型对比激活（按钮仍在，雷达 Tab 仍在）
    fireEvent.click(screen.getByText('模型对比'));
    expect(screen.getByText('性能雷达')).toBeTruthy();
  });

  it('AlertBanner 集成：critical 告警横幅显示标题 + 指标；点击跳 /follow-up', () => {
    useFollowUpSlice.setState({
      followUps: [
        { id: 'fu-901', taskId: 'T1', taskName: 'GPU 温度临界告警', assignee: '', assigneeName: '值班员', priority: 'critical', status: 'pending', dueDate: Date.now() + 86400000, createdAt: Date.now(), updatedAt: Date.now(), category: 'maintenance' },
      ],
    });
    const { container } = renderDashboard(null);
    expect(container.textContent).toContain('GPU 温度临界告警');
    fireEvent.click(screen.getByTestId('alert-banner'));
    expect(screen.getByTestId('followup-page')).toBeTruthy();
  });
});
