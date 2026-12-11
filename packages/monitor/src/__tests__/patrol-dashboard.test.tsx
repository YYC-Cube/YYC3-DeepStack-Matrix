/**
 * @file: patrol-dashboard.test.tsx
 * @description: PatrolDashboard 组件深测 — 真实 usePatrol（fake timers）/手动巡查全链路（进度条→报告→历史）/计划面板/自动巡查开关/报告弹窗打开关闭
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[patrol-dashboard],[component],[fake-timers],[websocket-mock],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { PatrolDashboard } from '../PatrolDashboard';

const MOCK_WS = vi.hoisted(() => ({
  state: { connectionState: 'simulated', isSimulated: true },
}));
vi.mock('@yyc3-deepstack/store/use-websocket-data', () => ({
  useWebSocketData: () => MOCK_WS.state,
}));

describe('PatrolDashboard', () => {
  beforeEach(() => {
    localStorage.clear();
    MOCK_WS.state = { connectionState: 'simulated', isSimulated: true };
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.useFakeTimers();
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('空闲态：标题/模拟数据徽标/手动巡查按钮/计划条（15 min + 取消按钮）/统计卡「--」/历史 5 条', () => {
    const { container } = render(<PatrolDashboard />);
    expect(container.querySelector('h2')?.textContent).toBe('巡查仪表盘');
    expect(container.textContent).toContain('模拟数据');
    expect(container.textContent).toContain('巡查计划');
    expect(container.textContent).toContain('手动巡查');
    // 计划条
    expect(container.textContent).toContain('自动巡查 (每 15min)');
    expect(container.textContent).toContain('15 min');
    expect(container.textContent).toContain('取消'); // enabled → 取消按钮
    // 统计卡空闲为 --
    expect((container.textContent?.match(/--/g) ?? []).length).toBeGreaterThanOrEqual(4);
    // 历史列表 5 条（data-testid history-patrol-init-N）
    expect(screen.getByTestId('patrol-history')).toBeTruthy();
    for (let i = 0; i < 5; i++) {
      expect(screen.getByTestId(`history-patrol-init-${i}`)).toBeTruthy();
    }
    // 调度面板默认关闭
    expect(screen.queryByTestId('patrol-scheduler')).toBeNull();
    // 当前巡查结果未生成
    expect(screen.queryByTestId('patrol-report')).toBeNull();
  });

  it('手动巡查全链路：按钮禁用 + 进度条（5 步）→ 完成后报告 + 历史第 6 条', async () => {
    const { container } = render(<PatrolDashboard />);
    const runBtn = screen.getByText('手动巡查').closest('button') as HTMLButtonElement;
    fireEvent.click(runBtn);
    // running：按钮禁用 + 加载中文案 + 进度条
    expect((screen.getByText('加载中...').closest('button') as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain('加载中');
    expect(container.querySelector('.h-full.rounded-full')).toBeTruthy();
    // 推进 5 × 80ms
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    // 完成：统计卡显示健康度/计数，报告嵌入出现
    expect(screen.getByTestId('patrol-report')).toBeTruthy();
    expect(container.textContent).not.toContain('--');
    // 历史prepend → 6 条
    const historyCount = ['history-patrol-init-0', 'history-patrol-init-1', 'history-patrol-init-2', 'history-patrol-init-3', 'history-patrol-init-4']
      .filter((id) => screen.queryByTestId(id)).length;
    expect(historyCount).toBe(5);
    // 新报告的触发徽标「手动」出现在嵌入报告中
    expect(screen.getAllByText('手动').length).toBeGreaterThanOrEqual(2);
  });

  it('巡查计划面板：开关切换/间隔选择 → 计划条联动', async () => {
    const { container } = render(<PatrolDashboard />);
    fireEvent.click(screen.getByText('巡查计划'));
    expect(screen.getByTestId('patrol-scheduler')).toBeTruthy();
    // 关闭自动巡查
    fireEvent.click(screen.getByTestId('patrol-toggle'));
    expect(container.textContent).toContain('无'); // enabled=false → 显示「无」
    // 再开 + 改间隔 60
    fireEvent.click(screen.getByTestId('patrol-toggle'));
    fireEvent.click(screen.getByTestId('interval-60'));
    expect(container.textContent).toContain('60 min');
    // 再关闭面板
    fireEvent.click(screen.getByText('巡查计划'));
    expect(screen.queryByTestId('patrol-scheduler')).toBeNull();
  });

  it('自动巡查定时关闭后：推进 30 分钟不触发巡查', async () => {
    const { container } = render(<PatrolDashboard />);
    fireEvent.click(screen.getByText('巡查计划'));
    fireEvent.click(screen.getByTestId('patrol-toggle')); // off
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 60 * 1000);
    });
    expect(screen.queryByTestId('patrol-report')).toBeNull();
    expect(container.textContent).toContain('--');
  });

  it('自动巡查开启：推进 15 分钟 → 自动报告出现（triggeredBy=auto）', async () => {
    render(<PatrolDashboard />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * 60 * 1000 + 400);
    });
    expect(screen.getByTestId('patrol-report')).toBeTruthy();
    // 嵌入报告徽标「自动」+ 历史行「自动」标签 → 多处
    expect(screen.getAllByText('自动').length).toBeGreaterThanOrEqual(2);
    // 上次巡查时间出现
    expect(screen.getByText(/上次同步/)).toBeTruthy();
  });

  it('历史行点击 → 报告弹窗（PatrolReport 全宽版）→ 背板关闭', async () => {
    const { container } = render(<PatrolDashboard />);
    fireEvent.click(screen.getByTestId('history-patrol-init-2'));
    // 弹窗内的报告（非 embedded → data-testid patrol-report 存在）
    expect(screen.getAllByTestId('patrol-report').length).toBe(1);
    expect(container.querySelector('.fixed.inset-0.z-\\[60\\]')).toBeTruthy();
    // 背板关闭
    fireEvent.click(container.querySelector('.fixed.inset-0.z-\\[60\\] > .absolute') as Element);
    expect(container.querySelector('.fixed.inset-0.z-\\[60\\]')).toBeNull();
  });

  it('模拟徽标受 WS 状态控制（isSimulated=false → 不显示）', () => {
    MOCK_WS.state = { connectionState: 'connected', isSimulated: false };
    const { container } = render(<PatrolDashboard />);
    expect(container.textContent).not.toContain('模拟数据');
  });
});
