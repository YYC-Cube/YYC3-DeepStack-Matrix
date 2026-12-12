/**
 * @file: follow-up-panel.test.tsx
 * @description: FollowUpPanel 组件深测 — 挂载种子注入/状态映射环回（quickFix investigating 回读排查中）/严重度与状态过滤/抽屉联动/markResolved 闭环
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[follow-up-panel],[component],[websocket-mock],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { FollowUpPanel } from '../FollowUpPanel';
import { useFollowUpSlice } from '@yyc3-deepstack/store/follow-up-slice';
import type { FollowUpRecord } from '@yyc3-deepstack/core/types';

// WebSocket hook 打桩（isSimulated 控制徽标）
const MOCK_WS = vi.hoisted(() => ({
  state: { connectionState: 'simulated', isSimulated: true },
}));
vi.mock('@yyc3-deepstack/store/use-websocket-data', () => ({
  useWebSocketData: () => MOCK_WS.state,
}));

const DAY = 86400000;
const fuRecord = (id: string, priority: 'critical' | 'high' | 'medium' | 'low', status: 'pending' | 'in_progress' | 'completed' | 'cancelled', taskName?: string): FollowUpRecord => ({
  id,
  taskId: `T-${id}`,
  taskName: taskName ?? `告警 ${id}`,
  assignee: '',
  assigneeName: '值班员',
  priority,
  status,
  dueDate: Date.now() + DAY,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  category: 'maintenance',
});

describe('FollowUpPanel', () => {
  beforeEach(() => {
    localStorage.clear();
    MOCK_WS.state = { connectionState: 'simulated', isSimulated: true };
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    // slice 单例复位为空（follow-up-slice 模块自带 2 条种子会阻止面板注入分支）
    useFollowUpSlice.setState({ followUps: [] });
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('挂载种子：slice 为空时注入 3 条 DEFAULT_FOLLOW_UPS（经 useAlerts 映射后的真实形态）', () => {
    const { container } = render(<FollowUpPanel />);
    // 模拟数据徽标（isSimulated）
    expect(container.textContent).toContain('模拟数据');
    expect(container.textContent).toContain('3 全部');
    // 映射：taskName → title；critical/error/warning 徽标
    expect(container.textContent).toContain('GPU-A100-03 推理延迟异常');
    expect(container.textContent).toContain('GPU-H100-02 显存不足告警');
    expect(container.textContent).toContain('存储空间接近阈值');
    // 统计卡：严重 1 / 错误 1 / 分析中 0 / 已解决 0
    const stat = (label: string) => screen.getAllByText(label)[0].nextElementSibling?.textContent;
    expect(stat('严重')).toBe('1');
    expect(stat('错误')).toBe('1');
    expect(stat('分析中...')).toBe('0');
    expect(stat('标记解决')).toBe('0');
    // 映射真实行为：addFollowUp 不持久化 chain/tags/metric → 卡片无链路步数/标签
    expect(container.textContent).not.toContain('步操作链路');
    expect(container.textContent).not.toContain('推理延迟标签');
  });

  it('slice 已有数据 → 不重复注入', () => {
    useFollowUpSliceSeed([fuRecord('mine-1', 'critical', 'pending', '既有告警条目')]);
    const { container } = render(<FollowUpPanel />);
    expect(container.textContent).toContain('既有告警条目');
    expect(container.textContent).not.toContain('GPU-A100-03 推理延迟异常');
    expect(container.textContent).toContain('1 全部');
  });

  it('严重度过滤：严重/错误/警告/信息/全部', () => {
    useFollowUpSliceSeed([
      fuRecord('s1', 'critical', 'pending', 'GPU-A100-03 推理延迟异常'),
      fuRecord('s2', 'high', 'pending', 'GPU-H100-02 显存不足告警'),
      fuRecord('s3', 'medium', 'pending', '存储空间接近阈值'),
    ]);
    render(<FollowUpPanel />);
    const countCards = () => ['GPU-A100-03 推理延迟异常', 'GPU-H100-02 显存不足告警', '存储空间接近阈值']
      .filter((n) => screen.queryByText(n)).length;
    expect(countCards()).toBe(3);
    const filterBtn = (label: string) => {
      const btn = screen.getAllByText(label).map((el) => el.closest('button')).find(Boolean) as HTMLButtonElement;
      fireEvent.click(btn);
    };
    filterBtn('严重');
    expect(countCards()).toBe(1);
    filterBtn('错误');
    expect(countCards()).toBe(1);
    filterBtn('警告');
    expect(countCards()).toBe(1);
    filterBtn('信息');
    // 空态
    expect(container_empty());
    filterBtn('全部');
    expect(countCards()).toBe(3);
  });

  function container_empty() {
    const el = screen.getByText('暂无数据');
    return Boolean(el);
  }

  it('状态过滤：活跃/分析中/标记解决/忽略 → 状态映射（pending→活跃，in_progress→分析中，completed→已解决，cancelled→忽略）', () => {
    useFollowUpSliceSeed([
      fuRecord('p1', 'critical', 'pending', 'P1 告警'),
      fuRecord('p2', 'high', 'in_progress', 'P2 告警'),
      fuRecord('p3', 'medium', 'completed', 'P3 告警'),
      fuRecord('p4', 'low', 'cancelled', 'P4 告警'),
    ]);
    const { container } = render(<FollowUpPanel />);
    // 状态过滤按钮使用 i18n 文案：在线(pwa.online)/分析中...(ai.analyzing)/标记解决/忽略
    const statusBtn = (label: string) =>
      screen.getAllByText((_, el) => Boolean(el) && el!.children.length === 0 && el!.textContent === label)
        .find((el) => el.tagName === 'BUTTON');
    // 活跃（pending → active）→ 仅 P1（回归：in_progress 不再折叠为 active）
    fireEvent.click(statusBtn('在线')!);
    expect(container.textContent).toContain('P1 告警');
    expect(container.textContent).not.toContain('P2 告警');
    expect(container.textContent).not.toContain('P3 告警');
    // investigating（in_progress → investigating，与写入映射互逆）→ P2
    fireEvent.click(statusBtn('分析中...')!);
    expect(container.textContent).toContain('P2 告警');
    expect(container.textContent).not.toContain('P1 告警');
    // resolved → P3
    fireEvent.click(statusBtn('标记解决')!);
    expect(container.textContent).toContain('P3 告警');
    expect(container.textContent).not.toContain('P2 告警');
    // ignored → P4
    fireEvent.click(statusBtn('忽略')!);
    expect(container.textContent).toContain('P4 告警');
  });

  it('quickFix：切片状态变 in_progress，卡片回读为「排查中」（investigating 环回一致）', async () => {
    useFollowUpSliceSeed([fuRecord('q1', 'critical', 'pending', '待修复告警')]);
    render(<FollowUpPanel />);
    const card = screen.getByText('待修复告警').closest('.overflow-hidden') as HTMLElement;
    const fixBtn = Array.from(card.querySelectorAll('button')).find((b) => b.textContent?.includes('一键修复'))!;
    fireEvent.click(fixBtn);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 650));
    });
    // slice 层：quickFix → investigating → 映射为 in_progress（写入映射不变）
    expect(useFollowUpSlice.getState().followUps.find((r) => r.id === 'q1')?.status).toBe('in_progress');
    // 回归（缺陷修复）：渲染层 in_progress 回读还原为 investigating（useAlerts 读映射与写入互逆）
    // → 卡片显示「排查中」而非「活跃」，排查中语义不再丢失
    expect(screen.getByTestId('followupcard-status-label').textContent).toBe('排查中');
  });

  it('卡片快捷动作：标记解决 → slice completed + 卡片变「已解决」+ 统计联动（真实延迟 600ms）', async () => {
    useFollowUpSliceSeed([fuRecord('r1', 'critical', 'pending', '待解决告警')]);
    render(<FollowUpPanel />);
    const card = screen.getByText('待解决告警').closest('.overflow-hidden') as HTMLElement;
    const resolveBtn = Array.from(card.querySelectorAll('button')).find((b) => b.textContent?.includes('标记解决'))!;
    fireEvent.click(resolveBtn);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 650));
    });
    expect(useFollowUpSlice.getState().followUps.find((r) => r.id === 'r1')?.status).toBe('completed');
    expect(screen.getByTestId('followupcard-status-label').textContent).toBe('已解决');
    const stat = (label: string) => screen.getAllByText(label)[0].nextElementSibling?.textContent;
    expect(stat('标记解决')).toBe('1');
  });

  it('打开抽屉 → 详情/关闭（300ms 延迟清 item 不影响内容）', async () => {
    useFollowUpSliceSeed([fuRecord('d1', 'critical', 'pending', '抽屉条目')]);
    const { container } = render(<FollowUpPanel />);
    fireEvent.click(screen.getByTitle('打开详情面板'));
    expect(container.textContent).toContain('快速操作');
    expect(container.textContent).toContain('#d1');
    fireEvent.click(screen.getByText('关闭'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 320));
    });
    expect(container.textContent).not.toContain('#d1');
  });
});

/** 直接写 slice 种子（绕过持久化） */
function useFollowUpSliceSeed(records: ReturnType<typeof fuRecord>[]) {
  useFollowUpSlice.setState({ followUps: records });
}
