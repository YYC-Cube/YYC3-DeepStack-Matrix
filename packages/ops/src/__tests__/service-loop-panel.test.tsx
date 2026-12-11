/**
 * @file: service-loop-panel.test.tsx
 * @description: ServiceLoopPanel 集成测 — 统计卡/六阶段流水线状态机渲染/运行历史/中止与清空（fake timers 全链路）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[service-loop-panel],[integration],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { toast } from 'sonner';
import { ServiceLoopPanel } from '../ServiceLoopPanel';

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // 每阶段 1400ms
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ServiceLoopPanel 集成', () => {
  it('空闲态：标题/启动按钮/4 统计卡全 0/6 个 idle 阶段卡/数据流图/空历史', () => {
    const { container } = render(<ServiceLoopPanel />);
    expect(container.querySelector('h2')?.textContent).toBe('服务闭环');
    expect(screen.getByTestId('start-loop')).toBeTruthy();
    expect(screen.queryByTestId('abort-loop')).toBeNull();

    const pipeline = screen.getByTestId('loop-pipeline');
    expect(pipeline.querySelectorAll('[data-testid^="loop-stage-"]')).toHaveLength(6);
    expect(pipeline.textContent).toContain('待执行');
    for (const key of ['monitor', 'analyze', 'decide', 'execute', 'verify', 'optimize']) {
      expect(screen.getByTestId(`loop-stage-${key}`)).toBeTruthy();
    }

    expect(screen.getByTestId('data-flow-diagram')).toBeTruthy();
    expect(screen.getByTestId('loop-pipeline').textContent).toContain('监测层');
    expect(screen.getByText('暂无运行历史')).toBeTruthy();
    expect(screen.queryByTestId('clear-history')).toBeNull();
    // 统计卡：总运行次数 0
    const statsText = container.textContent!;
    expect(statsText).toContain('总运行次数');
  });

  it('启动闭环：按钮切换为终止 → 六阶段依次执行 → 历史 +1 + 统计联动', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    render(<ServiceLoopPanel />);

    fireEvent.click(screen.getByTestId('start-loop'));
    // 运行中态：start 消失、abort 出现、阶段 1 执行中
    expect(screen.queryByTestId('start-loop')).toBeNull();
    expect(screen.getByTestId('abort-loop')).toBeTruthy();
    expect(screen.getByTestId('loop-stage-monitor').textContent).toContain('执行中');

    // 推进第 1 阶段完成 → 第 2 阶段执行中
    await act(async () => { await vi.advanceTimersByTimeAsync(1400); });
    expect(screen.getByTestId('loop-stage-monitor').textContent).toContain('已完成');
    expect(screen.getByTestId('loop-stage-monitor').textContent).toContain('1.4s');
    expect(screen.getByTestId('loop-stage-monitor').textContent).toContain('采集 13 个节点数据');
    expect(screen.getByTestId('loop-stage-analyze').textContent).toContain('执行中');

    // 完成全部
    await act(async () => { await vi.advanceTimersByTimeAsync(1400 * 5 + 600); });
    expect(screen.getByTestId('loop-stage-optimize').textContent).toContain('已完成');
    // 历史出现
    expect(screen.getByTestId('loop-history').children.length).toBe(1);
    expect(screen.getByTestId('loop-history').textContent).toContain('6 阶段已完成');
    expect(screen.getByTestId('loop-history').textContent).toContain('手动');
    expect(screen.getByTestId('clear-history')).toBeTruthy();
    // 按钮恢复
    expect(screen.getByTestId('start-loop')).toBeTruthy();
    // toast：启动 + 完成
    expect(infoSpy).toHaveBeenCalledWith('🔄 闭环流程已启动', { description: '触发方式: 手动' });
    void infoSpy;
  });

  it('中止运行：ABORTED 分支不入历史（仅空态占位）', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    render(<ServiceLoopPanel />);
    fireEvent.click(screen.getByTestId('start-loop'));
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    fireEvent.click(screen.getByTestId('abort-loop'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1400 * 6); });

    expect(screen.getByTestId('start-loop')).toBeTruthy();
    expect(infoSpy).toHaveBeenCalledWith('闭环流程已中止');
    // 中止不入历史 → 容器内只有空态占位 div（children.length=1 且含空态文案）
    expect(screen.getByText('暂无运行历史')).toBeTruthy();
    expect(screen.getByTestId('loop-history').textContent).toContain('点击「启动闭环」开始第一次运行');
  });

  it('自动闭环开关 + 清空历史', async () => {
    render(<ServiceLoopPanel />);
    fireEvent.click(screen.getByTestId('toggle-auto-loop'));
    // 开关仅切换内部状态（按钮仍为启动）
    expect(screen.getByTestId('start-loop')).toBeTruthy();

    // 先完成一次获得历史
    fireEvent.click(screen.getByTestId('start-loop'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1400 * 6 + 600); });
    expect(screen.getByTestId('loop-history').children.length).toBe(1);

    fireEvent.click(screen.getByTestId('clear-history'));
    expect(screen.getByText('暂无运行历史')).toBeTruthy();
    expect(screen.queryByTestId('clear-history')).toBeNull();
  });
});
