/**
 * @file: lib-ai-family-sync.test.ts
 * @description: AIFamilySyncEngine 单元测试 — push/pull/全量/增量/冲突解决/队列/统计/持久化
 *   fake timers 全链路（模拟服务器延迟 100-300ms、单项同步 50-150ms、自动同步 5s 轮询）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[sync]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  AIFamilySyncEngine,
  getSyncInstance,
  destroySyncInstance,
  formatSyncStatus,
  estimateSyncTime,
  type SyncPayload,
} from '../lib/ai-family-sync';
import type { AIFamilyDevice } from '../lib/ai-family.types';

function mkDevice(overrides: Partial<AIFamilyDevice> = {}): Omit<AIFamilyDevice, 'isOnline' | 'lastSyncAt'> {
  return {
    id: 'member-1',
    deviceId: 'dev-mac-1',
    deviceType: 'laptop',
    deviceName: 'My MacBook',
    capabilities: ['camera', 'microphone'],
    ...overrides,
  };
}

function onlineEngine(config?: Record<string, unknown>): AIFamilySyncEngine {
  const eng = new AIFamilySyncEngine({ autoSync: false, ...config });
  eng.registerCurrentDevice(mkDevice());
  return eng;
}

describe('AIFamilySyncEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    destroySyncInstance();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('registerCurrentDevice：在线注册并持久化', () => {
    const eng = onlineEngine();
    const dev = eng.getCurrentDevice()!;
    expect(dev.deviceId).toBe('dev-mac-1');
    expect(dev.isOnline).toBe(true); // jsdom navigator.onLine === true
    expect(dev.lastSyncAt).toBeGreaterThan(0);
    expect(eng.getRegisteredDevices()).toHaveLength(0); // memberDevices 是"其他设备"表
    expect(localStorage.getItem('yyc3_sync_device_state')).toBeTruthy();
  });

  it('pushChange：入队 + 记录本地变更 + 递增 version', async () => {
    const eng = onlineEngine();
    const p1 = await eng.pushChange('memories', 'm1', { a: 1 }, 'create');
    const p2 = await eng.pushChange('memories', 'm1', { a: 2 }, 'update');
    expect(p1.version).toBe(1);
    expect(p2.version).toBe(2);
    expect(p2.sourceDeviceId).toBe('dev-mac-1');

    const pulled = await eng.pullChanges('memories');
    expect(pulled).toHaveLength(2);
    expect((await eng.pullChanges('memories', 1)).map((c) => c.version)).toEqual([2]);
    expect((await eng.pullChanges()).length).toBe(2);
    expect(eng.getSyncStatus()).toBe('pending'); // 队列非空
  });

  it('pushChange 离线时不触发立即同步', async () => {
    const eng = new AIFamilySyncEngine({ autoSync: false });
    eng.registerCurrentDevice(mkDevice());
    // 模拟离线（onLine 定义在 Navigator.prototype 上，实例属性覆盖后需删除还原）
    const hadOwn = Object.prototype.hasOwnProperty.call(window.navigator, 'onLine');
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    try {
      await eng.pushChange('messages', 'msg1', { t: 1 });
      expect(eng.isOffline()).toBe(true);
      expect(eng.getSyncStatus()).toBe('offline');
    } finally {
      if (!hadOwn) { delete (window.navigator as unknown as Record<string, unknown>).onLine; }
      else { Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true }); }
    }
  });

  it('fullSync：成功同步并清空本地变更', async () => {
    const eng = onlineEngine();
    await eng.pushChange('memories', 'm1', { a: 1 });
    await eng.pushChange('chats', 'c1', { b: 2 });

    const completed = vi.fn();
    eng.on('sync:completed', completed);

    const p = eng.fullSync();
    await vi.advanceTimersByTimeAsync(500);
    const result = await p;

    expect(result.success).toBe(true);
    // 修复回归断言：fullSync 的"远端变更"是 pullChanges() 读回的同一批本地变更，
    // 按版本并集去重后不再双重计数（原 entitiesSynchronized=2×实际=4），
    // 且同一 payload 与自身比较不再触发自冲突（原 conflictsDetected=2）。
    expect(result.entitiesSynchronized).toBe(2);
    expect(result.conflictsDetected).toBe(0);
    expect(completed).toHaveBeenCalledTimes(1);
    expect((await eng.pullChanges())).toHaveLength(0); // clearSyncedChanges
    // fullSync 只清 localChanges，不清 syncQueue → 状态仍为 pending（队列语义）
    expect(eng.getSyncStatus()).toBe('pending');
  });

  it('fullSync 冲突检测：同实体两个版本且时间戳接近(<1s)触发 last-write-wins', async () => {
    const eng = onlineEngine();
    await eng.pushChange('memories', 'm1', { v: 'local' });
    await eng.pushChange('memories', 'm1', { v: 'edited' });

    // fullSync 内部 pullChanges 读回本地变更：同一 payload 自身（version 相同）跳过；
    // 同实体不同版本（p1 vs p2）时间戳相同 → 冲突
    const p = eng.fullSync();
    await vi.advanceTimersByTimeAsync(500);
    const result = await p;

    expect(result.conflictsDetected).toBe(1);
    const conflicts = eng.getConflicts();
    expect(conflicts).toHaveLength(1);
    // 时间戳完全相同 → remoteTimestamp > localTimestamp 为 false → local 胜出
    expect(conflicts[0]!.resolvedWith).toBe('local');
    expect(conflicts[0]!.resolvedAt).toBeGreaterThan(0);
    expect(eng.getSyncStatistics().conflictsResolved).toBe(1);
  });

  it('incrementalSync：空队列直接返回 0；非空队列同步后清空', async () => {
    const eng = onlineEngine();
    expect(await eng.incrementalSync()).toEqual({
      success: true,
      changesSynchronized: 0,
      durationMs: 0,
    });

    await eng.pushChange('memories', 'm1', { a: 1 });
    await eng.pushChange('memories', 'm2', { a: 2 });

    const p = eng.incrementalSync();
    await vi.advanceTimersByTimeAsync(500);
    const result = await p;
    expect(result.success).toBe(true);
    expect(result.changesSynchronized).toBe(2);
    expect(eng.getSyncStatus()).toBe('synced');
  });

  it('冲突策略 manual：emit 手动解决事件；手动解决按 conflict.id 命中', async () => {
    const eng = new AIFamilySyncEngine({ autoSync: false, conflictStrategy: 'manual' });
    eng.registerCurrentDevice(mkDevice());
    await eng.pushChange('memories', 'm1', { v: 1 });
    await eng.pushChange('memories', 'm1', { v: 2 }); // 同实体两版本 → 真实冲突

    const manualSpy = vi.fn();
    const resolvedSpy = vi.fn();
    eng.on('conflict:requires-manual-resolution', manualSpy);
    eng.on('conflict:resolved', resolvedSpy);

    const p = eng.fullSync();
    await vi.advanceTimersByTimeAsync(500);
    await p;

    expect(manualSpy).toHaveBeenCalledTimes(1);
    const conflicts = eng.getConflicts();
    expect(conflicts[0]!.resolvedWith).toBeUndefined();
    expect(eng.getSyncStatistics().conflictsResolved).toBe(0);

    // 修复回归断言：conflicts 表以 `${entityType}:${entityId}` 为键，
    // 手动解决按 conflict.id 匹配（原实现把 id 当表键查询永远 miss，静默失效）。
    eng.manuallyResolveConflict(conflicts[0]!.id, 'merge', { v: 'merged' });
    expect(eng.getConflicts()[0]!.resolvedWith).toBe('merge');
    expect(eng.getConflicts()[0]!.resolvedAt).toBeGreaterThan(0);
    expect(eng.getSyncStatistics().conflictsResolved).toBe(1);
    expect(resolvedSpy).toHaveBeenCalledTimes(1);
    // merge 决议回写一条 conflict-resolve 变更
    const pushed = await eng.pullChanges('memories');
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.operation).toBe('conflict-resolve');
    expect(pushed[0]!.data).toEqual({ v: 'merged' });
  });

  it('手动解决未知冲突静默忽略', () => {
    const eng = onlineEngine();
    expect(() => eng.manuallyResolveConflict('nope', 'local')).not.toThrow();
  });

  it('first-write-wins：时间戳相同→remote 胜出（localTimestamp < remoteTimestamp 为 false）', async () => {
    const eng = new AIFamilySyncEngine({ autoSync: false, conflictStrategy: 'first-write-wins' });
    eng.registerCurrentDevice(mkDevice());
    await eng.pushChange('memories', 'm1', { v: 1 });
    await eng.pushChange('memories', 'm1', { v: 2 }); // 同实体两版本 → 真实冲突

    const p = eng.fullSync();
    await vi.advanceTimersByTimeAsync(500);
    await p;

    expect(eng.getConflicts()[0]!.resolvedWith).toBe('remote');
  });

  it('队列上限：超过 maxQueueSize 丢弃最旧条目', async () => {
    const eng = onlineEngine({ maxQueueSize: 3 });
    for (let i = 0; i < 5; i++) {
      await eng.pushChange('memories', `m${i}`, { i });
    }
    // 队列保留最后 3 条；状态仍 pending
    expect(eng.getSyncStatus()).toBe('pending');
    // version 单调递增不受队列淘汰影响
    const pulled = await eng.pullChanges('memories');
    expect(pulled[pulled.length - 1]!.version).toBe(5);
  });

  it('广播 API：emit broadcast 事件', async () => {
    const eng = onlineEngine();
    const sentSpy = vi.fn();
    const allSpy = vi.fn();
    eng.on('broadcast:sent', sentSpy);
    eng.on('broadcast:to-all', allSpy);

    const payload: SyncPayload<{ t: number }> = {
      operation: 'update',
      entityType: 'memories',
      entityId: 'm1',
      data: { t: 1 },
      timestamp: Date.now(),
      sourceDeviceId: 'dev-mac-1',
      version: 1,
    };

    eng.broadcastToDevice('dev-other', payload);
    expect(sentSpy).toHaveBeenCalledTimes(1);

    eng.broadcastToAllDevices(payload);
    expect(allSpy).toHaveBeenCalledTimes(1);
    expect(allSpy.mock.calls[0]![0].deviceCount).toBe(0); // 无已注册的其他设备
  });

  it('统计与单例', async () => {
    destroySyncInstance();
    const eng = onlineEngine({ autoSync: false });
    await eng.pushChange('memories', 'm1', { a: 1 });
    const p = eng.fullSync();
    await vi.advanceTimersByTimeAsync(500);
    await p;

    const stats = eng.getSyncStatistics();
    expect(stats.totalSyncs).toBeGreaterThanOrEqual(1);
    expect(stats.dataTransferredBytes).toBeGreaterThan(0);
    expect(stats.lastSyncAt).toBeGreaterThan(0);

    const s1 = getSyncInstance({ autoSync: false });
    const s2 = getSyncInstance();
    expect(s1).toBe(s2);
    destroySyncInstance();
    const s3 = getSyncInstance({ autoSync: false });
    expect(s3).not.toBe(s1);
    s3.destroy();
    destroySyncInstance();
  });

  it('localStorage 持久化：新实例恢复队列与版本', async () => {
    const eng1 = onlineEngine({ autoSync: false });
    await eng1.pushChange('memories', 'm1', { a: 1 });
    eng1.destroy();

    const eng2 = new AIFamilySyncEngine({ autoSync: false });
    eng2.registerCurrentDevice(mkDevice());
    // 队列从 localStorage 恢复（yyc3_sync_queue）
    expect(eng2.getSyncStatus()).toBe('pending');
    eng2.destroy();
  });

  it('destroy 清理状态且先广播 destroyed 再清监听器', () => {
    const eng = onlineEngine();
    const destroyed = vi.fn();
    eng.on('destroyed', destroyed);
    eng.destroy();
    // 修复回归断言：destroy() 先 emit("destroyed")（监听器仍在场）再清理，
    // 监听器应收到 1 次；重复 destroy 幂等（监听器已清，不再重发）。
    expect(destroyed).toHaveBeenCalledTimes(1);
    expect(eng.getRegisteredDevices()).toHaveLength(0);
    eng.destroy(); // 幂等
    expect(destroyed).toHaveBeenCalledTimes(1);
  });

  it('autoSync 定时器：online 时周期性处理队列', async () => {
    const eng = new AIFamilySyncEngine({ autoSync: true, syncIntervalMs: 1000 });
    eng.registerCurrentDevice(mkDevice());
    await eng.pushChange('memories', 'm1', { a: 1 }); // pushChange 已触发一次即时同步
    await vi.advanceTimersByTimeAsync(500);
    // 即时同步完成后队列已清空
    expect(eng.getSyncStatus()).toBe('synced');
    eng.destroy();
  });
});

describe('formatSyncStatus / estimateSyncTime', () => {
  it('formatSyncStatus 全量映射', () => {
    expect(formatSyncStatus('synced')).toMatchObject({ label: '已同步', color: '#10B981' });
    expect(formatSyncStatus('syncing').label).toBe('同步中...');
    expect(formatSyncStatus('pending').label).toBe('待同步');
    expect(formatSyncStatus('conflict').label).toBe('有冲突');
    expect(formatSyncStatus('offline').label).toBe('离线');
    expect(formatSyncStatus('error').label).toBe('错误');
    expect(formatSyncStatus('unknown' as never).label).toBe('未知');
  });

  it('estimateSyncTime 阶梯推荐', () => {
    const fast = estimateSyncTime(10, 10); // 100KB → 0.8s
    expect(fast.estimatedSeconds).toBeLessThan(5);
    expect(fast.recommendation).toBe('快速同步，无需优化');

    const normal = estimateSyncTime(300, 10); // 3000KB → 24s
    expect(normal.estimatedSeconds).toBe(24);
    expect(normal.recommendation).toBe('正常同步速度');

    const compress = estimateSyncTime(600, 10); // 48s
    expect(compress.recommendation).toBe('建议启用压缩以加速同步');

    const huge = estimateSyncTime(2000, 10); // 160s
    expect(huge.recommendation).toBe('大量数据，建议使用增量同步或分批处理');
    // bandwidthRequiredKbps = ceil(totalKB*8/estimatedSeconds)
    expect(huge.bandwidthRequiredKbps).toBe(Math.ceil((2000 * 10 * 8) / huge.estimatedSeconds));
  });
});
