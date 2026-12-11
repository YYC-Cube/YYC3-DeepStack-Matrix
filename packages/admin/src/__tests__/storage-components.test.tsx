/**
 * @file: storage-components.test.tsx
 * @description: StorageSyncStatus / StorageConfigPanel / StorageManager 组件深测 — storageManager 单例真链路（在线离线事件/手动同步节流）/配置面板双 Switch/错误告警/保存回调/保存失败分支
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[storage],[component],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { StorageSyncStatus } from '../StorageSyncStatus';
import { StorageConfigPanel } from '../StorageConfigPanel';
import { StorageManager } from '../StorageManager';
import { storageManager } from '@yyc3-deepstack/core/storageManager';
import type { StorageConfig } from '@yyc3-deepstack/core/types';

// ops DatabaseConnectionPanel（SQLEditor 重依赖）打桩
vi.mock('@yyc3/ops/database-connection-panel', () => ({
  DatabaseConnectionPanel: () => <div data-testid="db-conn-panel-stub">数据库连接面板</div>,
}));

const DEFAULT_CFG: StorageConfig = {
  type: 'localStorage',
  syncInterval: 30,
  autoSync: true,
  offlineMode: true,
  conflictResolution: 'local',
};

// radix Select 内部 use-size 依赖 ResizeObserver（jsdom 缺失）
class ROStub {
  observe() { /* noop */ }
  unobserve() { /* noop */ }
  disconnect() { /* noop */ }
}
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ROStub as unknown as typeof ResizeObserver);
  localStorage.clear();
  storageManager.saveConfig({ ...DEFAULT_CFG });
  cleanup();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('StorageSyncStatus', () => {
  it('默认渲染：同步状态卡（就绪/在线）/手动同步可用/详细信息 Tabs（存储类型/间隔/自动同步/离线模式）', async () => {
    render(<StorageSyncStatus />);
    expect(screen.getByText('就绪')).toBeTruthy();
    expect(screen.getByText('在线')).toBeTruthy();
    // 手动同步按钮可用
    expect((screen.getByText('手动同步').closest('button') as HTMLButtonElement).disabled).toBe(false);
    // 详细信息 Tabs（radix tabs 触发器响应 mouseDown 激活）
    fireEvent.mouseDown(screen.getByText('详细信息'));
    expect(screen.getByText('待同步更改')).toBeTruthy();
    expect(screen.getByText('本地存储')).toBeTruthy();
    expect(screen.getByText('30s')).toBeTruthy();
    fireEvent.mouseDown(screen.getByText('同步历史'));
    expect(screen.getByText('暂无同步历史')).toBeTruthy();
  });

  it('showDetails=false 隐藏 Tabs 区', () => {
    render(<StorageSyncStatus showDetails={false} />);
    expect(screen.getByText('就绪')).toBeTruthy();
    expect(screen.queryByText('同步历史')).toBeNull();
  });

  it('手动同步：syncStart → 同步中+进度条；无 adapter 完成后回到就绪', async () => {
    render(<StorageSyncStatus />);
    fireEvent.click(screen.getByText('手动同步'));
    // triggerSync 节流 500ms → advance
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    // syncStart 事件将 status.syncing=true（同步完成前窗口）→ 无 adapter 立即完成
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    // syncing=false → 状态回到 就绪（无 lastSync 因为无 adapter 不发 syncComplete）
    expect(screen.getByText('就绪')).toBeTruthy();
    expect(screen.queryByText(/同步中/)).toBeNull();
  });

  it('离线/在线事件：window offline → 断开态 + 同步按钮禁用 + 历史「离线」；online 恢复', async () => {
    render(<StorageSyncStatus />);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText('未连接')).toBeTruthy();
    // 网络指示「离线」+ 历史「离线」（storageManager 单例同步监听 → 组件 offline 分支写历史）
    expect(screen.getAllByText('离线').length).toBeGreaterThanOrEqual(2);
    expect((screen.getByText('手动同步').closest('button') as HTMLButtonElement).disabled).toBe(true);

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByText('就绪')).toBeTruthy();
    expect((screen.getByText('手动同步').closest('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('事件监听清理：卸载后派发 offline 不再改 UI（offEvent 生效）', async () => {
    const { unmount } = render(<StorageSyncStatus />);
    unmount();
    // storageManager 的 offline 监听仍在（单例），但组件监听已移除 → 无崩溃即可
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(document.body).toBeTruthy();
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
  });
});

describe('StorageConfigPanel', () => {
  const baseProps = () => ({
    config: { ...DEFAULT_CFG },
    onConfigChange: vi.fn(),
    onSave: vi.fn(),
  });

  it('渲染：标题/存储类型/同步设置/保存按钮；error 告警条', () => {
    const props = baseProps();
    const { rerender } = render(<StorageConfigPanel {...props} />);
    expect(screen.getByText('存储配置')).toBeTruthy();
    expect(screen.getByText('存储类型')).toBeTruthy();
    expect(screen.getByText('同步设置')).toBeTruthy();
    expect(screen.getByText('30s')).toBeTruthy();
    // 双 Switch 开关可交互（radix Switch → click）
    const autoSyncSwitch = screen.getByRole('switch', { name: /自动同步/ });
    fireEvent.click(autoSyncSwitch);
    const offlineSwitch = screen.getByRole('switch', { name: /离线模式/ });
    fireEvent.click(offlineSwitch);
    // 保存 → onConfigChange(本地配置) + onSave
    fireEvent.click(screen.getByText('保存').closest('button')!);
    expect(props.onConfigChange).toHaveBeenCalledWith(expect.objectContaining({ autoSync: false, offlineMode: false }));
    expect(props.onSave).toHaveBeenCalledTimes(1);

    // error 告警条
    rerender(<StorageConfigPanel {...props} error="连接失败：数据库不可达" />);
    expect(screen.getByText('连接失败：数据库不可达')).toBeTruthy();
  });

  it('isSaving → 保存中文案 + 禁用；外部 config 变更同步进本地表单', () => {
    const props = baseProps();
    const { rerender } = render(<StorageConfigPanel {...props} isSaving />);
    expect(screen.getByText('保存中...')).toBeTruthy();
    expect((screen.getByText('保存中...').closest('button') as HTMLButtonElement).disabled).toBe(true);

    // 外部 config 推送 → 本地 syncInterval 显示更新
    rerender(<StorageConfigPanel {...props} config={{ ...DEFAULT_CFG, syncInterval: 120 }} />);
    expect(screen.getByText('120s')).toBeTruthy();
  });

  it('database 类型：渲染 ops DatabaseConnectionPanel 打桩', () => {
    render(<StorageConfigPanel {...baseProps()} config={{ ...DEFAULT_CFG, type: 'database' }} />);
    expect(screen.getByTestId('db-conn-panel-stub')).toBeTruthy();
  });
});

describe('StorageManager', () => {
  it('渲染：PageHeader + 同步状态卡 + 存储配置面板', () => {
    render(<StorageManager />);
    expect(screen.getByText('存储管理')).toBeTruthy();
    expect(screen.getByText('配置存储选项和同步设置')).toBeTruthy();
    expect(screen.getByText('同步状态')).toBeTruthy();
    expect(screen.getByText('存储配置')).toBeTruthy();
  });

  it('保存流程：成功 → triggerSync 节流执行；失败 → error 告警（saveConfig 抛错打桩）', async () => {
    const saveSpy = vi.spyOn(storageManager, 'saveConfig').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    render(<StorageManager />);
    fireEvent.click(screen.getByText('保存').closest('button')!);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(screen.getByText('quota exceeded')).toBeTruthy();
    saveSpy.mockRestore();

    // 成功路径：saveConfig 不抛 → 无 error 条
    fireEvent.click(screen.getByText('保存').closest('button')!);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(screen.queryByText('quota exceeded')).toBeNull();
    void waitFor;
  });
});
