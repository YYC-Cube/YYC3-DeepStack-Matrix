/**
 * @file: connection-monitor-panel.test.tsx
 * @description: ConnectionMonitorPanel 集成测 — 连接列表空态/选择进入监控详情（健康检查+连接池）/手动刷新/定时轮询/回列表（mock ConnectionManager）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[connection-monitor-panel],[integration],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { useDbConnSlice } from '@yyc3-deepstack/store/db-conn-slice';

// ConnectionManager 打桩（避免真实数据库适配器）
const getConnection = vi.fn();
const healthCheck = vi.fn();
const getPoolStats = vi.fn();

vi.mock('@yyc3-deepstack/core/database/ConnectionManager', () => ({
  connectionManager: {
    getConnection: (id: string) => getConnection(id),
    healthCheck: (id: string) => healthCheck(id),
    getPoolStats: (id: string) => getPoolStats(id),
  },
}));

import { ConnectionMonitorPanel } from '../ConnectionMonitorPanel';

const CONN = {
  id: 'conn-1',
  name: '生产 PG',
  type: 'postgresql',
  host: '127.0.0.1',
  port: 5432,
  status: 'connected',
  connectedAt: Date.now() - 5 * 60 * 1000,
  lastError: '2026-12-01 短暂超时',
  config: { type: 'postgresql', host: '127.0.0.1', port: 5432 },
};

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.useFakeTimers();
  getConnection.mockReset();
  healthCheck.mockReset();
  getPoolStats.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ConnectionMonitorPanel 集成', () => {
  it('无连接：列表空态提示', () => {
    useDbConnSlice.setState({ connections: [] });
    const { container } = render(<ConnectionMonitorPanel />);
    expect(container.textContent).toContain('连接监控');
    expect(container.textContent).toContain('暂无连接');
    expect(container.textContent).toContain('请先在数据库连接管理中添加连接');
  });

  it('有连接：列表展示状态徽标，点击进入监控详情（健康检查 + 连接池统计 + 最后错误）', async () => {
    useDbConnSlice.setState({ connections: [CONN as never] });
    getConnection.mockReturnValue(CONN);
    healthCheck.mockResolvedValue({ isHealthy: true, latency: 42, checkedAt: 1700000000000 });
    getPoolStats.mockReturnValue({ totalConnections: 10, activeConnections: 4, idleConnections: 6, waitingRequests: 0 });

    const { container } = render(<ConnectionMonitorPanel />);
    expect(container.textContent).toContain('生产 PG');
    expect(container.textContent).toContain('POSTGRESQL · 127.0.0.1:5432');
    expect(container.textContent).toContain('CONNECTED');

    fireEvent.click(screen.getByText('生产 PG'));
    await act(async () => {});
    expect(container.textContent).toContain('健康检查');
    expect(container.textContent).toContain('42ms');
    expect(container.textContent).toContain('健康');
    expect(container.textContent).toContain('连接池统计');
    expect(container.textContent).toContain('最后错误: 2026-12-01 短暂超时');
    // 连接时长 ~5 分钟
    expect(container.textContent).toMatch(/5m/);
    expect(healthCheck).toHaveBeenCalledWith('conn-1');
  });

  it('回列表按钮 + 手动刷新重新拉取健康/池数据', async () => {
    useDbConnSlice.setState({ connections: [CONN as never] });
    getConnection.mockReturnValue(CONN);
    healthCheck.mockResolvedValue({ isHealthy: false, latency: 999, checkedAt: 1700000000000, error: 'ping timeout' });
    getPoolStats.mockReturnValue({ totalConnections: 2, activeConnections: 1, idleConnections: 1, waitingRequests: 0 });

    const { container } = render(<ConnectionMonitorPanel />);
    fireEvent.click(screen.getByText('生产 PG'));
    await act(async () => {});
    expect(container.textContent).toContain('异常');
    expect(container.textContent).toContain('ping timeout');

    // 手动刷新（头部两个 p-2 按钮：[0] 回列表 / [1] 刷新）
    const p2Buttons = Array.from(container.querySelectorAll('button')).filter((b) => b.className.includes('p-2'));
    expect(p2Buttons.length).toBe(2);
    const refreshCallsBefore = healthCheck.mock.calls.length;
    fireEvent.click(p2Buttons[1]);
    await act(async () => {});
    expect(healthCheck.mock.calls.length).toBeGreaterThan(refreshCallsBefore);

    // 回列表
    fireEvent.click(p2Buttons[0]);
    expect(container.textContent).toContain('选择一个连接进行监控');
  });

  it('prop connectionId 指定但连接不存在 → 连接不存在占位', () => {
    getConnection.mockReturnValue(undefined);
    const { container } = render(<ConnectionMonitorPanel connectionId="ghost" />);
    expect(container.textContent).toContain('连接不存在');
  });

  it('refreshInterval 轮询：推进定时器后重新拉取', async () => {
    useDbConnSlice.setState({ connections: [CONN as never] });
    getConnection.mockReturnValue(CONN);
    healthCheck.mockResolvedValue({ isHealthy: true, latency: 10, checkedAt: 1700000000000 });
    getPoolStats.mockReturnValue({ totalConnections: 1, activeConnections: 1, idleConnections: 0, waitingRequests: 0 });

    const { container } = render(<ConnectionMonitorPanel connectionId="conn-1" refreshInterval={1000} />);
    await act(async () => {});
    expect(container.textContent).toContain('健康检查');
    const before = healthCheck.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(healthCheck.mock.calls.length).toBeGreaterThan(before);
  });
});
