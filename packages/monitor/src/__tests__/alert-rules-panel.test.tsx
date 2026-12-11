/**
 * @file: alert-rules-panel.test.tsx
 * @description: AlertRulesPanel 组件深测 — WS 状态徽标/统计条/规则卡操作/严重度过滤/详情抽屉/编辑回填链路/事件确认解决/live 告警入列
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[alert-rules-panel],[component],[websocket-mock],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { AlertRulesPanel } from '../AlertRulesPanel';

// WebSocket hook 打桩：连接状态 simulated + live 节点按用例控制
const MOCK_WS = vi.hoisted(() => ({
  state: {
    connectionState: 'simulated',
    isSimulated: true,
    nodes: [] as { id: string; gpu: number; mem: number; temp: number; status: string }[],
    liveLatency: null as number | null,
  },
}));

vi.mock('@yyc3-deepstack/store/use-websocket-data', () => ({
  useWebSocketData: () => MOCK_WS.state,
}));

describe('AlertRulesPanel', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    MOCK_WS.state = {
      connectionState: 'simulated',
      isSimulated: true,
      nodes: [],
      liveLatency: null,
    };
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('渲染：标题/副标题/WS 模拟数据徽标/创建按钮/统计条默认口径', () => {
    const { container } = render(<AlertRulesPanel />);
    expect(container.querySelector('h1')?.textContent).toBe('智能告警规则');
    expect(screen.getByText('自定义阈值 · 告警聚合去重 · 升级机制 · 历史告警')).toBeTruthy();
    expect(screen.getByText('Simulated Data')).toBeTruthy();
    expect(screen.getByTestId('create-rule-btn').textContent).toContain('新建规则');
    // 统计条：6 规则/5 启用/4 未解决/1 严重
    const statValues = (label: string) => {
      const labelEl = screen.getByText(label);
      return labelEl.parentElement!.nextElementSibling?.textContent;
    };
    expect(statValues('总规则数')).toBe('6');
    expect(statValues('启用规则')).toBe('5');
    expect(statValues('未解决事件')).toBe('4');
    expect(statValues('严重事件')).toBe('1');
    // 规则视图默认：6 张规则卡 + 空详情提示
    expect(screen.getByText('GPU 利用率过高')).toBeTruthy();
    expect(screen.getByText('内存使用率过高')).toBeTruthy();
    expect(screen.getByText('选择一条规则查看详情')).toBeTruthy();
  });

  it('WS connected 状态 → 绿点 + WebSocket Connected 文案', () => {
    MOCK_WS.state = { ...MOCK_WS.state, connectionState: 'connected', isSimulated: false };
    render(<AlertRulesPanel />);
    expect(screen.getByText('WebSocket Connected')).toBeTruthy();
  });

  it('WS disconnected 状态 → Disconnected 文案', () => {
    MOCK_WS.state = { ...MOCK_WS.state, connectionState: 'disconnected', isSimulated: false };
    render(<AlertRulesPanel />);
    expect(screen.getByText('Disconnected')).toBeTruthy();
  });

  it('规则卡操作：切换启用（图标 title 翻转）→ 统计联动', () => {
    render(<AlertRulesPanel />);
    // rule-001 启用中 → title 为「禁用」
    const ruleCard = screen.getByText('GPU 利用率过高').closest('.cursor-pointer') as HTMLElement;
    const toggleBtn = ruleCard.querySelector('button[title="禁用"]') as HTMLButtonElement;
    expect(toggleBtn).toBeTruthy();
    fireEvent.click(toggleBtn);
    // 禁用后 title 变为「启用」，启用统计 5 → 4
    expect((ruleCard.querySelector('button[title="启用"]') as HTMLButtonElement)).toBeTruthy();
    const statValues = (label: string) => screen.getByText(label).parentElement!.nextElementSibling?.textContent;
    expect(statValues('启用规则')).toBe('4');
    // 再切回
    fireEvent.click(ruleCard.querySelector('button[title="启用"]') as HTMLButtonElement);
    expect(statValues('启用规则')).toBe('5');
  });

  it('删除规则：垃圾桶按钮直接移除（无确认弹窗）', () => {
    render(<AlertRulesPanel />);
    const ruleCard = screen.getByText('网络延迟异常').closest('.cursor-pointer') as HTMLElement;
    fireEvent.click(ruleCard.querySelector('button:last-child') as HTMLButtonElement);
    expect(screen.queryByText('网络延迟异常')).toBeNull();
    const statValues = (label: string) => screen.getByText(label).parentElement!.nextElementSibling?.textContent;
    expect(statValues('总规则数')).toBe('5');
  });

  it('严重度过滤：全部/严重/警告/信息；error 档缺失 i18n key 直接渲染 key 路径', () => {
    render(<AlertRulesPanel />);
    const countRules = () =>
      ['GPU 利用率过高', '推理延迟异常', '磁盘空间不足', '内存使用率过高', '错误率飙升', '网络延迟异常']
        .filter((n) => screen.queryByText(n)).length;

    // 默认全部 6
    expect(countRules()).toBe(6);
    fireEvent.click(screen.getByText('严重'));
    expect(countRules()).toBe(3);
    fireEvent.click(screen.getByText('警告'));
    expect(countRules()).toBe(2);
    fireEvent.click(screen.getByText('信息'));
    expect(countRules()).toBe(1);
    // TODO(defect): alerts i18n 缺失 severityError key → 过滤按钮渲染原始 key「alerts.severityError」
    fireEvent.click(screen.getByText('alerts.severityError'));
    expect(countRules()).toBe(0);
    fireEvent.click(screen.getByText('全部'));
    expect(countRules()).toBe(6);
  });

  it('选中规则 → 详情抽屉（阈值/聚合/去重/升级链/目标节点）→ 关闭回到空态', () => {
    const { container } = render(<AlertRulesPanel />);
    fireEvent.click(screen.getByText('GPU 利用率过高'));
    // 抽屉内容
    expect(screen.getByText('阈值配置')).toBeTruthy();
    expect(screen.getByText('gpu')).toBeTruthy();
    expect(screen.getByText('gt')).toBeTruthy();
    expect(screen.getByText('95%')).toBeTruthy();
    expect(screen.getByText('持续 300s')).toBeTruthy();
    expect(screen.getByText('时间窗口: 5m')).toBeTruthy();
    expect(screen.getByText('最大聚合数: 10')).toBeTruthy();
    expect(screen.getByText('冷却时间: 15m')).toBeTruthy();
    expect(screen.getByText('升级策略')).toBeTruthy();
    expect(screen.getByText('延迟: 0m')).toBeTruthy();
    expect(screen.getByText('通知渠道: dashboard')).toBeTruthy();
    expect(screen.getByText('auto_scale_check')).toBeTruthy();
    expect(screen.getByText('目标节点')).toBeTruthy();
    // 3 个目标节点 chip
    expect(screen.getAllByText('GPU-A100-01').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('GPU-A100-02')).toBeTruthy();
    expect(screen.getByText('GPU-A100-03')).toBeTruthy();
    // 关闭抽屉（抽屉头部第一个按钮 = XCircle）→ 回到空态提示
    const drawerCard = container.querySelectorAll('.space-y-3')[0];
    void drawerCard;
    const closeBtn = screen.getByText('阈值配置').closest('.p-5')!.querySelector('button') as HTMLButtonElement;
    fireEvent.click(closeBtn);
    expect(screen.getByText('选择一条规则查看详情')).toBeTruthy();
  });

  it('聚合关闭规则（rule-003）详情显示「未启用」', () => {
    render(<AlertRulesPanel />);
    fireEvent.click(screen.getByText('磁盘空间不足'));
    // 聚合未启用 → 1 处「未启用」；去重启用（60m）
    expect(screen.getAllByText('未启用').length).toBe(1);
    expect(screen.getByText('冷却时间: 60m')).toBeTruthy();
    // 单条升级策略 L1（规则卡 chip 与抽屉徽标各一处）
    expect(screen.getAllByText('L1').length).toBeGreaterThanOrEqual(2);
    // 目标节点 NAS
    expect(screen.getByText('NAS-01')).toBeTruthy();
    expect(screen.getByText('NAS-02')).toBeTruthy();
  });

  it('编辑链路：铅笔按钮 → 弹窗回填 → 保存 → 列表更新并退出编辑', () => {
    render(<AlertRulesPanel />);
    const ruleCard = screen.getByText('GPU 利用率过高').closest('.cursor-pointer') as HTMLElement;
    fireEvent.click(ruleCard.querySelector('button[title="编辑规则"]') as HTMLButtonElement);
    // 弹窗编辑模式回填
    expect((document.querySelector('[data-testid="rule-name-input"]') as HTMLInputElement).value).toBe('GPU 利用率过高');
    expect(document.querySelector('h2')!.textContent).toBe('编辑告警规则');
    // 改名保存
    fireEvent.change(document.querySelector('[data-testid="rule-name-input"]')!, { target: { value: 'GPU 过热改名' } });
    fireEvent.click(document.querySelector('[data-testid="submit-rule-btn"]')!);
    expect(screen.getByText('GPU 过热改名')).toBeTruthy();
    expect(screen.queryByText('编辑告警规则')).toBeNull();
  });

  it('创建链路：新建规则 → 弹窗新建模式 → 提交 → 列表 +1', () => {
    render(<AlertRulesPanel />);
    fireEvent.click(screen.getByTestId('create-rule-btn'));
    expect(document.querySelector('h2')!.textContent).toBe('新建告警规则');
    fireEvent.change(document.querySelector('[data-testid="rule-name-input"]')!, { target: { value: '我的新规则' } });
    fireEvent.click(document.querySelector('[data-testid="submit-rule-btn"]')!);
    expect(screen.getByText('我的新规则')).toBeTruthy();
    const statValues = (label: string) => screen.getByText(label).parentElement!.nextElementSibling?.textContent;
    expect(statValues('总规则数')).toBe('7');
    expect(statValues('启用规则')).toBe('6');
  });

  it('事件视图：5 条事件/确认/解决按钮流转；解决后按钮消失', () => {
    render(<AlertRulesPanel />);
    fireEvent.click(screen.getByText('告警事件'));
    expect(screen.getByText('GPU-A100-03 利用率达到 98.2%，持续 5 分钟')).toBeTruthy();
    expect(screen.getByText('GPU-A100-04 网络延迟 145ms > 100ms')).toBeTruthy();
    // evt-001 未确认 → 有确认按钮；解决
    const evtRow = screen.getByText('GPU-A100-03 利用率达到 98.2%，持续 5 分钟').closest('.flex.items-center.gap-3') as HTMLElement;
    const ackBtn = evtRow.querySelector('button') as HTMLButtonElement;
    expect(ackBtn.textContent).toBe('确认');
    fireEvent.click(ackBtn);
    // 确认后按钮消失，仅剩解决
    expect(evtRow.querySelectorAll('button')).toHaveLength(1);
    expect(evtRow.querySelectorAll('button')[0].textContent).toBe('解决');
    fireEvent.click(evtRow.querySelectorAll('button')[0]);
    // 解决后无操作按钮
    expect(evtRow.querySelectorAll('button')).toHaveLength(0);
    const statValues = (label: string) => screen.getByText(label).parentElement!.nextElementSibling?.textContent;
    expect(statValues('未解决事件')).toBe('3');
  });

  it('live 评估入列：WS 推送命中阈值 → 事件视图出现 [WS] 告警', async () => {
    MOCK_WS.state = {
      ...MOCK_WS.state,
      connectionState: 'connected',
      isSimulated: false,
      nodes: [{ id: 'GPU-A100-01', gpu: 99, mem: 60, temp: 70, status: 'online' }],
      liveLatency: 2500,
    };
    const { container } = render(<AlertRulesPanel />);
    // 推进一个宏任务/微任务边界：upsertEvent 的 setState 落定
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.click(screen.getByText('告警事件'));
    expect(container.textContent).toContain('[WS] GPU-A100-01 gpu = 99.0 (阈值 gt 95%)');
    expect(container.textContent).toContain('[WS] GPU-A100-01 latency = 2500.0 (阈值 gt 2000ms)');
    // 未解决事件 4 → 6（2 条 live 告警）
    const statValues = (label: string) => screen.getByText(label).parentElement!.nextElementSibling?.textContent;
    expect(statValues('未解决事件')).toBe('6');
  });

  it('规则视图空态：过滤到 0 条 → 暂无告警规则文案', () => {
    render(<AlertRulesPanel />);
    fireEvent.click(screen.getByText('严重'));
    // 依次删除 3 条 critical 规则
    for (const name of ['GPU 利用率过高', '内存使用率过高', '错误率飙升']) {
      const card = screen.getByText(name).closest('.cursor-pointer') as HTMLElement;
      fireEvent.click(card.querySelector('button:last-child') as HTMLButtonElement);
    }
    expect(screen.getByText('暂无告警规则')).toBeTruthy();
  });
});
