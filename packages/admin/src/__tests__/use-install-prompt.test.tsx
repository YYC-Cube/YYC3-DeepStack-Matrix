/**
 * @file: use-install-prompt.test.tsx
 * @description: useInstallPrompt Hook 深测 — beforeinstallprompt 事件捕获 / promptInstall 双结局 / dismiss 持久化 / matchMedia 变更订阅
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[use-install-prompt],[hook],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from './rtl';
import { useInstallPrompt } from '../hooks/useInstallPrompt';

type MMListener = (e: { matches: boolean }) => void;

/** matchMedia 桩：standalone 查询可编程切换 */
function installMatchMediaStub(initialStandalone: boolean) {
  const listeners = new Set<MMListener>();
  const mql = {
    matches: initialStandalone,
    addEventListener: (_: string, l: MMListener) => listeners.add(l),
    removeEventListener: (_: string, l: MMListener) => listeners.delete(l),
  };
  const stub = vi.fn().mockReturnValue(mql);
  vi.stubGlobal('matchMedia', stub);
  return {
    setStandalone(v: boolean) {
      mql.matches = v;
      listeners.forEach((l) => l({ matches: v }));
    },
  };
}

/** 构造 BeforeInstallPromptEvent 形状的事件并派发（act 内派发以冲刷 setState） */
function fireBeforeInstallPrompt(outcome: 'accepted' | 'dismissed') {
  const prompt = vi.fn();
  const userChoice = Promise.resolve({ outcome });
  const ev = new Event('beforeinstallprompt');
  Object.assign(ev, { prompt, userChoice });
  act(() => {
    window.dispatchEvent(ev);
  });
  return { prompt };
}

describe('useInstallPrompt', () => {
  let mm: ReturnType<typeof installMatchMediaStub>;

  beforeEach(() => {
    localStorage.clear();
    mm = installMatchMediaStub(false);
    vi.stubGlobal('navigator', { ...window.navigator, standalone: undefined });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('初始：无事件 + 非 standalone → canInstall=false', () => {
    const { result } = renderHook(() => useInstallPrompt());
    expect(result.current.isInstalled).toBe(false);
    expect(result.current.canInstall).toBe(false);
  });

  it('beforeinstallprompt 捕获 → canInstall=true；accepted 结局 → isInstalled=true', async () => {
    const { result } = renderHook(() => useInstallPrompt());
    const { prompt } = fireBeforeInstallPrompt('accepted');
    expect(result.current.canInstall).toBe(true);

    let ok: boolean | null = null;
    await act(async () => {
      ok = await result.current.promptInstall();
    });
    expect(prompt).toHaveBeenCalled();
    expect(ok).toBe(true);
    expect(result.current.isInstalled).toBe(true);
    // 事件对象被消费 → canInstall 回落 false
    expect(result.current.canInstall).toBe(false);
  });

  it('dismissed 结局：promptInstall 返回 false，事件保留', async () => {
    const { result } = renderHook(() => useInstallPrompt());
    fireBeforeInstallPrompt('dismissed');
    let ok: boolean | null = null;
    await act(async () => {
      ok = await result.current.promptInstall();
    });
    expect(ok).toBe(false);
    expect(result.current.canInstall).toBe(true);
  });

  it('dismiss：写入 localStorage 并隐藏；重挂后仍隐藏', () => {
    const { result, unmount } = renderHook(() => useInstallPrompt());
    fireBeforeInstallPrompt('accepted');
    act(() => result.current.dismiss());
    expect(result.current.canInstall).toBe(false);
    expect(localStorage.getItem('pwa_install_dismissed')).toBe('true');
    unmount();

    const again = renderHook(() => useInstallPrompt());
    expect(again.result.current.canInstall).toBe(false);
  });

  it('standalone 环境（已安装）→ isInstalled=true；matchMedia change 事件同步状态', () => {
    mm = installMatchMediaStub(true);
    const { result } = renderHook(() => useInstallPrompt());
    expect(result.current.isInstalled).toBe(true);

    act(() => mm.setStandalone(false));
    expect(result.current.isInstalled).toBe(false);
    act(() => mm.setStandalone(true));
    expect(result.current.isInstalled).toBe(true);
  });

  it('无 deferredPrompt 时 promptInstall 直接 false', async () => {
    const { result } = renderHook(() => useInstallPrompt());
    let ok: boolean | null = null;
    await act(async () => {
      ok = await result.current.promptInstall();
    });
    expect(ok).toBe(false);
  });
});
