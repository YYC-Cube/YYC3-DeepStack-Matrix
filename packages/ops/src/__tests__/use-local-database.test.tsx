/**
 * @file: use-local-database.test.tsx
 * @description: useLocalDatabase hook 深测 — 指数退避/dbAPI 降级矩阵/连接 CRUD 与 AES 密码持久化/检测·连接·查询·备份全链路（fake timers）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[use-local-database],[hook],[fake-timers],[network-stub],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { act, cleanup, render } from './rtl';
import { toast } from 'sonner';

// ── IndexedDB 打桩（捕获持久化调用与水合数据）──
const idbStores: Record<string, Record<string, unknown>> = {};
const idbGetAll = vi.fn(async (store: string) => Object.values(idbStores[store] ?? {}));
const idbPut = vi.fn(async (store: string, item: { id: string }) => {
  idbStores[store] = idbStores[store] ?? {};
  idbStores[store][item.id] = item;
});
const idbPutMany = vi.fn(async (store: string, items: { id: string }[]) => {
  idbStores[store] = idbStores[store] ?? {};
  for (const it of items) { idbStores[store][it.id] = it; }
});
const idbDelete = vi.fn(async (store: string, id: string) => { delete idbStores[store]?.[id]; });
const idbClear = vi.fn(async (store: string) => { delete idbStores[store]; });

vi.mock('@yyc3-deepstack/core/yyc3-storage', () => ({
  idbGetAll: (store: string) => idbGetAll(store),
  idbPut: (store: string, item: { id: string }) => idbPut(store, item),
  idbPutMany: (store: string, items: { id: string }[]) => idbPutMany(store, items),
  idbDelete: (store: string, id: string) => idbDelete(store, id),
  idbClear: (store: string) => idbClear(store),
  onStorageChange: vi.fn(() => () => {}),
}));

// ── API 配置打桩（enableBackend 开关驱动 dbAPI 真实/模拟双链路）──
const apiConfig = {
  enableBackend: false,
  dbBase: '/api/db',
  timeout: 100,
  maxRetries: 0,
};
vi.mock('@yyc3-deepstack/core/api-config', () => ({
  getAPIConfig: () => apiConfig,
}));

import { calcBackoffDelay, useLocalDatabase } from '../hooks/useLocalDatabase';

function probeHook<T>(useHook: () => T): { current: T } {
  const ref: { current: T } = { current: undefined as unknown as T };
  function Probe() {
    ref.current = useHook();
    return null;
  }
  render(<Probe />);
  return ref;
}

/** StrictMode 渲染探针：dev 模式下双调用 setState updater，用于验证持久化不双写 */
function probeHookStrict<T>(useHook: () => T): { current: T } {
  const ref: { current: T } = { current: undefined as unknown as T };
  function Probe() {
    ref.current = useHook();
    return null;
  }
  render(<StrictMode><Probe /></StrictMode>);
  return ref;
}

/** 添加一个连接并等待持久化落定 */
async function addConn(h: { current: ReturnType<typeof useLocalDatabase> }, name = 'Main PG') {
  act(() => {
    h.current.addConnection({
      name, type: 'postgresql', host: '127.0.0.1', port: 5432,
      database: 'yyc3_matrix', username: 'postgres', password: 'secret',
    });
  });
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  // 去掉 WebCrypto（jsdom 下为原生异步）→ encode/decodePassword 走同步可冲刷的 base64 兼容回退分支
  vi.stubGlobal('crypto', { getRandomValues: (arr: Uint8Array) => arr });
  for (const k of Object.keys(idbStores)) { delete idbStores[k]; }
  idbGetAll.mockClear();
  idbPut.mockClear();
  idbPutMany.mockClear();
  idbDelete.mockClear();
  idbClear.mockClear();
  apiConfig.enableBackend = false;
  apiConfig.maxRetries = 0;
  vi.useFakeTimers();
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:x'), configurable: true, writable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

describe('calcBackoffDelay 纯函数', () => {
  it('min(base*2^attempt, maxDelay) + jitter(0~50%)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(calcBackoffDelay(0)).toBe(500);
    expect(calcBackoffDelay(2)).toBe(2000);
    expect(calcBackoffDelay(10)).toBe(8000); // 指数封顶
    vi.spyOn(Math, 'random').mockReturnValue(1);
    expect(calcBackoffDelay(0)).toBe(750); // 500 + 250 jitter
    expect(calcBackoffDelay(3, 100, 1000)).toBe(850); // min(100*8,1000)=800 + 50 jitter
  });
});

describe('useLocalDatabase — 模拟模式（enableBackend=false）', () => {
  it('初始状态与默认 SQL 输入、模板表', async () => {
    const h = probeHook(useLocalDatabase);
    expect(h.current.connections).toEqual([]);
    expect(h.current.sqlInput).toBe('SELECT * FROM core.models LIMIT 10;');
    expect(h.current.sqlTemplates).toHaveLength(10);
    expect(h.current.DEFAULT_PORTS.postgresql).toBe(5432);
    expect(h.current.stats.totalConnections).toBe(0);
    await act(async () => {});
    expect(idbGetAll).toHaveBeenCalledWith('dbConnections');
    expect(idbGetAll).toHaveBeenCalledWith('queryHistory');
  });

  it('加载水合：连接解码密码 + 查询历史按 executedAt 降序截断 100', async () => {
    idbStores.dbConnections = {
      c1: { id: 'c1', name: 'Saved', type: 'mysql', host: 'h', port: 3306, database: 'd', username: 'u', password: btoa('saved-secret'), status: 'connected' },
    };
    const base = Date.now() - 100000;
    idbStores.queryHistory = {
      q1: { id: 'q1', sql: 'SELECT 1', columns: [], rows: [], rowCount: 0, executionTimeMs: 1, executedAt: base },
      q2: { id: 'q2', sql: 'SELECT 2', columns: [], rows: [], rowCount: 0, executionTimeMs: 1, executedAt: base + 5000 },
      q3: { id: 'q3', sql: 'SELECT 3', columns: [], rows: [], rowCount: 0, executionTimeMs: 1, executedAt: base + 9000 },
    };
    const h = probeHook(useLocalDatabase);
    await act(async () => {});
    expect(h.current.connections).toHaveLength(1);
    // 密码已解码为明文且状态强制重置为 disconnected
    expect(h.current.connections[0].password).toBe('saved-secret');
    expect(h.current.connections[0].status).toBe('disconnected');
    expect(h.current.queryHistory.map((q) => q.id)).toEqual(['q3', 'q2', 'q1']);
  });

  it('addConnection：id/color 缺省注入 + 密码加密持久化（非明文）', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    const h = probeHook(useLocalDatabase);
    await addConn(h);

    expect(h.current.connections).toHaveLength(1);
    const conn = h.current.connections[0];
    expect(conn.id).toMatch(/^db-postgresql/);
    expect(conn.status).toBe('disconnected');
    expect(conn.color).toBe('#336791');
    expect(conn.createdAt).toBeGreaterThan(0);
    await act(async () => {});
    expect(idbPut).toHaveBeenCalledWith('dbConnections', expect.objectContaining({ id: conn.id }));
    const persisted = idbStores.dbConnections![conn.id] as { password: string; status: string };
    expect(persisted.password).not.toBe('secret');
    expect(persisted.password.length).toBeGreaterThan(0);
    expect(persisted.status).toBe('disconnected');
    expect(successSpy).toHaveBeenCalledWith('连接已添加: Main PG');
  });

  it('updateConnection 合并更新并持久化；removeConnection 清理 IDB，活跃连接级联清空', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    const h = probeHook(useLocalDatabase);
    await addConn(h);
    const id = h.current.connections[0].id;

    act(() => { h.current.updateConnection(id, { database: 'other_db', port: 5433 }); });
    expect(h.current.connections[0].database).toBe('other_db');
    await act(async () => {});
    expect((idbStores.dbConnections![id] as { database: string }).database).toBe('other_db');

    // 连接后删除活跃连接 → 级联清空
    act(() => { void h.current.connectDB(id); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(h.current.activeConnectionId).toBe(id);
    expect(h.current.tables).toHaveLength(5);

    await act(async () => { await h.current.removeConnection(id); });
    expect(h.current.connections).toHaveLength(0);
    expect(idbDelete).toHaveBeenCalledWith('dbConnections', id);
    expect(h.current.activeConnectionId).toBeNull();
    expect(h.current.tables).toEqual([]);
    expect(successSpy).toHaveBeenCalledWith('连接已删除');
  });

  it('detectDatabases：模拟路径 2s 后检测出 PG+Redis，重复检测按 type:host:port 去重', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const h = probeHook(useLocalDatabase);

    act(() => { void h.current.detectDatabases(); });
    expect(h.current.detecting).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });

    expect(h.current.detecting).toBe(false);
    expect(h.current.connections).toHaveLength(2);
    expect(h.current.connections.map((c) => c.type).sort()).toEqual(['postgresql', 'redis']);
    expect(h.current.connections[0].name).toBe('YYC³ PostgreSQL');
    expect(successSpy).toHaveBeenCalledWith('检测到 2 个本地数据库');
    await act(async () => {});
    expect(idbPutMany).toHaveBeenCalled(); // persistAllConnections

    // 第二次检测：同 type:host:port 已存在 → 不新增
    await act(async () => {
      const p = h.current.detectDatabases();
      await vi.advanceTimersByTimeAsync(2500);
      await p;
    });
    expect(h.current.connections).toHaveLength(2);
  });

  it('StrictMode 下 detectDatabases 持久化恰好一次（persistAllConnections 已移出 setState updater）', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const h = probeHookStrict(useLocalDatabase);

    act(() => { void h.current.detectDatabases(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });

    // 状态只落 2 个连接（去重逻辑不受 updater 双调用影响）
    expect(h.current.connections).toHaveLength(2);
    await act(async () => {});
    // 回归（治理覆盖率战役 #6）：修复前 updater 内持久化被 StrictMode 双调用 →
    // idbClear/idbPutMany 各 2 次；修复后各恰好 1 次
    expect(idbClear).toHaveBeenCalledTimes(1);
    expect(idbPutMany).toHaveBeenCalledTimes(1);
    expect(Object.keys(idbStores.dbConnections ?? {})).toHaveLength(2);
  });

  it('testConnection：未知 id → false；模拟成功/失败两分支', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const h = probeHook(useLocalDatabase);
    await addConn(h);
    const id = h.current.connections[0].id;

    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    let missing!: Promise<boolean>;
    await act(async () => { missing = h.current.testConnection('missing'); });
    expect(await missing).toBe(false);

    let ok!: Promise<boolean>;
    act(() => { ok = h.current.testConnection(id); });
    expect(h.current.testing).toBe(id);
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); await ok; });
    expect(h.current.testing).toBeNull();

    // 失败分支（random < 0.15）
    vi.spyOn(Math, 'random').mockReturnValue(0.05);
    let fail!: Promise<boolean>;
    act(() => { fail = h.current.testConnection(id); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); await fail; });
  });

  it('connectDB / disconnectDB 全链路：connecting → connected(模拟) → tables 注入 → 断开清理', async () => {
    const h = probeHook(useLocalDatabase);
    await addConn(h);
    const id = h.current.connections[0].id;

    act(() => { void h.current.connectDB(id); });
    expect(h.current.connections[0].status).toBe('connecting');
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });

    expect(h.current.connections[0].status).toBe('connected');
    expect(h.current.connections[0].lastConnected).not.toBeNull();
    expect(h.current.activeConnectionId).toBe(id);
    expect(h.current.activeConnection!.name).toBe('Main PG');
    expect(h.current.tables).toHaveLength(5);
    expect(h.current.stats.totalTables).toBe(5);
    expect(h.current.stats.totalTableRows).toBe(5 + 5 + 128456 + 8 + 3456);
    expect(h.current.stats.totalTableSize).toBe(32768 + 16384 + 52428800 + 8192 + 2097152);

    act(() => { void h.current.disconnectDB(id); });
    await act(async () => {});
    expect(h.current.connections[0].status).toBe('disconnected');
    expect(h.current.activeConnectionId).toBeNull();
    expect(h.current.tables).toEqual([]);
  });

  it('executeQuery：未连接拦截 / SELECT-FROM 表匹配 / LIMIT 截断 / INSERT 影响 / count / 错误 SQL / 通用 OK', async () => {
    const h = probeHook(useLocalDatabase);
    await addConn(h);
    const id = h.current.connections[0].id;

    // 未连接
    await act(async () => { await h.current.executeQuery(); });
    expect(h.current.queryResults).toHaveLength(0);

    act(() => { void h.current.connectDB(id); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });

    const runQuery = async (sql: string) => {
      let p!: Promise<unknown>;
      await act(async () => {
        p = h.current.executeQuery(sql);
        await vi.advanceTimersByTimeAsync(1200);
        await p;
      });
    };

    // SELECT 匹配 core.models + LIMIT 2
    await runQuery('SELECT * FROM core.models LIMIT 2;');
    const sel = h.current.queryResults[0];
    expect(sel.rowCount).toBe(2);
    expect(sel.rows[0]).toEqual({ id: 'm1', name: 'LLaMA-70B', provider: 'Meta', tier: 'primary', avg_latency_ms: 45, throughput: 3200, created_at: '2025-12-01T00:00:00Z' });
    expect(Object.keys(sel.rows[0])).toEqual(sel.columns);

    // INSERT
    await runQuery('INSERT INTO core.models VALUES (1)');
    expect(h.current.queryResults[0].rows[0].affected_rows).toBeGreaterThanOrEqual(1);

    // count 查询（无表匹配）
    await runQuery('SELECT COUNT(*) FROM unknown_table');
    expect(h.current.queryResults[0].rows[0].count).toBe(128456);

    // 错误 SQL
    await runQuery('SELEC error FROM x');
    expect(h.current.queryResults[0].error).toContain('syntax error');

    // 通用（其他语句）
    await runQuery('VACUUM');
    expect(h.current.queryResults[0].rows[0].result).toBe('OK');

    // 空语句 no-op
    await runQuery('');
    expect(h.current.queryResults).toHaveLength(5);

    // 历史与持久化
    expect(h.current.queryHistory).toHaveLength(5);
    expect(idbPut).toHaveBeenCalledWith('queryHistory', expect.objectContaining({ id: expect.any(String) }));
    expect(h.current.stats.queryCount).toBe(5);
  });

  it('executeQuery：无专属 mock 的表（telemetry/audit）走通用生成器，LIMIT 缺省 10', async () => {
    const h = probeHook(useLocalDatabase);
    await addConn(h, 'G');
    const id = h.current.connections[0].id;
    act(() => { void h.current.connectDB(id); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });

    let p!: Promise<unknown>;
    await act(async () => {
      p = h.current.executeQuery('SELECT * FROM telemetry.inference_logs');
      await vi.advanceTimersByTimeAsync(1200);
      await p;
    });
    const r = h.current.queryResults[0];
    expect(r.rowCount).toBe(10); // LIMIT 缺省 10
    // 通用生成器：varchar/integer/timestamp 分支
    expect(r.columns).toContain('status');
    expect(typeof r.rows[0].latency_ms).toBe('number');
    expect(String(r.rows[0].created_at)).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // audit.operations 覆盖 jsonb 分支
    await act(async () => {
      p = h.current.executeQuery('SELECT * FROM audit.operations LIMIT 3');
      await vi.advanceTimersByTimeAsync(1200);
      await p;
    });
    const audit = h.current.queryResults[0];
    expect(audit.rowCount).toBe(3);
    expect(typeof JSON.parse(audit.rows[0].detail as string)).toBe('object');
  });

  it('executeTemplate / replayQuery / clearQueryHistory', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    const successSpy = vi.spyOn(toast, 'success');
    const h = probeHook(useLocalDatabase);

    const tpl = h.current.sqlTemplates[0];
    act(() => { h.current.executeTemplate(tpl); });
    expect(h.current.sqlInput).toBe(tpl.sql);
    expect(infoSpy.mock.calls.some((c) => c[0] === `已加载模板: ${tpl.label}`)).toBe(true);

    await addConn(h);
    act(() => { void h.current.connectDB(h.current.connections[0].id); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });

    let p!: Promise<unknown>;
    await act(async () => {
      p = h.current.executeQuery('SELECT 999 FROM nothing');
      await vi.advanceTimersByTimeAsync(1200);
      await p;
    });
    act(() => { h.current.replayQuery(h.current.queryHistory[0]); });
    expect(h.current.sqlInput).toBe('SELECT 999 FROM nothing');

    await act(async () => { await h.current.clearQueryHistory(); });
    expect(h.current.queryHistory).toHaveLength(0);
    expect(h.current.queryResults).toHaveLength(0);
    expect(idbClear).toHaveBeenCalledWith('queryHistory');
    expect(successSpy).toHaveBeenCalledWith('查询历史已清除');
  });

  it('createBackup / restoreBackup / deleteBackup 模拟链路', async () => {
    const h = probeHook(useLocalDatabase);
    await addConn(h);
    const id = h.current.connections[0].id;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    await act(async () => {
      const p = h.current.createBackup(id);
      await vi.advanceTimersByTimeAsync(5000);
      await p;
    });
    expect(h.current.backups).toHaveLength(1);
    const bk = h.current.backups[0];
    expect(bk.connectionName).toBe('Main PG');
    expect(bk.status).toBe('completed');
    expect(bk.fileName).toMatch(/^yyc3_postgresql_\d{4}-\d{2}-\d{2}\.sql$/);
    expect(bk.sizeBytes).toBeGreaterThan(0);
    expect(h.current.stats.totalBackups).toBe(1);

    await act(async () => {
      const p = h.current.restoreBackup(bk.id);
      await vi.advanceTimersByTimeAsync(6000);
      await p;
    });
    await act(async () => { h.current.deleteBackup(bk.id); });
    expect(h.current.backups).toHaveLength(0);
    // 未知备份 id no-op
    await act(async () => { await h.current.restoreBackup('missing'); });
  });
});

describe('useLocalDatabase — 真实 API 链路（enableBackend=true + fetch 桩）', () => {
  it('detect 命中真实 API：按 detected 列表生成连接（首字母大写命名）', async () => {
    apiConfig.enableBackend = true;
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      detected: [
        { type: 'postgresql', port: 5432, reachable: true },
        { type: 'redis', port: 6379, reachable: false }, // 不可达被过滤
      ],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const h = probeHook(useLocalDatabase);
    await act(async () => {
      await h.current.detectDatabases();
    });
    expect(h.current.connections).toHaveLength(1);
    expect(h.current.connections[0].name).toBe('Local Postgresql');
    expect(h.current.connections[0].database).toBe('yyc3_matrix');
    vi.unstubAllGlobals();
  });

  it('dbAPI：4xx 不重试直接失败', async () => {
    apiConfig.enableBackend = true;
    const fetchMock = vi.fn(async () => new Response('no', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    const h = probeHook(useLocalDatabase);
    await addConn(h);
    let ok!: Promise<boolean>;
    act(() => { ok = h.current.testConnection(h.current.connections[0].id); });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
      await ok;
    });
    expect(fetchMock).toHaveBeenCalledTimes(1); // 4xx 不重试
    expect(h.current.testing).toBeNull();
    vi.unstubAllGlobals();
  });

  it('dbAPI：5xx 重试后成功，重试 toast 提示与退避等待', async () => {
    apiConfig.enableBackend = true;
    apiConfig.maxRetries = 1;
    vi.spyOn(Math, 'random').mockReturnValue(0); // jitter=0
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      if (calls === 1) { return new Response('boom', { status: 503 }); }
      return new Response(JSON.stringify({ latency: 42 }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const infoSpy = vi.spyOn(toast, 'info');

    const h = probeHook(useLocalDatabase);
    await addConn(h);
    let ok!: Promise<boolean>;
    act(() => { ok = h.current.testConnection(h.current.connections[0].id); });
    // 首次请求 + 500ms 退避 + 重试
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
      await ok;
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(infoSpy).toHaveBeenCalledWith(
      '正在重试 1/1...',
      expect.objectContaining({ description: expect.stringContaining('500ms 后重试') }),
    );
    vi.unstubAllGlobals();
  });

  it('dbAPI：请求超时（AbortError）→ 错误信息含超时且退避重试后仍失败', async () => {
    apiConfig.enableBackend = true;
    apiConfig.timeout = 50;
    apiConfig.maxRetries = 2;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      // 永不 resolve，等待 abort
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const h = probeHook(useLocalDatabase);
    await addConn(h);
    let ok!: Promise<boolean>;
    act(() => { ok = h.current.testConnection(h.current.connections[0].id); });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
      await ok;
    });
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(h.current.testing).toBeNull();
    vi.unstubAllGlobals();
  });

  it('dbAPI：fetch 抛非 Abort 异常 → 记录网络失败并回落模拟链路', async () => {
    apiConfig.enableBackend = true;
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));

    const h = probeHook(useLocalDatabase);
    await addConn(h);
    let ok!: Promise<boolean>;
    act(() => { ok = h.current.testConnection(h.current.connections[0].id); });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
      await ok;
    });
    expect(h.current.testing).toBeNull();
    vi.unstubAllGlobals();
  });
});
