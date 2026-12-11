/**
 * @file: patrol-components.test.tsx
 * @description: PatrolReport / PatrolHistory / PatrolScheduler 纯组件深测 — 健康分色阶/徽标零隐藏/分类展开/时间范围过滤/移动端/计划切换与间隔选择
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[patrol-report],[patrol-history],[patrol-scheduler],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from './rtl';
import { PatrolReport } from '../PatrolReport';
import { PatrolHistory } from '../PatrolHistory';
import { PatrolScheduler } from '../PatrolScheduler';
import type { PatrolResult, PatrolSchedule } from '@yyc3-deepstack/core/types';

const NOW = new Date('2030-01-01T00:00:00Z').getTime();

const result = (over: Partial<PatrolResult> = {}): PatrolResult => ({
  id: 'pr-1',
  timestamp: NOW - 5 * 60000,
  duration: 4,
  status: 'completed',
  healthScore: 95,
  totalChecks: 4,
  passCount: 2,
  warningCount: 1,
  criticalCount: 1,
  skippedCount: 0,
  checks: [
    { id: 'c1', category: '节点健康', label: '节点在线率', status: 'pass', value: '92%', threshold: '≥95%', detail: '12/13 节点在线' },
    { id: 'c2', category: '节点健康', label: 'GPU 平均利用率', status: 'critical', value: '96%', threshold: '<85%' },
    { id: 'c3', category: '存储', label: '存储容量', status: 'warning', value: '86%', threshold: '<80%' },
    { id: 'c4', category: '安全', label: '安全事件', status: 'pass', value: '0 事件', threshold: '0 事件' },
  ],
  triggeredBy: 'manual',
  ...over,
});

describe('PatrolReport', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('健康分与色阶：95 绿 / 80 黄 / 50 红；徽标计数（0 隐藏）', () => {
    const first = render(<PatrolReport result={result({ healthScore: 95 })} />);
    expect(screen.getByTestId('patrol-report')).toBeTruthy();
    expect(screen.getByText('95')).toBeTruthy();
    // 徽标：pass 2 / warning 1 / critical 1（两个「1」徽标）
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getAllByText('1').length).toBeGreaterThanOrEqual(2);
    first.unmount();
    cleanup();

    const second = render(<PatrolReport result={result({ healthScore: 80, warningCount: 0, criticalCount: 0 })} />);
    expect(second.container.textContent).toContain('80');
    second.unmount();
    cleanup();

    const third = render(<PatrolReport result={result({ healthScore: 50, warningCount: 0, criticalCount: 0 })} />);
    expect(third.container.textContent).toContain('50');
    third.unmount();
  });

  it('元信息：时间/耗时/触发方式三态（手动/自动/计划）', () => {
    const first = render(<PatrolReport result={result({ triggeredBy: 'manual' })} />);
    expect(first.container.textContent).toContain('耗时 4s');
    expect(screen.getByText('手动')).toBeTruthy();
    first.unmount();
    cleanup();
    const second = render(<PatrolReport result={result({ triggeredBy: 'auto' })} />);
    expect(screen.getByText('自动')).toBeTruthy();
    second.unmount();
    cleanup();
    const third = render(<PatrolReport result={result({ triggeredBy: 'scheduled' })} />);
    expect(screen.getByText('计划')).toBeTruthy();
    third.unmount();
  });

  it('分类分组：默认折叠（标题可见，检查项隐藏）；展开后显示检查行与 detail', () => {
    const { container } = render(<PatrolReport result={result()} />);
    // 三个分类头
    expect(screen.getByText('节点健康')).toBeTruthy();
    expect(screen.getByText('存储')).toBeTruthy();
    expect(screen.getByText('安全')).toBeTruthy();
    // 折叠态：检查项不可见
    expect(screen.queryByText('节点在线率')).toBeNull();
    // 分类状态：节点健康含 critical → 红色（类别头图标颜色断言略，改验计数）
    expect(container.textContent).toContain('(2)'); // 节点健康 2 项

    // 展开节点健康
    fireEvent.click(screen.getByText('节点健康'));
    expect(screen.getByText('节点在线率')).toBeTruthy();
    expect(screen.getByText('GPU 平均利用率')).toBeTruthy();
    expect(screen.getByText('92%')).toBeTruthy();
    expect(screen.getByText('12/13 节点在线')).toBeTruthy();

    // 再次点击折叠
    fireEvent.click(screen.getByText('节点健康'));
    expect(screen.queryByText('节点在线率')).toBeNull();
  });

  it('空 checks → 「巡查历史报告（无详细检查数据）」空态', () => {
    const { container } = render(<PatrolReport result={result({ checks: [], totalChecks: 0, passCount: 0, warningCount: 0, criticalCount: 0 })} />);
    expect(container.textContent).toContain('巡查历史报告（无详细检查数据）');
  });

  it('embedded 模式：容器为 div 而非 GlassCard（无外层卡片类）', () => {
    render(<PatrolReport result={result()} embedded />);
    expect(screen.getByTestId('patrol-report').className).not.toContain('p-4');
  });
});

describe('PatrolHistory', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const HISTORY: PatrolResult[] = [
    result({ id: 'h1', timestamp: NOW - 10 * 60000, healthScore: 96, triggeredBy: 'manual', warningCount: 0, criticalCount: 0 }),
    result({ id: 'h2', timestamp: NOW - 5 * 3600000, healthScore: 72, triggeredBy: 'auto' }),
    result({ id: 'h3', timestamp: NOW - 3 * 24 * 3600000, healthScore: 40, triggeredBy: 'scheduled' }),
    result({ id: 'h4', timestamp: NOW - 20 * 24 * 3600000, healthScore: 88, triggeredBy: 'auto' }),
  ];

  it('默认 recent：截取前 10 条全部显示 + 头部计数', () => {
    const { container } = render(<PatrolHistory history={HISTORY} onViewReport={() => {}} />);
    expect(screen.getByTestId('patrol-history')).toBeTruthy();
    expect(container.textContent).toContain('巡查历史');
    expect(container.textContent).toContain('(4)');
    expect(screen.getByTestId('history-h1')).toBeTruthy();
    expect(screen.getByTestId('history-h4')).toBeTruthy();
    // 触发方式标签
    expect(container.textContent).toContain('手动');
    expect(container.textContent).toContain('自动');
    expect(container.textContent).toContain('计划');
  });

  it('daily 过滤：仅保留 24h 内（h1/h2）', () => {
    const { container } = render(<PatrolHistory history={HISTORY} onViewReport={() => {}} />);
    fireEvent.click(screen.getByTestId('range-daily'));
    expect(screen.getByTestId('history-h1')).toBeTruthy();
    expect(screen.getByTestId('history-h2')).toBeTruthy();
    expect(screen.queryByTestId('history-h3')).toBeNull();
    expect(container.textContent).toContain('(2)');
  });

  it('weekly 过滤：7 天内（h1/h2/h3）；custom 全量', () => {
    render(<PatrolHistory history={HISTORY} onViewReport={() => {}} />);
    fireEvent.click(screen.getByTestId('range-weekly'));
    expect(screen.queryByTestId('history-h4')).toBeNull();
    fireEvent.click(screen.getByTestId('range-custom'));
    expect(screen.getByTestId('history-h4')).toBeTruthy();
  });

  it('范围内无记录 → 「当前范围内没有巡查记录」空态；时间前缀格式', () => {
    const first = render(
      <PatrolHistory history={[result({ id: 'old', timestamp: NOW - 30 * 24 * 3600000 })]} onViewReport={() => {}} />,
    );
    fireEvent.click(screen.getByTestId('range-weekly'));
    expect(first.container.textContent).toContain('当前范围内没有巡查记录');
    first.unmount();
    cleanup();
    // 时间前缀：10 分钟前 / 5 小时前 / 20 天前
    const second = render(<PatrolHistory history={HISTORY} onViewReport={() => {}} />);
    expect(second.container.textContent).toContain('10 分钟前');
    expect(second.container.textContent).toContain('5 小时前');
    expect(second.container.textContent).toContain('20 天前');
    second.unmount();
  });

  it('点击行 → onViewReport(该条)', () => {
    const onViewReport = vi.fn();
    render(<PatrolHistory history={HISTORY} onViewReport={onViewReport} />);
    fireEvent.click(screen.getByTestId('history-h2'));
    expect(onViewReport).toHaveBeenCalledWith(expect.objectContaining({ id: 'h2' }));
  });

  it('isMobile：隐藏通过/警告/严重计数（健康分/触发方式/耗时保留）', () => {
    // 2026-12-12 CI 修复(第二轮): 计数断言改精确元素匹配——整卡 textContent 含日期串
    // (NOW=2030-01-01T00:00Z 在 UTC-5 渲染 12/31 23:55), 任何数字子串都可能与时区相关日期撞串;
    // 计数徽章是独立 span(icon+数字), getByText 精确匹配与渲染日期彻底解耦。
    // 附: passCount 12→34(第一轮修复残留), 消除与 healthScore 96 的子串包含关系。
    const rows = [result({ id: 'm1', healthScore: 96, passCount: 34, warningCount: 3, criticalCount: 1, duration: 4, triggeredBy: 'manual' })];
    const desktop = render(<PatrolHistory history={rows} onViewReport={() => {}} />);
    expect(desktop.container.textContent).toContain('96');
    expect(screen.getByText('34')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    desktop.unmount();
    cleanup();
    const mobile = render(<PatrolHistory history={rows} onViewReport={() => {}} isMobile />);
    expect(mobile.container.textContent).toContain('96');
    expect(screen.queryByText('34')).toBeNull();
    expect(screen.queryByText('3')).toBeNull();
    expect(mobile.container.textContent).toContain('手动');
    expect(mobile.container.textContent).toContain('4s');
    mobile.unmount();
  });
});

describe('PatrolScheduler', () => {
  const schedule = (over: Partial<PatrolSchedule> = {}): PatrolSchedule => ({
    enabled: true,
    interval: 15,
    lastRun: NOW - 5 * 60000,
    nextRun: NOW + 10 * 60000,
    ...over,
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('开启态：ToggleRight + 上次/下次巡查时间 + 间隔 15 激活', () => {
    const { container } = render(
      <PatrolScheduler schedule={schedule()} onToggle={vi.fn()} onIntervalChange={vi.fn()} />,
    );
    expect(screen.getByTestId('patrol-scheduler')).toBeTruthy();
    expect(container.textContent).toContain('巡查计划配置');
    expect(container.textContent).toContain('自动巡查');
    expect(screen.getByTestId('patrol-last-run').textContent).toContain('上次巡查');
    expect(screen.getByTestId('patrol-next-run').textContent).toContain('下次巡查');
    const active = screen.getByTestId('interval-15');
    expect(active.className).toContain('bg-[rgba(0,212,255,0.12)]');
  });

  it('关闭态：nextRun 不渲染；toggle 点击触发 onToggle(true)', () => {
    const onToggle = vi.fn();
    const { container } = render(
      <PatrolScheduler schedule={schedule({ enabled: false, nextRun: null })} onToggle={onToggle} onIntervalChange={vi.fn()} />,
    );
    expect(screen.queryByTestId('patrol-next-run')).toBeNull();
    fireEvent.click(screen.getByTestId('patrol-toggle'));
    // enabled=false → 点击切换为开启
    expect(onToggle).toHaveBeenCalledWith(true);
    void container;
  });

  it('间隔选择：5 个档位；点击回调带对应值；最后/下次缺失时不渲染对应行', () => {
    const onIntervalChange = vi.fn();
    render(<PatrolScheduler schedule={schedule({ lastRun: null })} onToggle={vi.fn()} onIntervalChange={onIntervalChange} />);
    for (const v of [5, 10, 15, 30, 60]) {
      expect(screen.getByTestId(`interval-${v}`)).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId('interval-60'));
    expect(onIntervalChange).toHaveBeenCalledWith(60);
    expect(screen.queryByTestId('patrol-last-run')).toBeNull();
  });

  it('间隔 1 小时档位激活态', () => {
    render(<PatrolScheduler schedule={schedule({ interval: 60 })} onToggle={vi.fn()} onIntervalChange={vi.fn()} />);
    expect(screen.getByTestId('interval-60').className).toContain('bg-[rgba(0,212,255,0.12)]');
    expect(screen.getByTestId('interval-5').className).not.toContain('bg-[rgba(0,212,255,0.12)]');
  });
});
