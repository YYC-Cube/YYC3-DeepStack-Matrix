/**
 * @file: status-indicators.test.tsx
 * @description: ConnectionStatus（5 态 compact/full + 手动重连）/ OfflineIndicator（offline→online→3s 自动隐藏 fake timers）/ RequireRole（角色守卫 5 分支）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[connection-status],[offline-indicator],[require-role],[component],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { ConnectionStatus } from '../ConnectionStatus';
import { OfflineIndicator } from '../OfflineIndicator';
import { RequireRole } from '../RequireRole';
import { AuthContext } from '@yyc3-deepstack/core/authContext';
import { useOfflineSlice } from '@yyc3-deepstack/store/offline-slice';

describe('ConnectionStatus', () => {
  const base = {
    reconnectCount: 3,
    lastSyncTime: '12:00:05',
    onReconnect: vi.fn(),
  };

  beforeEach(() => {
    cleanup();
    base.onReconnect = vi.fn();
  });

  it('connected / connecting / reconnecting：完整态渲染 label 与同步时间，reconnecting 附加计数 (n/10)', () => {
    let container = render(<ConnectionStatus {...base} state="connected" />).container;
    expect(screen.getByText('实时连接')).toBeTruthy();
    expect(screen.getByText('12:00:05')).toBeTruthy();
    expect(container.querySelector('.animate-pulse')).toBeNull();
    cleanup();

    container = render(<ConnectionStatus {...base} state="connecting" />).container;
    expect(screen.getByText('连接中...')).toBeTruthy();
    expect(container.querySelector('.animate-pulse')).toBeTruthy();
    expect(screen.queryByText('(3/10)')).toBeNull();
    cleanup();

    container = render(<ConnectionStatus {...base} state="reconnecting" />).container;
    expect(screen.getByText('重连中')).toBeTruthy();
    // 完整态不渲染 (n/10) 计数（仅 compact 分支有）
    expect(screen.queryByText('(3/10)')).toBeNull();
    // reconnecting：pulse + spin 双类
    expect(container.querySelector('.animate-pulse.animate-spin')).toBeTruthy();
  });

  it('disconnected / simulated：手动重连按钮仅在这两态出现且触发回调', () => {
    render(<ConnectionStatus {...base} state="connected" />);
    expect(screen.queryByTestId('manual-reconnect-btn')).toBeNull();
    cleanup();

    render(<ConnectionStatus {...base} state="disconnected" />);
    expect(screen.getByText('已断开')).toBeTruthy();
    fireEvent.click(screen.getByTestId('manual-reconnect-btn'));
    expect(base.onReconnect).toHaveBeenCalledTimes(1);
    cleanup();

    render(<ConnectionStatus {...base} state="simulated" />);
    expect(screen.getByText('模拟模式')).toBeTruthy();
    fireEvent.click(screen.getByTestId('manual-reconnect-btn'));
    expect(base.onReconnect).toHaveBeenCalledTimes(2);
  });

  it('compact 态：整块为重连按钮 + title 携带上次同步时间，reconnecting 显示计数', () => {
    const { container } = render(
      <ConnectionStatus {...base} state="reconnecting" compact />,
    );
    const btn = container.querySelector('button')!;
    expect(btn.getAttribute('title')).toBe('重连中 | 上次同步: 12:00:05');
    expect(btn.textContent).toContain('重连中');
    expect(btn.textContent).toContain('(3/10)');
    fireEvent.click(btn);
    expect(base.onReconnect).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('manual-reconnect-btn')).toBeNull();
  });
});

describe('OfflineIndicator', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('在线且无历史离线：不渲染', () => {
    const { container } = render(<OfflineIndicator />);
    expect(container.textContent).toBe('');
  });

  it('离线 → 显示「离线模式」（无同步时间）；恢复在线 → 「网络已恢复 + 同步中」→ 同步完成后 3s 自动隐藏', async () => {
    // 注：useOfflineMode 挂载即写入 dashboardSnapshot → 恢复在线必走 pendingSync 链路（真实行为）
    const { container } = render(<OfflineIndicator />);
    expect(container.textContent).toBe('');

    // 断网
    fireEvent(window, new Event('offline'));
    expect(screen.getByText('离线模式')).toBeTruthy();
    expect(container.textContent).not.toContain('上次同步');

    // 恢复在线：0ms 定时器置 justReconnected；快照同步 1000ms Promise 进行中
    fireEvent(window, new Event('online'));
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByText('网络已恢复')).toBeTruthy();
    expect(container.textContent).toContain('同步中...');

    // 同步完成（1000ms）→ pendingSync 复位
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByText('网络已恢复')).toBeTruthy();
    expect(container.textContent).not.toContain('同步中...');

    // 隐藏定时器（恢复时再起 3s）到期
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(container.textContent).toBe('');
  });

  it('无离线快照时恢复在线：直接置 lastSyncTime，不进入 pendingSync', async () => {
    useOfflineSlice.setState({ dashboardSnapshot: null, offlineSnapshot: null });
    // 阻断挂载时的快照写入：置空后立即断网，使 saveOfflineSnapshot 无快照可恢复
    const { container } = render(<OfflineIndicator />);
    useOfflineSlice.setState({ dashboardSnapshot: null, offlineSnapshot: null });
    fireEvent(window, new Event('offline'));
    useOfflineSlice.setState({ dashboardSnapshot: null, offlineSnapshot: null });
    fireEvent(window, new Event('online'));

    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByText('网络已恢复')).toBeTruthy();
    expect(container.textContent).not.toContain('同步中...');
  });
});

describe('RequireRole', () => {
  const renderWithAuth = (
    ui: React.ReactElement,
    auth: { userRole: '' | 'admin' | 'developer'; isGhost: boolean; logout?: () => void; userEmail?: string },
  ) =>
    render(
      <AuthContext.Provider
        value={{ logout: auth.logout ?? (() => {}), userEmail: auth.userEmail ?? '', userRole: auth.userRole, isGhost: auth.isGhost }}
      >
        {ui}
      </AuthContext.Provider>,
    );

  afterEach(() => cleanup());

  it('admin 角色直接放行 children', () => {
    renderWithAuth(
      <RequireRole><div>secret-panel</div></RequireRole>,
      { userRole: 'admin', isGhost: false },
    );
    expect(screen.getByText('secret-panel')).toBeTruthy();
    expect(screen.queryByText('权限不足')).toBeNull();
  });

  it('developer 角色默认拒绝：提示当前角色并建议提权', () => {
    renderWithAuth(
      <RequireRole><div>secret-panel</div></RequireRole>,
      { userRole: 'developer', isGhost: false },
    );
    expect(screen.queryByText('secret-panel')).toBeNull();
    expect(screen.getByText('权限不足')).toBeTruthy();
    expect(screen.getByText((_, el) => (el?.textContent ?? '').includes('仅限 admin 角色访问') && el?.tagName === 'P')).toBeTruthy();
    expect(screen.getByText((_, el) => (el?.textContent ?? '').includes('当前角色为 developer') && el?.tagName === 'P')).toBeTruthy();
  });

  it('未登录（空角色）：拒绝并提示先登录', () => {
    renderWithAuth(
      <RequireRole><div>secret-panel</div></RequireRole>,
      { userRole: '', isGhost: false },
    );
    expect(screen.getByText((_, el) => (el?.textContent ?? '').includes('当前未登录') && el?.tagName === 'P')).toBeTruthy();
  });

  it('ghost 模式全权限通道：developer 环境下放行', () => {
    renderWithAuth(
      <RequireRole><div>ghost-panel</div></RequireRole>,
      { userRole: 'developer', isGhost: true },
    );
    expect(screen.getByText('ghost-panel')).toBeTruthy();
  });

  it('allow 放宽为 developer：developer 角色放行', () => {
    renderWithAuth(
      <RequireRole allow={['developer']}><div>dev-panel</div></RequireRole>,
      { userRole: 'developer', isGhost: false },
    );
    expect(screen.getByText('dev-panel')).toBeTruthy();
  });
});
