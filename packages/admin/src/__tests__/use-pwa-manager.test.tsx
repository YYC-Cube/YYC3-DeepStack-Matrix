/**
 * @file: use-pwa-manager.test.tsx
 * @description: usePWAManager Hook 深测 — SW 更新/清空缓存/单清/刷新全链路（fake timers 推进 2s/1.5s/0.8s/1.2s）+ 派生统计 + formatSize 三档
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[use-pwa-manager],[hook],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from './rtl';
import { usePWAManager } from '../hooks/usePWAManager';

// sonner 打桩：断言 toast 文案（hook 无 UI，toast 是唯一副作用出口之一）
const { toastMock } = vi.hoisted(() => ({
  toastMock: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: toastMock }));

const SEED_SIZE = 2_400_000 + 890_000 + 340_000 + 1_200_000 + 560_000;

describe('usePWAManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('初始态：5 个 mock 缓存/派生统计/offlineReady/在线状态', () => {
    const { result } = renderHook(() => usePWAManager());
    expect(result.current.cacheEntries).toHaveLength(5);
    expect(result.current.totalCacheSize).toBe(SEED_SIZE);
    // 总请求次数 = 48+156+6+24+12
    expect(result.current.totalCacheCount).toBe(246);
    expect(result.current.offlineReady).toBe(true);
    expect(result.current.swStatus).toBe('active');
    expect(result.current.swVersion).toBe('1.4.2');
    expect(result.current.updateAvailable).toBe(true);
    expect(result.current.isUpdating).toBe(false);
    expect(result.current.isClearing).toBe(false);
    // pwaState 聚合对象
    expect(result.current.pwaState.swStatus).toBe('active');
    expect(result.current.pwaState.totalCacheSize).toBe(SEED_SIZE);
    expect(result.current.pwaState.offlineReady).toBe(true);
  });

  it('updateSW：2s 后版本升 1.5.0 且更新入口消失；再次调用为空操作', async () => {
    const { result } = renderHook(() => usePWAManager());
    let promise: Promise<void> | null = null;
    act(() => {
      promise = result.current.updateSW();
    });
    expect(toastMock.info).toHaveBeenCalledWith('正在更新 Service Worker...');
    expect(result.current.isUpdating).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
      await promise;
    });

    expect(toastMock.success).toHaveBeenCalledWith('Service Worker 已更新到 v1.5.0');
    expect(result.current.swVersion).toBe('1.5.0');
    expect(result.current.updateAvailable).toBe(false);
    expect(result.current.isUpdating).toBe(false);

    // updateAvailable=false → 直接 return，无新 toast
    toastMock.info.mockClear();
    await act(async () => {
      await result.current.updateSW();
    });
    expect(toastMock.info).not.toHaveBeenCalled();
  });

  it('clearAllCache：1.5s 后清空全部并按释放量 toast（MB 保留 1 位）', async () => {
    const { result } = renderHook(() => usePWAManager());
    let promise: Promise<void> | null = null;
    act(() => {
      promise = result.current.clearAllCache();
    });
    expect(result.current.isClearing).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
      await promise;
    });

    expect(result.current.cacheEntries).toHaveLength(0);
    expect(result.current.totalCacheSize).toBe(0);
    expect(result.current.isClearing).toBe(false);
    // 5,390,000 / 1048576 = 5.139... → "5.1"
    expect(toastMock.success).toHaveBeenCalledWith('缓存已清空 (释放 5.1MB)');
    // 清空后 offlineReady 条件不再满足
    expect(result.current.offlineReady).toBe(false);
  });

  it('clearCache：0.8s 后仅移除目标缓存', async () => {
    const { result } = renderHook(() => usePWAManager());
    let promise: Promise<void> | null = null;
    act(() => {
      promise = result.current.clearCache('yyc3-fonts');
    });
    expect(toastMock.info).toHaveBeenCalledWith('正在清理 yyc3-fonts...');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
      await promise;
    });

    expect(result.current.cacheEntries).toHaveLength(4);
    expect(result.current.cacheEntries.some((e) => e.name === 'yyc3-fonts')).toBe(false);
    expect(toastMock.success).toHaveBeenCalledWith('yyc3-fonts 已清理');
  });

  it('refreshCache：1.2s 后全部条目 lastUpdated 刷新为当前时间', async () => {
    const { result } = renderHook(() => usePWAManager());
    const before = result.current.lastCacheUpdate;
    let promise: Promise<void> | null = null;
    act(() => {
      promise = result.current.refreshCache();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
      await promise;
    });
    expect(result.current.lastCacheUpdate).toBeGreaterThanOrEqual(before);
    // mock 种子最早 24h 前，刷新后必然更新
    expect(result.current.lastCacheUpdate).toBeGreaterThan(before);
    expect(toastMock.success).toHaveBeenCalledWith('缓存已刷新');
  });

  it('formatSize：B / KB / MB 三档边界', () => {
    const { result } = renderHook(() => usePWAManager());
    expect(result.current.formatSize(512)).toBe('512B');
    expect(result.current.formatSize(1023)).toBe('1023B');
    expect(result.current.formatSize(1024)).toBe('1.0KB');
    expect(result.current.formatSize(890_000)).toBe('869.1KB');
    expect(result.current.formatSize(1048576)).toBe('1.0MB');
    expect(result.current.formatSize(SEED_SIZE)).toBe('5.1MB');
  });

  it('TODO(defect) isOnline 冻结：useState 初始化直读 navigator.onLine 且未订阅 online/offline 事件（usePWAManager.ts:43-45），网络切换后永远不更新', () => {
    const { result } = renderHook(() => usePWAManager());
    expect(result.current.isOnline).toBe(true);
    // 真实行为断言：派发 offline 事件后 isOnline 仍为 true（无事件订阅）；
    // 建议改为 window.addEventListener('online'/'offline') 驱动的响应式状态（参照 NetworkConfig 2026-10-16 C12 修复）
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current.isOnline).toBe(true);
  });
});
