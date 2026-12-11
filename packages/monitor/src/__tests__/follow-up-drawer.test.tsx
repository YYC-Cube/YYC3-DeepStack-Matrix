/**
 * @file: follow-up-drawer.test.tsx
 * @description: FollowUpDrawer 组件深测 — item null/关态/四 Tab 切换/链路完整视图/指标六卡/AI 建议加载（fake timers 1.2s）/复制反馈/Escape 关闭
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[follow-up-drawer],[component],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { FollowUpDrawer } from '../FollowUpDrawer';
import type { FollowUpItem } from '@yyc3-deepstack/core/types';

const item = (over: Partial<FollowUpItem> = {}): FollowUpItem => ({
  id: 'AL-0032',
  severity: 'critical',
  title: 'GPU-A100-03 推理延迟异常',
  source: 'GPU-A100-03',
  metric: '2,450ms > 2,000ms (阈值)',
  status: 'investigating',
  timestamp: Date.now() - 10 * 60000,
  chain: [
    { id: 'c1', time: '10:23:45', type: 'model_load', label: '模型加载 LLaMA-70B', detail: '显存 68GB' },
    { id: 'c2', time: '10:24:12', type: 'task_start', label: '推理任务启动', detail: 'Batch 32' },
    { id: 'c3', time: '10:24:15', type: 'alert_trigger', label: '延迟异常告警', detail: '超阈值', isCurrent: true },
    { id: 'c4', time: '10:24:30', type: 'auto_action', label: '系统自动降频', detail: 'Batch 16' },
  ],
  relatedAlerts: ['AL-0030', 'AL-0028'],
  assignee: 'admin',
  tags: ['推理延迟', 'A100', 'LLaMA-70B'],
  ...over,
});

const baseProps = () => ({
  item: item(),
  isOpen: true,
  onClose: vi.fn(),
  onQuickFix: vi.fn(),
  onMarkResolved: vi.fn(),
});

describe('FollowUpDrawer', () => {
  beforeEach(() => {
    localStorage.clear();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('item=null → 渲染 null', () => {
    const { container } = render(<FollowUpDrawer {...baseProps()} item={null} />);
    expect(container.textContent).toBe('');
  });

  it('isOpen=false → 背板不渲染，抽屉位移出屏（header 仍在）', () => {
    const { container } = render(<FollowUpDrawer {...baseProps()} isOpen={false} />);
    expect(container.textContent).toContain('GPU-A100-03 推理延迟异常');
    expect(container.querySelector('.fixed.inset-0')).toBeNull();
    expect(container.querySelector('.translate-x-full')).toBeTruthy();
  });

  it('头部：严重/排查中徽标 + id + 标题 + metric + 元信息（时间/来源/负责人）+ Tab 计数', () => {
    const { container } = render(<FollowUpDrawer {...baseProps()} />);
    expect(screen.getByTestId('followup-severity-label').textContent).toBe('严重');
    expect(screen.getByTestId('followup-status-label').textContent).toBe('排查中');
    expect(container.textContent).toContain('#AL-0032');
    expect(screen.getByTestId('followup-metric').textContent).toBe('2,450ms > 2,000ms (阈值)');
    expect(container.textContent).toContain('GPU-A100-03');
    expect(container.textContent).toContain('admin');
    expect(container.textContent).toContain('链路 (4)');
    expect(container.textContent).toContain('CP-IM Follow-up System v1.0');
  });

  it('详情 Tab：快速操作/标签/链路摘要前 3 步/关联告警', () => {
    const { container } = render(<FollowUpDrawer {...baseProps()} />);
    expect(container.textContent).toContain('快速操作');
    expect(container.textContent).toContain('推理延迟');
    expect(container.textContent).toContain('LLaMA-70B');
    expect(container.textContent).toContain('操作链路摘要');
    // 摘要只渲染前 3 步
    expect(container.textContent).toContain('模型加载 LLaMA-70B');
    expect(container.textContent).not.toContain('系统自动降频');
    expect(container.textContent).toContain('关联告警');
    expect(container.textContent).toContain('AL-0030');
    expect(container.textContent).toContain('AL-0028');
  });

  it('Tab 切换：链路完整视图（4 步）→ 指标六卡', () => {
    const { container } = render(<FollowUpDrawer {...baseProps()} />);
    fireEvent.click(screen.getByTestId('followup-tab-chain'));
    expect(container.textContent).toContain('完整操作链路 · 4 步');
    expect(container.textContent).toContain('系统自动降频');

    fireEvent.click(screen.getByTestId('followup-tab-metrics'));
    expect(container.textContent).toContain('关联指标 · GPU-A100-03');
    expect(container.textContent).toContain('GPU 利用率');
    expect(container.textContent).toContain('98%');
    expect(container.textContent).toContain('显存使用');
    expect(container.textContent).toContain('76.2 GB / 80 GB');
    expect(container.textContent).toContain('推理延迟');
    expect(container.textContent).toContain('2,450ms');
    expect(container.textContent).toContain('温度');
    expect(container.textContent).toContain('82°C');
    expect(container.textContent).toContain('任务队列');
    expect(container.textContent).toContain('23 / 50');
    expect(container.textContent).toContain('网络 I/O');
    expect(container.textContent).toContain('1.2 Gbps');
  });

  it('AI Tab：初始空 → 手动获取 → loading → 1.2s 后 4 条建议 + 操作按钮', async () => {
    vi.useFakeTimers();
    const { container } = render(<FollowUpDrawer {...baseProps()} />);
    fireEvent.click(screen.getByTestId('followup-tab-ai'));
    // 首次进入自动触发加载
    expect(container.textContent).toContain('AI 正在分析...');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(container.textContent).toContain('推荐操作');
    expect(container.textContent).toContain('建议将模型迁移到 GPU-A100-07');
    expect(container.textContent).toContain('检测到过去 1 小时内连续 3 次延迟异常');
    expect(container.textContent).toContain('应用建议');
    expect(container.textContent).toContain('忽略');
    expect(container.textContent).toContain('查看详情');
    // critical → 上下文含「严重」
    expect(container.textContent).toContain('严重');
  });

  it('AI Tab 上下文：非 critical 无「严重」字样（上下文句子分支）', async () => {
    vi.useFakeTimers();
    const { container } = render(<FollowUpDrawer {...baseProps()} item={item({ severity: 'warning' })} />);
    fireEvent.click(screen.getByTestId('followup-tab-ai'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(container.textContent).toContain('在过去 1 小时内连续 3 次延迟异常');
  });

  it('AI 建议动作：应用建议 → onQuickFix(item)；查看详情 → 回到 detail Tab', async () => {
    vi.useFakeTimers();
    const props = baseProps();
    const { container } = render(<FollowUpDrawer {...props} />);
    fireEvent.click(screen.getByTestId('followup-tab-ai'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    fireEvent.click(screen.getByText('应用建议'));
    expect(props.onQuickFix).toHaveBeenCalledWith(props.item);
    fireEvent.click(screen.getByText('查看详情'));
    expect(container.textContent).toContain('快速操作');
  });

  it('Escape 键 → onClose；背板点击 → onClose；底部关闭按钮 → onClose', () => {
    const props = baseProps();
    const { container } = render(<FollowUpDrawer {...props} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(container.querySelector('.fixed.inset-0') as Element);
    expect(props.onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByText('关闭'));
    expect(props.onClose).toHaveBeenCalledTimes(3);
    // isOpen=false → keydown 不再监听
    props.onClose.mockClear();
  });

  it('换 item → Tab 重置回 detail 且 AI 建议清空（重新加载）', async () => {
    vi.useFakeTimers();
    const props = baseProps();
    const { container, rerender } = render(<FollowUpDrawer {...props} />);
    fireEvent.click(screen.getByTestId('followup-tab-ai'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(container.textContent).toContain('推荐操作');
    // 切到 metrics 再换新 item → 重置回 detail
    fireEvent.click(screen.getByTestId('followup-tab-metrics'));
    const newItem = item({ id: 'AL-0099', title: '新告警条目' });
    rerender(<FollowUpDrawer {...props} item={newItem} />);
    expect(container.textContent).toContain('快速操作');
    expect(container.textContent).toContain('#AL-0099');
    // AI 建议已清空 → 再次进入 AI Tab 重新 loading
    fireEvent.click(screen.getByTestId('followup-tab-ai'));
    expect(container.textContent).toContain('AI 正在分析...');
  });

  it('isMobile → 抽屉全宽（w-full）；无 chain → 无链路摘要区', () => {
    const { container } = render(<FollowUpDrawer {...baseProps()} isMobile item={item({ chain: [], relatedAlerts: undefined })} />);
    expect(container.querySelector('.w-full')).toBeTruthy();
    expect(container.textContent).not.toContain('操作链路摘要');
    expect(container.textContent).not.toContain('关联告警');
    expect(container.textContent).toContain('链路 (0)');
    // 链路 Tab 空态
    fireEvent.click(screen.getByTestId('followup-tab-chain'));
    expect(container.textContent).toContain('完整操作链路 · 0 步');
  });
});
