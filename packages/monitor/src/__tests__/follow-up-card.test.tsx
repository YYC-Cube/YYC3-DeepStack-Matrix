/**
 * @file: follow-up-card.test.tsx
 * @description: FollowUpCard 组件深测 — 严重度四档/状态四档/时间前缀分支/metric 与标签/链路步数与展开/快捷动作回调/打开抽屉
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[follow-up-card],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { FollowUpCard } from '../FollowUpCard';
import type { FollowUpItem } from '@yyc3-deepstack/core/types';

const item = (over: Partial<FollowUpItem> = {}): FollowUpItem => ({
  id: 'AL-001',
  severity: 'critical',
  title: 'GPU-A100-03 推理延迟异常',
  source: 'GPU-A100-03',
  metric: '2,450ms > 2,000ms (阈值)',
  status: 'active',
  timestamp: Date.now() - 5 * 60000,
  chain: [
    { id: 'c1', time: '10:23:45', type: 'model_load', label: '模型加载', detail: '显存 68GB' },
    { id: 'c2', time: '10:24:15', type: 'alert_trigger', label: '延迟异常告警', detail: '超阈值', isCurrent: true },
    { id: 'c3', time: '10:24:30', type: 'auto_action', label: '系统自动降频', detail: 'Batch 16' },
  ],
  relatedAlerts: ['AL-000'],
  assignee: 'admin',
  tags: ['推理延迟', 'A100'],
  ...over,
});

const baseProps = () => ({
  item: item(),
  onOpenDrawer: vi.fn(),
  onQuickFix: vi.fn(),
  onMarkResolved: vi.fn(),
});

describe('FollowUpCard', () => {
  beforeEach(() => {
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('默认渲染：严重/活跃徽标 + 标题 + metric + 元信息（时间/来源/负责人/链路步数）+ 标签', () => {
    const { container } = render(<FollowUpCard {...baseProps()} />);
    expect(screen.getByTestId('followupcard-severity-label').textContent).toBe('严重');
    expect(screen.getByTestId('followupcard-status-label').textContent).toBe('活跃');
    expect(container.textContent).toContain('GPU-A100-03 推理延迟异常');
    expect(screen.getByTestId('followupcard-metric').textContent).toBe('2,450ms > 2,000ms (阈值)');
    expect(container.textContent).toContain('5 分钟前');
    expect(container.textContent).toContain('GPU-A100-03');
    expect(container.textContent).toContain('admin');
    expect(container.textContent).toContain('3 步操作链路');
    expect(container.textContent).toContain('推理延迟');
    expect(container.textContent).toContain('A100');
    // 快捷动作（compact 模式 5 个默认动作）
    expect(container.textContent).toContain('查看详情');
    expect(container.textContent).toContain('一键修复');
    expect(container.textContent).toContain('标记解决');
    // 展开区默认收起
    expect(container.textContent).not.toContain('操作链路\n');
    expect(screen.queryByText('模型加载')).toBeNull();
  });

  it('严重度四档徽标与状态四档徽标', () => {
    const rows: [FollowUpItem['severity'], string][] = [
      ['critical', '严重'], ['error', '错误'], ['warning', '警告'], ['info', '信息'],
    ];
    let last: ReturnType<typeof render> | null = null;
    for (const [sev, label] of rows) {
      last = render(<FollowUpCard {...baseProps()} item={item({ severity: sev, status: 'investigating' })} />);
      expect(screen.getByTestId('followupcard-severity-label').textContent).toBe(label);
      expect(screen.getByTestId('followupcard-status-label').textContent).toBe('排查中');
      cleanup();
    }
    // resolved / ignored 状态
    const r2 = render(<FollowUpCard {...baseProps()} item={item({ status: 'resolved' })} />);
    expect(screen.getByTestId('followupcard-status-label').textContent).toBe('已解决');
    r2.unmount();
    cleanup();
    const r3 = render(<FollowUpCard {...baseProps()} item={item({ status: 'ignored' })} />);
    expect(screen.getByTestId('followupcard-status-label').textContent).toBe('已忽略');
    void r3;
    void last;
  });

  it('时间前缀分支：刚刚 / N 分钟前 / N 小时前 / N 天前', () => {
    const rows: [number, string][] = [
      [30_000, '刚刚'],
      [5 * 60000, '5 分钟前'],
      [3 * 3600000, '3 小时前'],
      [2 * 24 * 3600000, '2 天前'],
    ];
    for (const [offset, expected] of rows) {
      const r = render(<FollowUpCard {...baseProps()} item={item({ timestamp: Date.now() - offset })} />);
      expect(r.container.textContent).toContain(expected);
      r.unmount();
      cleanup();
    }
  });

  it('onOpenDrawer 按钮：外部链接按钮触发 onOpenDrawer(item)', () => {
    const props = baseProps();
    render(<FollowUpCard {...props} />);
    fireEvent.click(screen.getByTitle('打开详情面板'));
    expect(props.onOpenDrawer).toHaveBeenCalledWith(props.item);
  });

  it('展开/收起：chevron 切换 + OperationChain 链路渲染（含当前节点环）', () => {
    const { container } = render(<FollowUpCard {...baseProps()} />);
    // 展开
    fireEvent.click(container.querySelector('button[title="打开详情面板"]')!.nextElementSibling as HTMLButtonElement);
    expect(container.textContent).toContain('操作链路');
    expect(container.textContent).toContain('模型加载');
    expect(container.textContent).toContain('延迟异常告警');
    expect(container.textContent).toContain('系统自动降频');
    expect(container.textContent).toContain('显存 68GB');
    // 收起
    fireEvent.click(container.querySelector('button[title="打开详情面板"]')!.nextElementSibling as HTMLButtonElement);
    expect(screen.queryByText('模型加载')).toBeNull();
  });

  it('无 chain / 无 tags / 无 assignee / 无 metric → 对应区块不渲染', () => {
    const { container } = render(
      <FollowUpCard
        {...baseProps()}
        item={item({ chain: [], tags: undefined, assignee: undefined, metric: undefined })}
      />,
    );
    expect(container.textContent).not.toContain('步操作链路');
    expect(screen.queryByTestId('followupcard-metric')).toBeNull();
    // 展开后无链路区
    fireEvent.click(container.querySelectorAll('button')[1]);
    expect(container.textContent).not.toContain('操作链路');
  });

  it('快捷动作回调：一键修复/标记解决 携带 item（统一 fake timers 驱动 600ms 延迟）', async () => {
    vi.useFakeTimers();
    const props = baseProps();
    const { container } = render(<FollowUpCard {...props} />);
    const buttons = Array.from(container.querySelectorAll('button'));
    const fixBtn = buttons.find((b) => b.textContent === '一键修复')!;
    const resolveBtn = buttons.find((b) => b.textContent === '标记解决')!;
    // 未推进定时器前不触发
    fireEvent.click(fixBtn);
    expect(props.onQuickFix).not.toHaveBeenCalled();
    fireEvent.click(resolveBtn);
    // advanceTimersByTimeAsync 会冲刷微任务（promise 续体里的 onClick）
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(props.onQuickFix).toHaveBeenCalledTimes(1);
    expect(props.onQuickFix.mock.calls[0][0].id).toBe(props.item.id);
    expect(props.onMarkResolved).toHaveBeenCalledTimes(1);
    expect(props.onMarkResolved.mock.calls[0][0].id).toBe(props.item.id);
    vi.useRealTimers();
  });

  it('compact 模式：内边距紧凑类', () => {
    const { container } = render(<FollowUpCard {...baseProps()} compact />);
    expect(container.querySelector('.p-3.pl-4')).toBeTruthy();
    const normal = render(<FollowUpCard {...baseProps()} />);
    expect(normal.container.querySelector('.p-4.pl-5')).toBeTruthy();
    normal.unmount();
  });
});
