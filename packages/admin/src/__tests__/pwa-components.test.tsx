/**
 * @file: pwa-components.test.tsx
 * @description: PWAStatusPanel + PWAInstallPrompt 组件深测 — 状态卡四联/更新按钮（fake timers 2s）/缓存列表单清/全清空态/ViewContext isMobile 布局/安装提示双路径
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[pwa],[component],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { PWAStatusPanel } from '../PWAStatusPanel';
import { PWAInstallPrompt } from '../PWAInstallPrompt';
import { ViewContext } from '@yyc3-deepstack/core/view-context';

beforeEach(() => {
  localStorage.clear();
  cleanup();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('PWAStatusPanel', () => {
  it('默认渲染：SW 运行中 v1.4.2/缓存总大小/在线/离线就绪/缓存列表 5 条', () => {
    render(<PWAStatusPanel />);
    expect(screen.getByTestId('pwa-status-panel')).toBeTruthy();
    expect(screen.getByText('PWA & 离线管理')).toBeTruthy();
    expect(screen.getByText('运行中')).toBeTruthy();
    expect(screen.getByText('Service Worker 状态 · v1.4.2')).toBeTruthy();
    // 缓存总大小 5,390,000 → 5.1MB；总条目 {n} 项 → 246 项
    expect(screen.getByText('5.1MB')).toBeTruthy();
    expect(screen.getByText(/246 项/)).toBeTruthy();
    expect(screen.getByText('在线')).toBeTruthy();
    expect(screen.getByText('离线就绪')).toBeTruthy();
    // 更新按钮可见（updateAvailable 默认 true）
    expect(screen.getByTestId('update-sw-btn')).toBeTruthy();
    expect(screen.getByText(/v1.4.2 → v1.5.0/)).toBeTruthy();
    // 缓存列表 5 条
    expect(screen.getByTestId('cache-yyc3-static-v1')).toBeTruthy();
    expect(screen.getByTestId('cache-yyc3-fonts')).toBeTruthy();
    expect(screen.getAllByTestId(/^clear-yyc3-/).length).toBe(5);
  });

  it('ViewContext isMobile=true → 状态卡与按钮区切换移动布局', () => {
    render(
      <ViewContext.Provider value={{ isMobile: true } as never}>
        <PWAStatusPanel />
      </ViewContext.Provider>,
    );
    expect(screen.getByText('运行中')).toBeTruthy();
  });

  it('立即更新：2s 后 v1.5.0 且更新按钮消失（更新中禁用态）', async () => {
    render(<PWAStatusPanel />);
    fireEvent.click(screen.getByTestId('update-sw-btn'));
    // isUpdating=true → 按钮禁用 + 更新中文案
    expect((screen.getByTestId('update-sw-btn') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('更新中...')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText('Service Worker 状态 · v1.5.0')).toBeTruthy();
    expect(screen.queryByTestId('update-sw-btn')).toBeNull();
  });

  it('单清缓存：0.8s 后条目移除；清空全部：1.5s 后空态', async () => {
    render(<PWAStatusPanel />);
    // 单清 fonts
    fireEvent.click(screen.getByTestId('clear-yyc3-fonts'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(screen.queryByTestId('cache-yyc3-fonts')).toBeNull();
    expect(screen.getAllByTestId(/^clear-yyc3-/).length).toBe(4);

    // 全清
    await act(async () => {
      fireEvent.click(screen.getByTestId('clear-all-cache-btn'));
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(screen.getByText('缓存为空')).toBeTruthy();
    expect((screen.getByTestId('clear-all-cache-btn') as HTMLButtonElement).disabled).toBe(true);
    // 清空后 offlineReady=false → 未就绪
    expect(screen.getByText('未就绪')).toBeTruthy();
  });

  it('刷新缓存：1.2s 后列表仍 5 条（lastUpdated 刷新无可见变化）', async () => {
    render(<PWAStatusPanel />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('refresh-cache-btn'));
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(screen.getAllByTestId(/^cache-yyc3-/).length).toBe(5);
  });
});

describe('PWAInstallPrompt', () => {
  type MMListener = (e: { matches: boolean }) => void;

  function installMatchMediaStub(initialStandalone: boolean) {
    const listeners = new Set<MMListener>();
    const mql = {
      matches: initialStandalone,
      addEventListener: (_: string, l: MMListener) => listeners.add(l),
      removeEventListener: (_: string, l: MMListener) => listeners.delete(l),
    };
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql));
    return () => listeners.forEach((l) => l({ matches: !mql.matches }));
  }

  it('无 beforeinstallprompt 且未安装 → 不渲染', () => {
    installMatchMediaStub(false);
    const { container } = render(<PWAInstallPrompt />);
    expect(container.innerHTML).toBe('');
  });

  it('事件捕获后渲染横幅：安装按钮 + 关闭按钮；accepted 后消失', async () => {
    installMatchMediaStub(false);
    const { container } = render(<PWAInstallPrompt />);
    act(() => {
      const ev = new Event('beforeinstallprompt');
      Object.assign(ev, {
        prompt: vi.fn(),
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      });
      window.dispatchEvent(ev);
    });
    expect(container.textContent).toContain('安装 CP-IM Cloud');
    expect(container.textContent).toContain('添加到桌面，获得原生应用体验，支持离线使用');

    // accepted → 横幅消失（fake timers 下用微任务冲刷，不走 waitFor 轮询）
    fireEvent.click(screen.getByText('安装到桌面'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.innerHTML).toBe('');
  });

  it('关闭按钮：dismiss 写 localStorage；重挂后即使有事件也不再出现', () => {
    installMatchMediaStub(false);
    const { container, unmount } = render(<PWAInstallPrompt />);
    act(() => {
      const ev = new Event('beforeinstallprompt');
      Object.assign(ev, {
        prompt: vi.fn(),
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      });
      window.dispatchEvent(ev);
    });
    expect(container.textContent).toContain('安装 CP-IM Cloud');
    // 关闭按钮（无文案，含 X 图标）
    const closeBtn = container.querySelector('button')!;
    fireEvent.click(closeBtn);
    expect(container.innerHTML).toBe('');
    expect(localStorage.getItem('pwa_install_dismissed')).toBe('true');
    unmount();

    // 重挂：dismissed 持久化 → canInstall=false → 不渲染
    const again = render(<PWAInstallPrompt />);
    expect(again.container.innerHTML).toBe('');
  });

  it('dismissed 结局：点击安装后横幅保留（promptInstall=false）', async () => {
    installMatchMediaStub(false);
    const { container } = render(<PWAInstallPrompt />);
    act(() => {
      const ev = new Event('beforeinstallprompt');
      Object.assign(ev, {
        prompt: vi.fn(),
        userChoice: Promise.resolve({ outcome: 'dismissed' }),
      });
      window.dispatchEvent(ev);
    });
    expect(container.textContent).toContain('安装 CP-IM Cloud');
    fireEvent.click(screen.getByText('安装到桌面'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.textContent).toContain('安装 CP-IM Cloud');
  });

  it('standalone（已安装）环境：即使派发事件也不渲染', () => {
    installMatchMediaStub(true);
    const { container } = render(<PWAInstallPrompt />);
    act(() => {
      const ev = new Event('beforeinstallprompt');
      Object.assign(ev, {
        prompt: vi.fn(),
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      });
      window.dispatchEvent(ev);
    });
    expect(container.innerHTML).toBe('');
    vi.unstubAllGlobals();
  });
});
