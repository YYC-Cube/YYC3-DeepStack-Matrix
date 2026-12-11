/**
 * @file: full-backup.test.ts
 * @description: full-backup 纯逻辑深测 — localStorage 前缀筛选/IndexedDB 降级/GlobalStore 导入导出/全量恢复广播/下载链路
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[full-backup],[backup],[logic],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── 依赖打桩：global-store / yyc3-storage / broadcast-channel（模块级 mock，动态 import 也会命中）──
const exportAllData = vi.fn(async () => ({ store_a: [{ id: '1' }], store_b: [] }));
const importAllData = vi.fn(async (_data?: Record<string, unknown[]>) => undefined);
const exportStoreData = vi.fn(() => '{"globalStore":true}');
const importStoreData = vi.fn((_json?: string) => true);
const broadcastSyncMessage = vi.fn();

vi.mock('@yyc3-deepstack/store/global-store', () => ({
  exportStoreData: () => exportStoreData(),
  importStoreData: (json: string) => importStoreData(json),
}));
vi.mock('@yyc3-deepstack/core/yyc3-storage', () => ({
  exportAllData: () => exportAllData(),
  importAllData: (data: Record<string, unknown[]>) => importAllData(data),
}));
vi.mock('@yyc3-deepstack/core/broadcast-channel', () => ({
  broadcastSyncMessage: (msg: unknown) => broadcastSyncMessage(msg),
}));

import { downloadFullBackup, exportFullBackup, importFullBackup } from '../full-backup';

beforeEach(() => {
  localStorage.clear();
  exportAllData.mockClear();
  importAllData.mockClear();
  exportStoreData.mockClear();
  importStoreData.mockClear();
  broadcastSyncMessage.mockClear();
  exportAllData.mockImplementation(async () => ({ store_a: [{ id: '1' }], store_b: [] }));
  importAllData.mockImplementation(async () => undefined);
  importStoreData.mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('exportFullBackup', () => {
  it('收集 yyc3/network_config/offline_snapshot 前缀键，跳过无关键与空值', async () => {
    localStorage.setItem('yyc3-theme', 'dark');
    localStorage.setItem('yyc3', 'bare');
    localStorage.setItem('network_config', '{"a":1}');
    localStorage.setItem('offline_snapshot:v1', 'snap');
    localStorage.setItem('unrelated', 'no');
    localStorage.setItem('yyc3-empty', ''); // 空值跳过

    const json = await exportFullBackup();
    const data = JSON.parse(json);

    expect(data._version).toBe(1);
    expect(data._tool).toBe('yyc3-full-backup');
    expect(typeof data._exportedAt).toBe('string');
    // TODO(defect): full-backup.ts:82 注释承诺「脱敏: 跳过包含 password/apiKey 的值」，
    //   但实现直接原样导出 lsData[key] = value，敏感值明文入库备份文件。按真实行为断言；
    //   建议对键名含 password/token/secret/apiKey 的键做值脱敏或排除。
    expect(data.localStorage).toEqual({
      'yyc3-theme': 'dark',
      yyc3: 'bare',
      network_config: '{"a":1}',
      'offline_snapshot:v1': 'snap',
    });
    expect(data.indexedDB).toEqual({ store_a: [{ id: '1' }], store_b: [] });
    expect(data.globalStore).toBe('{"globalStore":true}');
    // 双空格 pretty JSON
    expect(json).toContain('{\n  "_version": 1');
  });

  it('IndexedDB 读取失败时降级为空对象，不阻断导出', async () => {
    exportAllData.mockRejectedValueOnce(new Error('idb boom'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const data = JSON.parse(await exportFullBackup());
    expect(data.indexedDB).toEqual({});
    expect(warnSpy).toHaveBeenCalledWith('[FullBackup] IndexedDB read failed:', expect.any(Error));
  });
});

describe('importFullBackup', () => {
  it('非法 JSON → Parse error', async () => {
    const res = await importFullBackup('{not-json');
    expect(res.success).toBe(false);
    expect(res.errors[0]).toContain('Parse error');
  });

  it('缺少 _tool 标记 → 拒绝恢复', async () => {
    const res = await importFullBackup(JSON.stringify({ _version: 1, localStorage: {} }));
    expect(res.success).toBe(false);
    expect(res.errors).toEqual(['Invalid backup file: missing _tool marker']);
    expect(importStoreData).not.toHaveBeenCalled();
  });

  it('完整恢复链路：localStorage → IndexedDB → GlobalStore → 广播 reset', async () => {
    const backup = {
      _version: 1,
      _tool: 'yyc3-full-backup',
      _exportedAt: new Date().toISOString(),
      localStorage: { 'yyc3-restored': 'ok' },
      indexedDB: { store_a: [{ id: 'x' }] },
      globalStore: '{"restored":1}',
    };
    const res = await importFullBackup(JSON.stringify(backup));

    expect(res.success).toBe(true);
    expect(res.errors).toEqual([]);
    expect(localStorage.getItem('yyc3-restored')).toBe('ok');
    expect(importAllData).toHaveBeenCalledWith({ store_a: [{ id: 'x' }] });
    expect(importStoreData).toHaveBeenCalledWith('{"restored":1}');
    expect(broadcastSyncMessage).toHaveBeenCalledWith({ domain: 'global-store', action: 'reset' });
  });

  it('indexedDB 为空对象时跳过 IDB 恢复', async () => {
    const backup = {
      _version: 1,
      _tool: 'yyc3-full-backup',
      _exportedAt: new Date().toISOString(),
      localStorage: {},
      indexedDB: {},
      globalStore: '{}',
    };
    const res = await importFullBackup(JSON.stringify(backup));
    expect(res.success).toBe(true);
    expect(importAllData).not.toHaveBeenCalled();
  });

  it('IndexedDB 恢复抛错 → errors 收集且 success=false', async () => {
    importAllData.mockRejectedValueOnce(new Error('restore failed'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const backup = {
      _version: 1,
      _tool: 'yyc3-full-backup',
      _exportedAt: new Date().toISOString(),
      localStorage: {},
      indexedDB: { store_a: [] },
      globalStore: '{}',
    };
    const res = await importFullBackup(JSON.stringify(backup));
    expect(res.success).toBe(false);
    expect(res.errors).toEqual(['IndexedDB: restore failed']);
  });

  it('localStorage 单键写入失败 → 记录错误继续恢复其余键', async () => {
    const backup = {
      _version: 1,
      _tool: 'yyc3-full-backup',
      _exportedAt: new Date().toISOString(),
      localStorage: { bad: 'x', good: 'y' },
      indexedDB: {},
    };
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key) => {
      if (key === 'bad') { throw new Error('quota exceeded'); }
    });
    const res = await importFullBackup(JSON.stringify(backup));
    setItem.mockRestore();
    expect(res.success).toBe(false);
    expect(res.errors).toEqual(['localStorage[bad]: quota exceeded']);
  });

  it('GlobalStore 导入失败 → errors 收集', async () => {
    importStoreData.mockReturnValueOnce(false);
    const backup = {
      _version: 1,
      _tool: 'yyc3-full-backup',
      _exportedAt: new Date().toISOString(),
      localStorage: {},
      indexedDB: {},
      globalStore: '{"bad":1}',
    };
    const res = await importFullBackup(JSON.stringify(backup));
    expect(res.success).toBe(false);
    expect(res.errors).toEqual(['GlobalStore import failed']);
  });
});

describe('downloadFullBackup', () => {
  it('生成 Blob URL 并触发 a[download=yyc3-full-backup-YYYY-MM-DD.json]', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock-full-backup');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const appendSpy = vi.spyOn(document.body, 'appendChild');

    localStorage.setItem('yyc3-dl', '1');
    await downloadFullBackup();

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const today = new Date().toISOString().split('T')[0];
    const anchor = appendSpy.mock.calls[0][0] as HTMLAnchorElement;
    expect(anchor.download).toBe(`yyc3-full-backup-${today}.json`);
    expect(anchor.href).toContain('blob:mock-full-backup');
    expect(clickSpy).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-full-backup');
    // 下载后锚点已移除
    expect(document.body.contains(anchor)).toBe(false);

    delete (URL as unknown as Record<string, unknown>).createObjectURL;
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
    clickSpy.mockRestore();
    appendSpy.mockRestore();
  });
});
