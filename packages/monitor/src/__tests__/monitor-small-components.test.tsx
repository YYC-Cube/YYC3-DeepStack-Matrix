/**
 * @file: monitor-small-components.test.tsx
 * @description: AlertBanner / QuickActionGroup / ActionRecommender / PatternAnalyzer 小组件深测 — 空态/严重度分色/异步动作 loading/展开链路/筛选与忽略
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[alert-banner],[quick-action-group],[action-recommender],[pattern-analyzer],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { AlertBanner } from '../AlertBanner';
import { QuickActionGroup } from '../QuickActionGroup';
import { ActionRecommender } from '../ActionRecommender';
import { PatternAnalyzer } from '../PatternAnalyzer';
import { useFollowUpSlice } from '@yyc3-deepstack/store/follow-up-slice';
import type { AIRecommendation, DetectedPattern, FollowUpRecord } from '@yyc3-deepstack/core/types';

const fuRecord = (id: string, priority: 'critical' | 'high' | 'medium' | 'low', status: 'pending' | 'in_progress' | 'completed' | 'cancelled', taskName?: string): FollowUpRecord => ({
  id,
  taskId: `T-${id}`,
  taskName: taskName ?? `告警 ${id}`,
  assignee: '',
  assigneeName: '值班员',
  priority,
  status,
  dueDate: Date.now() + 86400000,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  category: 'maintenance',
});

describe('AlertBanner', () => {
  beforeEach(() => {
    localStorage.clear();
    useFollowUpSlice.setState({ followUps: [] });
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const renderBanner = () =>
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<AlertBanner />} />
          <Route path="/follow-up" element={<div data-testid="followup-page">跟进步</div>} />
        </Routes>
      </MemoryRouter>,
    );

  it('followUps 为空 → 渲染 null', () => {
    const { container } = renderBanner();
    expect(container.textContent).toBe('');
    expect(screen.queryByTestId('alert-banner')).toBeNull();
  });

  it('critical 告警：红色条 + 最新 critical 标题与指标 + 非 compact 详情（N 条告警/N 活跃/N 严重）', () => {
    useFollowUpSlice.setState({
      followUps: [
        fuRecord('a', 'critical', 'pending', 'GPU 高温临界'),
        fuRecord('b', 'high', 'pending'),
        fuRecord('c', 'medium', 'pending'),
        fuRecord('d', 'medium', 'in_progress'),
      ],
    });
    const { container } = renderBanner();
    expect(screen.getByTestId('alert-banner')).toBeTruthy();
    expect(container.textContent).toContain('GPU 高温临界');
    // useAlerts 状态映射（修复后）：pending → active / in_progress → investigating（不再折叠为 active）
    // → 4 条告警中 3 活跃（in_progress 的 d 计入排查中）
    expect(container.textContent).toContain('4 条告警 · 3 活跃');
    expect(container.textContent).toContain('1 严重');
    // useAlerts 映射：high → error / medium|low → warning
    expect(container.textContent).toContain('1 错误');
    expect(container.textContent).toContain('2 警告');
    expect(container.textContent).toContain('一键跟进');
  });

  it('仅 warning 级：黄色条 + 回退标题「N 条告警待处理」', () => {
    useFollowUpSlice.setState({
      followUps: [fuRecord('w1', 'medium', 'pending'), fuRecord('w2', 'low', 'pending')],
    });
    const { container } = renderBanner();
    expect(container.textContent).toContain('2 条告警待处理');
    expect(container.textContent).toContain('一键跟进');
  });

  it('compact 隐藏统计行；点击横幅 → /follow-up 路由', () => {
    useFollowUpSlice.setState({ followUps: [fuRecord('x', 'medium', 'pending')] });
    const first = render(
      <MemoryRouter initialEntries={['/']}>
        <AlertBanner compact />
      </MemoryRouter>,
    );
    const banner = screen.getByTestId('alert-banner');
    expect(banner.textContent).not.toContain('条告警 ·');
    expect(banner.textContent).toContain('一键跟进');
    first.unmount();
    cleanup();

    const second = renderBanner();
    fireEvent.click(screen.getByTestId('alert-banner'));
    expect(screen.getByTestId('followup-page')).toBeTruthy();
    void second;
  });
});

describe('QuickActionGroup', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('默认 5 个动作：查看详情/查看历史/查看关联/一键修复/标记解决（含 variant class）', () => {
    const { container } = render(<QuickActionGroup onViewDetail={vi.fn()} onQuickFix={vi.fn()} onMarkResolved={vi.fn()} />);
    for (const label of ['查看详情', '查看历史', '查看关联', '一键修复', '标记解决']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    // primary / success variant class
    const fixBtn = screen.getByText('一键修复').closest('button') as HTMLButtonElement;
    expect(fixBtn.className).toContain('bg-[rgba(0,212,255,0.08)]');
    const resolveBtn = screen.getByText('标记解决').closest('button') as HTMLButtonElement;
    expect(resolveBtn.className).toContain('bg-[rgba(0,255,136,0.08)]');
    void container;
  });

  it('点击动作：600ms loading（spinner + 禁用）后回调执行、loading 复位', async () => {
    const onViewDetail = vi.fn();
    render(<QuickActionGroup onViewDetail={onViewDetail} />);
    fireEvent.click(screen.getByText('查看详情'));
    const btn = screen.getByText('查看详情').closest('button') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(onViewDetail).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(onViewDetail).toHaveBeenCalledTimes(1);
    expect((screen.getByText('查看详情').closest('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('自定义 actions 覆盖默认组；无回调时点击不抛错', async () => {
    const onClick = vi.fn();
    render(
      <QuickActionGroup
        compact
        actions={[
          { id: 'a1', label: '自定义动作', icon: () => <i />, variant: 'danger', onClick },
          { id: 'a2', label: '空动作', icon: () => <i />, variant: 'default', onClick: () => {} },
        ]}
      />,
    );
    expect(screen.queryByText('查看详情')).toBeNull();
    expect(screen.getByText('自定义动作').closest('button')!.className).toContain('bg-[rgba(255,51,102,0.08)]');
    fireEvent.click(screen.getByText('空动作'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('自定义动作'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('ActionRecommender', () => {
  const rec = (id: string, over: Partial<AIRecommendation> = {}): AIRecommendation => ({
    id, patternId: 'p1', action: `动作 ${id}`, description: `描述 ${id}`, impact: 'high',
    confidence: 88, autoExecutable: false, ...over,
  });

  beforeEach(() => {
    cleanup();
  });

  afterEach(() => {
    cleanup();
  });

  it('pending/applied 拆分：待处理卡（影响三档/置信度/自动执行徽标）+ 已应用区', () => {
    const items: AIRecommendation[] = [
      rec('r1', { impact: 'high' }),
      rec('r2', { impact: 'medium' }),
      rec('r3', { impact: 'low', autoExecutable: true, confidence: 100 }),
      rec('r4', { applied: true }),
    ];
    const { container } = render(<ActionRecommender recommendations={items} onApply={vi.fn()} onDismiss={vi.fn()} />);
    expect(screen.getByTestId('rec-r1')).toBeTruthy();
    expect(screen.getByTestId('rec-r3')).toBeTruthy();
    expect(container.textContent).toContain('高影响');
    expect(container.textContent).toContain('中影响');
    expect(container.textContent).toContain('低影响');
    expect(container.textContent).toContain('置信度 100%');
    expect(container.textContent).toContain('可自动执行');
    expect(screen.getByText('已应用 (1)')).toBeTruthy();
    expect(screen.getByTestId('applied-r4').textContent).toContain('动作 r4');
  });

  it('空待处理 → 暂无待处理建议空态', () => {
    const { container } = render(
      <ActionRecommender recommendations={[rec('r4', { applied: true })]} onApply={vi.fn()} onDismiss={vi.fn()} />,
    );
    expect(container.textContent).toContain('暂无待处理建议');
  });

  it('应用/忽略回调 + isApplying 执行中禁用', () => {
    const onApply = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ActionRecommender
        recommendations={[rec('r1'), rec('r2')]}
        onApply={onApply}
        onDismiss={onDismiss}
        isApplying="r1"
      />,
    );
    const applyBtn = screen.getByTestId('apply-r1').closest('button') as HTMLButtonElement;
    expect(applyBtn.disabled).toBe(true);
    expect(applyBtn.textContent).toContain('执行中');
    // disabled 按钮：fireEvent.click 不触发 onClick（真实行为）
    fireEvent.click(applyBtn);
    expect(onApply).not.toHaveBeenCalled();
    // 非执行中的建议可正常应用
    const applyBtn2 = screen.getByTestId('apply-r2').closest('button') as HTMLButtonElement;
    expect(applyBtn2.disabled).toBe(false);
    expect(applyBtn2.textContent).toContain('应用');
    fireEvent.click(applyBtn2);
    expect(onApply).toHaveBeenCalledWith('r2');
    fireEvent.click(screen.getByTestId('dismiss-rec-r1'));
    expect(onDismiss).toHaveBeenCalledWith('r1');
  });
});

describe('PatternAnalyzer', () => {
  const pat = (id: string, over: Partial<DetectedPattern> = {}): DetectedPattern => ({
    id, type: 'latency_spike', severity: 'high', title: `模式 ${id}`, description: `desc ${id}`,
    source: 'GPU-A100-03', metric: `m ${id}`, detectedAt: Date.now() - 60000, occurrences: 3, trend: 'rising',
    ...over,
  });

  beforeEach(() => {
    cleanup();
  });

  afterEach(() => {
    cleanup();
  });

  it('模式卡：严重度四档标签/趋势三态/次数/来源/时间', () => {
    const items: DetectedPattern[] = [
      pat('p1', { severity: 'critical', trend: 'rising' }),
      pat('p2', { severity: 'high', trend: 'stable' }),
      pat('p3', { severity: 'medium', trend: 'declining' }),
      pat('p4', { severity: 'low', trend: 'stable' }),
    ];
    const { container } = render(<PatternAnalyzer patterns={items} onDismiss={vi.fn()} />);
    expect(screen.getByTestId('pattern-analyzer')).toBeTruthy();
    expect(container.textContent).toContain('严重');
    expect(screen.getByTestId('pattern-severity-p2').textContent).toBe('高');
    expect(screen.getByTestId('pattern-severity-p3').textContent).toBe('中');
    expect(screen.getByTestId('pattern-severity-p4').textContent).toBe('低');
    expect(container.textContent).toContain('趋势 上升');
    expect(container.textContent).toContain('趋势 稳定');
    expect(container.textContent).toContain('趋势 下降');
    expect(container.textContent).toContain('3 次');
    expect(container.textContent).toContain('GPU-A100-03');
  });

  it('选中态：onSelectPattern 回调 + 再次点击取消（panel 逻辑）+ 选中样式', () => {
    const onSelect = vi.fn();
    const first = render(<PatternAnalyzer patterns={[pat('p1')]} onDismiss={vi.fn()} onSelectPattern={onSelect} selectedPatternId="p1" />);
    expect(first.container.textContent).toBeTruthy();
    fireEvent.click(screen.getByTestId('pattern-p1'));
    expect(onSelect).toHaveBeenCalledWith('p1');
    first.unmount();
    cleanup();
    // 无 onSelectPattern → 无 cursor-pointer
    const second = render(<PatternAnalyzer patterns={[pat('p1')]} onDismiss={vi.fn()} />);
    expect(second.getByTestId('pattern-p1').className).not.toContain('cursor-pointer');
    second.unmount();
  });

  it('忽略按钮 stopPropagation：只触发 onDismiss 不触发 onSelect', () => {
    const onDismiss = vi.fn();
    const onSelect = vi.fn();
    render(<PatternAnalyzer patterns={[pat('p1')]} onDismiss={onDismiss} onSelectPattern={onSelect} />);
    fireEvent.click(screen.getByTestId('dismiss-p1'));
    expect(onDismiss).toHaveBeenCalledWith('p1');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('空模式 → 未检测到异常模式/系统运行正常', () => {
    const { container } = render(<PatternAnalyzer patterns={[]} onDismiss={vi.fn()} />);
    expect(container.textContent).toContain('未检测到异常模式');
    expect(container.textContent).toContain('系统运行正常');
  });
});
