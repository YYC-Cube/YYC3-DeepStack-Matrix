/**
 * @file: lib-yyc3-cluster-manager.test.ts
 * @description: YYC3ClusterManager 单元测试 — 节点注册/SSH 会话/任务调度/心跳/事件/单例
 *   fake timers 全链路（SSH 模拟连接 1000ms、命令执行 50ms、文件传输 10ms interval、心跳 30s）
 * @author: YanYuCloudCube Team
 * @version: v1.0.1
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[cluster]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  YYC3ClusterManager,
  YYC3_PREDEFINED_DEVICES,
  getYYC3ClusterInstance,
  destroyYYC3ClusterInstance,
} from '../lib/yyc3-cluster-manager';
import type { DistributedTask } from '../lib/yyc3-cluster.types';
import { generateYYC3NodeId, CONNECTION_TIMEOUT_MS, HEARTBEAT_INTERVAL_MS } from '../lib/yyc3-cluster.types';

/** 构造合法的任务入参（Omit<DistributedTask, 系统生成字段>） */
function mkTask(overrides: Partial<DistributedTask> = {}): Omit<DistributedTask, 'taskId' | 'status' | 'progress' | 'results' | 'retryCount'> {
  return {
    taskType: 'shell-command',
    name: 'test-task',
    payload: 'echo ok',
    scheduledBy: 'yyc3-77',
    scheduledAt: Date.now(),
    priority: 'normal',
    assignedNodes: [],
    executionStrategy: 'single-node',
    maxRetries: 3,
    ...overrides,
  };
}

describe('YYC3 预定义设备表', () => {
  it('包含 8 台设备且 deviceId 均合法', () => {
    expect(YYC3_PREDEFINED_DEVICES).toHaveLength(8);
    for (const d of YYC3_PREDEFINED_DEVICES) {
      expect(d.deviceId.fullName).toMatch(/^yyc3-\d+$/);
    }
  });

  it('含旗舰 yyc3-33 与 NAS yyc3-45', () => {
    const ids = YYC3_PREDEFINED_DEVICES.map((d) => d.deviceId.fullName);
    expect(ids).toContain('yyc3-33');
    expect(ids).toContain('yyc3-45');
  });
});

describe('YYC3ClusterManager', () => {
  let mgr: YYC3ClusterManager;

  beforeEach(() => {
    vi.useFakeTimers();
    destroyYYC3ClusterInstance();
    mgr = new YYC3ClusterManager();
  });

  afterEach(() => {
    mgr.destroy();
    destroyYYC3ClusterInstance();
    vi.useRealTimers();
  });

  it('初始化：8 节点全部 offline，统计正确', () => {
    expect(mgr.getAllNodes()).toHaveLength(8);
    expect(mgr.getOnlineNodes()).toHaveLength(0);
    expect(mgr.getOfflineNodes()).toHaveLength(8);

    const stats = mgr.getClusterStatistics();
    expect(stats.totalNodes).toBe(8);
    expect(stats.onlineNodes).toBe(0);
    expect(stats.offlineNodes).toBe(8);
    const expectCPU = YYC3_PREDEFINED_DEVICES.reduce((s, d) => s + d.specs.cpu.cores, 0);
    expect(stats.totalCPUcores).toBe(expectCPU);
  });

  it('区域分布含 local-lan 与 cloud-apac，且 backupNodes 排除 NAS', () => {
    const topo = mgr.getTopology();
    const regionNames = topo.regions.map((r) => r.region);
    expect(regionNames).toContain('local-lan');
    expect(regionNames).toContain('cloud-apac');
    const lan = topo.regions.find((r) => r.region === 'local-lan');
    expect(lan!.backupNodes).not.toContain('yyc3-45');
    expect(lan!.nodeCount).toBeGreaterThan(0);
  });

  it('getNode/getNodesByRole/getNodesByLocation', () => {
    expect(mgr.getNode('yyc3-77')?.role).toBe('development');
    expect(mgr.getNode('nope')).toBeUndefined();
    expect(mgr.getNodesByRole('cloud-node')).toHaveLength(2);
    expect(mgr.getNodesByRole('nothing').length).toBe(0);
    expect(mgr.getNodesByLocation('home-network')).toHaveLength(2);
  });

  it('registerNode 非法 ID 抛错', () => {
    expect(() =>
      mgr.registerNode({ deviceId: { prefix: 'yyc3', number: 'abc', fullName: 'yyc3-abc' } }),
    ).toThrow(/Invalid YYC3 device ID/);
    expect(() => mgr.registerNode({} as never)).toThrow(/Invalid YYC3 device ID/);
  });

  it('registerNode 新节点默认 online 并入统计', () => {
    const node = mgr.registerNode({
      deviceId: generateYYC3NodeId('99'),
      hostname: 'yyc3-99.test',
    });
    expect(node.status).toBe('online');
    expect(node.hostname).toBe('yyc3-99.test');
    expect(node.ssh.enabled).toBe(false); // 默认 SSH 配置
    expect(mgr.getOnlineNodes()).toHaveLength(1);
    expect(mgr.getClusterStatistics().totalNodes).toBe(9);
  });

  it('registerNode 已存在节点走更新分支并 emit node:updated', () => {
    const updated = vi.fn();
    mgr.on('node:updated', updated);
    const existing = mgr.getNode('yyc3-77')!;
    const result = mgr.registerNode({ deviceId: { ...existing.deviceId }, description: 'updated-desc' });
    expect(result.status).toBe('online');
    expect(result.description).toBe('updated-desc');
    expect(updated).toHaveBeenCalledTimes(1);
    expect(mgr.getAllNodes()).toHaveLength(8); // 更新分支不扩容
  });

  it('updateNodeStatus 触发状态事件与统计更新', () => {
    const onlineSpy = vi.fn();
    const reconnectSpy = vi.fn();
    mgr.on('node:status:online', onlineSpy);
    mgr.on('node:reconnected', reconnectSpy);

    mgr.updateNodeStatus('yyc3-77', 'online');
    expect(mgr.getNode('yyc3-77')!.status).toBe('online');
    expect(onlineSpy).toHaveBeenCalledTimes(1);
    expect(reconnectSpy).toHaveBeenCalledTimes(1); // offline -> online
    expect(mgr.getClusterStatistics().onlineNodes).toBe(1);

    onlineSpy.mockClear();
    mgr.updateNodeStatus('yyc3-77', 'online');
    expect(onlineSpy).not.toHaveBeenCalled(); // 同状态不重发

    expect(() => mgr.updateNodeStatus('yyc3-404', 'online')).not.toThrow();
  });

  it('createSSHSession：节点不存在抛错', async () => {
    await expect(mgr.createSSHSession('yyc3-404', 'yyc3-77')).rejects.toThrow(/not found/);
  });

  it('createSSHSession：目标 SSH 未启用抛错', async () => {
    const node = mgr.registerNode({ deviceId: generateYYC3NodeId('99') });
    node.ssh.enabled = false;
    await expect(mgr.createSSHSession('yyc3-77', 'yyc3-99')).rejects.toThrow(/SSH not enabled/);
  });

  it('createSSHSession 成功后 session active、目标连接计数 +1，关闭后移除', async () => {
    const target = mgr.getNode('yyc3-33')!;
    const connected = vi.fn();
    mgr.on('session:connected', connected);

    const p = mgr.createSSHSession('yyc3-77', 'yyc3-33');
    await vi.advanceTimersByTimeAsync(CONNECTION_TIMEOUT_MS / 10 + 1);
    const session = await p;

    expect(session.status).toBe('active');
    expect(session.sourceNodeId).toBe('yyc3-77');
    expect(session.targetNodeId).toBe('yyc3-33');
    expect(connected).toHaveBeenCalledTimes(1);
    expect(target.ssh.connectionCount).toBe(1);
    expect(mgr.getActiveSessions()).toHaveLength(1);

    mgr.closeSSHSession(session.sessionId);
    expect(mgr.getActiveSessions()).toHaveLength(0);
    expect(() => mgr.closeSSHSession('ssh-nope')).not.toThrow();
  });

  it('executeCommand：无效会话抛错；有效会话成功执行并累计指标', async () => {
    const p = mgr.createSSHSession('yyc3-77', 'yyc3-33');
    await vi.advanceTimersByTimeAsync(CONNECTION_TIMEOUT_MS / 10 + 1);
    const session = await p;

    await expect(mgr.executeCommand('ssh-invalid', 'ls')).rejects.toThrow(/Invalid or inactive/);

    const executed = vi.fn();
    mgr.on('command:executed', executed);
    const execP = mgr.executeCommand(session.sessionId, 'echo hi');
    await vi.advanceTimersByTimeAsync(60);
    const exec = await execP;

    expect(exec.success).toBe(true);
    expect(exec.exitCode).toBe(0);
    expect(exec.stdout).toContain('echo hi');
    expect(executed).toHaveBeenCalledTimes(1);

    const s2 = mgr.getActiveSessions()[0]!;
    expect(s2.metrics.commandsExecuted).toBe(1);
    expect(s2.metrics.bytesReceived).toBeGreaterThan(0);
    expect(s2.commandHistory).toHaveLength(1);
  });

  it('transferFile 完成传输并按方向累计 bytes', async () => {
    const p = mgr.createSSHSession('yyc3-77', 'yyc3-33');
    await vi.advanceTimersByTimeAsync(CONNECTION_TIMEOUT_MS / 10 + 1);
    const session = await p;

    const progress = vi.fn();
    mgr.on('file-transfer:progress', progress);

    const tP = mgr.transferFile(session.sessionId, '/a/src', '/b/dst', 'upload');
    // 文件大小随机上限 100MB，chunk 1MB → 最多 100 个 10ms tick
    await vi.advanceTimersByTimeAsync(1200);
    const record = await tP;

    expect(record.status).toBe('completed');
    expect(record.transferredBytes).toBe(record.fileSizeBytes);
    expect(record.type).toBe('upload');
    expect(progress).toHaveBeenCalled();

    const s2 = mgr.getActiveSessions()[0]!;
    expect(s2.metrics.filesTransferred).toBe(1);
    expect(s2.metrics.bytesSent).toBe(record.fileSizeBytes);
    expect(s2.metrics.bytesReceived).toBe(0);

    await expect(mgr.transferFile('ssh-x', 'a', 'b')).rejects.toThrow(/Invalid or inactive/);
  });

  it('心跳：到期触发 heartbeat:check；在线节点超时后转 offline', async () => {
    const heartbeat = vi.fn();
    const disconnected = vi.fn();
    mgr.on('heartbeat:check', heartbeat);
    mgr.on('node:disconnected', disconnected);

    mgr.updateNodeStatus('yyc3-77', 'online');

    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
    expect(heartbeat).toHaveBeenCalledTimes(1);
    expect(mgr.getNode('yyc3-77')!.status).toBe('online'); // 30s < 90s timeout

    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 3);
    expect(mgr.getNode('yyc3-77')!.status).toBe('offline');
    expect(disconnected).toHaveBeenCalledTimes(1);
  });

  it('stopHeartbeatMonitor 后不再触发心跳', async () => {
    const heartbeat = vi.fn();
    mgr.on('heartbeat:check', heartbeat);
    mgr.stopHeartbeatMonitor();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 2);
    expect(heartbeat).not.toHaveBeenCalled();
  });

  it('任务调度：全部节点离线时任务 failed 且 0 进度', async () => {
    const task = mgr.createTask(mkTask({ assignedNodes: ['yyc3-77'] }));
    expect(task.status).toBe('pending');
    expect(mgr.getTask(task.taskId)).toBeDefined();

    await mgr.executeTask(task.taskId);
    expect(task.status).toBe('failed');
    expect(task.progress).toBe(0);
    expect(task.results.get('yyc3-77')!.success).toBe(false);

    await expect(mgr.executeTask('task-404')).rejects.toThrow(/Task not found/);
    expect(mgr.getTaskQueue()).toHaveLength(1);
  });

  it('任务调度：在线节点 shell-command 成功后任务 completed', async () => {
    const node = mgr.registerNode({ deviceId: generateYYC3NodeId('99') }); // online
    // registerNode 默认 SSH 配置 enabled=false，任务执行经 createSSHSession 需要显式开启
    node.ssh.enabled = true;
    const task = mgr.createTask(mkTask({ assignedNodes: ['yyc3-99'], priority: 'high' }));

    const p = mgr.executeTask(task.taskId);
    // 逐节点：建连 1000ms + 命令 50ms
    await vi.advanceTimersByTimeAsync(1200);
    await p;

    expect(task.status).toBe('completed');
    expect(task.progress).toBe(100);
    expect(task.results.get('yyc3-99')!.success).toBe(true);
  });

  it('executeTaskOnAllNodes 只分配在线节点', async () => {
    const task = await mgr.executeTaskOnAllNodes(
      mkTask({ taskType: 'health-check', payload: null, priority: 'low' }) as Parameters<YYC3ClusterManager['executeTaskOnAllNodes']>[0],
    );
    expect(task.assignedNodes).toHaveLength(0);
    // TODO(defect): executeTask 对 assignedNodes=[] 的空任务按 0/0 判定走 "completed"
    //   分支（successCount === assignedNodes.length 即 0===0），且 progress = 0/0*100 = NaN。
    //   无人在线却报告任务完成。按真实行为断言，修复后应为 failed + progress 0。
    expect(task.status).toBe('completed');
    expect(task.progress).toBeNaN();
  });

  it('performHealthCheck：未知节点抛错；已知节点返回检查结构', async () => {
    await expect(mgr.performHealthCheck('yyc3-404')).rejects.toThrow(/Node not found/);

    const health = await mgr.performHealthCheck('yyc3-77');
    expect(health.nodeId).toBe('yyc3-77');
    expect(['healthy', 'degraded', 'unhealthy']).toContain(health.status);
    expect(health.checks.ssh).toBe(false); // 节点 offline
  });

  it('performClusterHealthCheck 返回全部节点结果', async () => {
    const results = await mgr.performClusterHealthCheck();
    expect(results.size).toBe(8);
  });

  it('getNASConfiguration 返回 NAS 配置', () => {
    const nas = mgr.getNASConfiguration();
    expect(nas).not.toBeNull();
    expect(nas!.nodeId).toBe('yyc3-45');
    expect(nas!.storagePools).toHaveLength(2);
    expect(nas!.memoryArchiveConfig.perMemberQuotaTB).toBe(8);
  });

  it('事件系统：退订生效；监听器抛错不影响其它监听器且被捕获', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cb1 = vi.fn(() => {
      throw new Error('boom');
    });
    const cb2 = vi.fn();
    const unsub = mgr.on('node:status:online', cb1);
    mgr.on('node:status:online', cb2);

    mgr.updateNodeStatus('yyc3-77', 'online');
    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalled(); // emit 内部捕获监听器异常

    unsub();
    cb1.mockClear();
    mgr.updateNodeStatus('yyc3-66', 'online');
    expect(cb1).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('destroy：停止心跳、清空队列、emit destroyed', () => {
    const destroyed = vi.fn();
    mgr.on('destroyed', destroyed);
    mgr.createTask(mkTask({ taskType: 'health-check', payload: null }));
    mgr.destroy();
    expect(destroyed).toHaveBeenCalledTimes(1);
    expect(mgr.getTaskQueue()).toHaveLength(0);
  });

  it('单例：getYYC3ClusterInstance 复用同一实例，destroy 后重建', () => {
    destroyYYC3ClusterInstance();
    const a = getYYC3ClusterInstance();
    const b = getYYC3ClusterInstance({});
    expect(a).toBe(b);
    destroyYYC3ClusterInstance();
    const c = getYYC3ClusterInstance();
    expect(c).not.toBe(a);
    c.destroy();
    destroyYYC3ClusterInstance();
  });
});
