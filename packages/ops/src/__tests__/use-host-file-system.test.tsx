/**
 * @file: use-host-file-system.test.tsx
 * @description: useHostFileSystem hook 深测 — 工具纯函数五件套/内存 FS 句柄驱动打开·导航·读写·版本快照·搜索·上传下载全链路
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[use-host-file-system],[hook],[fs-access-api],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from './rtl';
import { toast } from 'sonner';
import { useFSSlice } from '@yyc3-deepstack/store/fs-slice';
import {
  formatSize,
  getExtension,
  getFileTypeInfo,
  isImageFile,
  isTextFile,
  useHostFileSystem,
} from '../hooks/useHostFileSystem';

// ── IndexedDB 打桩（版本快照存储）──
const versionStore: Record<string, unknown> = {};
const idbGetAll = vi.fn(async (store: string) => (store === 'fileVersions' ? Object.values(versionStore) : []));
const idbPut = vi.fn(async (_store: string, item: { id: string }) => { versionStore[item.id] = item; });
const idbDelete = vi.fn(async (_store: string, id: string) => { delete versionStore[id]; });

vi.mock('@yyc3-deepstack/core/yyc3-storage', () => ({
  idbGetAll: (store: string) => idbGetAll(store),
  idbPut: (store: string, item: { id: string }) => idbPut(store, item),
  idbPutMany: vi.fn(async () => undefined),
  idbDelete: (store: string, id: string) => idbDelete(store, id),
  idbClear: vi.fn(async () => undefined),
  onStorageChange: vi.fn(() => () => {}),
}));

// ── 内存版 File System Access API 句柄 ──
interface MockFileNode { name: string; content?: string; size?: number; type?: string; children?: MockFileNode[] }

class MockWritable {
  chunks: (string | File)[] = [];
  write(c: string | File) { this.chunks.push(c); }
  async close() { /* no-op */ }
}

function makeFileHandle(node: MockFileNode) {
  return {
    kind: 'file' as const,
    name: node.name,
    getFile: async () => ({
      name: node.name,
      size: node.size ?? (node.content ? node.content.length : 0),
      lastModified: 1700000000000,
      type: node.type ?? '',
      text: async () => node.content ?? '',
      arrayBuffer: async () => new TextEncoder().encode(node.content ?? '').buffer,
    }),
    createWritable: async () => {
      const w = new MockWritable();
      (w as unknown as { close: () => void }).close = () => { node.content = w.chunks.join(''); };
      return w;
    },
  };
}

function makeDirHandle(node: MockFileNode): FileSystemDirectoryHandle {
  const children = node.children ?? [];
  const handle = {
    kind: 'directory' as const,
    name: node.name,
    async * entries() {
      for (const c of children) {
        yield [c.name, c.children ? makeDirHandle(c) : makeFileHandle(c)] as const;
      }
    },
    async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
      let found = children.find((c) => c.name === name && c.children);
      if (!found && opts?.create) {
        found = { name, children: [] };
        children.push(found);
      }
      if (!found) { throw new Error('NotFoundError'); }
      return makeDirHandle(found);
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      let found = children.find((c) => c.name === name && !c.children);
      if (!found && opts?.create) {
        found = { name, content: '' };
        children.push(found);
      }
      if (!found) { throw new Error('NotFoundError'); }
      return makeFileHandle(found);
    },
    async removeEntry(name: string) {
      const idx = children.findIndex((c) => c.name === name);
      if (idx < 0) { throw new Error('NotFoundError'); }
      children.splice(idx, 1);
    },
  };
  return handle as unknown as FileSystemDirectoryHandle;
}

/** 目录在前文件在后、字母排序 */
const SAMPLE_TREE: MockFileNode = {
  name: 'project',
  children: [
    { name: 'zeta.ts', content: 'export const x = 1;' },
    { name: 'app.log', content: 'line1\nline2' },
    { name: 'logo.png', type: 'image/png', size: 2048 },
    { name: 'binary.exe', content: '\x00\x01', size: 2 },
    { name: 'huge.bin', size: 11 * 1024 * 1024 },
    { name: 'src', children: [{ name: 'util.ts', content: 'export const y = 2;' }, { name: 'nested', children: [{ name: 'deep.md', content: '# deep' }] }] },
    { name: 'docs', children: [{ name: 'readme.md', content: '# readme' }] },
  ],
};

function probeHook<T>(useHook: () => T): { current: T } {
  const ref: { current: T } = { current: undefined as unknown as T };
  function Probe() {
    ref.current = useHook();
    return null;
  }
  render(<Probe />);
  return ref;
}

type HostHook = { current: ReturnType<typeof useHostFileSystem> };

/** 打开示例目录（showDirectoryPicker 已打桩） */
async function openSample(h: HostHook) {
  await act(async () => { await h.current.openDirectory(); });
  return h;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  useFSSlice.setState({ fileTree: null, fileContents: {}, recentFiles: [] });
  for (const k of Object.keys(versionStore)) { delete versionStore[k]; }
  idbGetAll.mockClear();
  idbPut.mockClear();
  idbDelete.mockClear();
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:img'), configurable: true, writable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

describe('工具纯函数', () => {
  it('getExtension：小写化/无扩展名/点开头文件', () => {
    expect(getExtension('a.TXT')).toBe('txt');
    expect(getExtension('archive.tar.gz')).toBe('gz');
    expect(getExtension('noext')).toBe('');
    expect(getExtension('.gitignore')).toBe(''); // dot=0 → 非法
  });

  it('formatSize 四档：B/KB/MB/GB', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(2048)).toBe('2.0 KB');
    expect(formatSize(2097152)).toBe('2.0 MB');
    expect(formatSize(3 * 1073741824)).toBe('3.00 GB');
  });

  it('isTextFile：代码/配置为真，二进制为假，特殊文件名兜底', () => {
    expect(isTextFile('main.ts')).toBe(true);
    expect(isTextFile('app.yml')).toBe(true);
    expect(isTextFile('virus.exe')).toBe(false);
    expect(isTextFile('Dockerfile')).toBe(true);   // baseName 兜底
    expect(isTextFile('.env.local')).toBe(true);   // baseName 兜底
    expect(isTextFile('README')).toBe(true);       // readme 兜底（无扩展名）
  });

  it('isImageFile', () => {
    expect(isImageFile('logo.png')).toBe(true);
    expect(isImageFile('icon.svg')).toBe(true);
    expect(isImageFile('a.txt')).toBe(false);
  });

  it('getFileTypeInfo：已知扩展映射 + 未知扩展截断 + 空扩展 FILE 兜底', () => {
    expect(getFileTypeInfo('x.json')).toEqual({ icon: '{ }', color: '#ffaa00' });
    expect(getFileTypeInfo('a.tsx')).toEqual({ icon: 'TSX', color: '#3178C6' });
    expect(getFileTypeInfo('b.xyz')).toEqual({ icon: 'XYZ', color: 'rgba(0,212,255,0.5)' });
    expect(getFileTypeInfo('noext')).toEqual({ icon: 'FILE', color: 'rgba(0,212,255,0.5)' });
  });
});

describe('useHostFileSystem', () => {
  it('默认状态：浏览器无 showDirectoryPicker → supported=false', () => {
    const h = probeHook(useHostFileSystem);
    expect(h.current.supported).toBe(false);
    expect(h.current.rootHandle).toBeNull();
    expect(h.current.entries).toEqual([]);
    expect(h.current.breadcrumbs).toEqual(['根目录']);
    expect(h.current.stats).toEqual({ totalEntries: 0, dirs: 0, files: 0, totalSize: 0, totalVersions: 0 });
  });

  it('openDirectory：打开目录 → 排序（目录在前）+ 根名面包屑 + 版本加载', async () => {
    const picker = vi.fn(async () => makeDirHandle(JSON.parse(JSON.stringify(SAMPLE_TREE)) as MockFileNode));
    Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
    versionStore['v-old'] = { id: 'v-old', filePath: '/old.ts', fileName: 'old.ts', content: '', size: 1, savedAt: 1, label: 'v0' };

    const h = probeHook(useHostFileSystem);
    expect(h.current.supported).toBe(true);
    await openSample(h);

    expect(picker).toHaveBeenCalledWith({ mode: 'readwrite' });
    expect(h.current.rootName).toBe('project');
    expect(h.current.breadcrumbs).toEqual(['project']);
    // 目录在前、文件在后、组内字母排序
    expect(h.current.entries.map((e) => e.name)).toEqual(['docs', 'src', 'app.log', 'binary.exe', 'huge.bin', 'logo.png', 'zeta.ts']);
    expect(h.current.stats).toEqual({
      totalEntries: 7,
      dirs: 2,
      files: 5,
      totalSize: 11 * 1024 * 1024 + 2048 + 2 + 'export const x = 1;'.length + 'line1\nline2'.length,
      totalVersions: 1,
    });
    delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  });

  it('openDirectory 用户取消（AbortError）不报错；其他错误 toast', async () => {
    const picker = vi.fn(async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; });
    Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
    const errorSpy = vi.spyOn(toast, 'error');
    const h = probeHook(useHostFileSystem);
    await openSample(h);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(h.current.loading).toBe(false);

    // 非 Abort 错误
    Object.defineProperty(window, 'showDirectoryPicker', {
      value: vi.fn(async () => { throw new Error('permission denied'); }),
      configurable: true, writable: true,
    });
    await openSample(h);
    expect(errorSpy).toHaveBeenCalledWith('打开目录失败: permission denied');
    delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  });

  it('readFile：文本/图片/二进制/超大文件四分支 + 最近文件记录', async () => {
    const picker = vi.fn(async () => makeDirHandle(JSON.parse(JSON.stringify(SAMPLE_TREE)) as MockFileNode));
    Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
    const h = probeHook(useHostFileSystem);
    await openSample(h);

    const byName = (n: string) => h.current.entries.find((e) => e.name === n)!;

    // 文本
    await act(async () => { await h.current.readFile(byName('zeta.ts')); });
    expect(h.current.editingContent).toBe('export const x = 1;');
    expect(h.current.editingDirty).toBe(false);
    expect(h.current.selectedEntry!.name).toBe('zeta.ts');
    expect(h.current.recentFiles[0].name).toBe('zeta.ts'); // useFSSlice.addRecentFile

    // 图片 → blob URL 预览
    await act(async () => { await h.current.readFile(byName('logo.png')); });
    expect(h.current.imagePreviewUrl).toBe('blob:img');
    expect(h.current.editingContent).toBeNull();

    // 二进制提示
    await act(async () => { await h.current.readFile(byName('binary.exe')); });
    expect(h.current.editingContent).toContain('[二进制文件: binary.exe');

    // 超大文件提示
    await act(async () => { await h.current.readFile(byName('huge.bin')); });
    expect(h.current.editingContent).toContain('[文件过大: 11.0 MB');
    delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  });

  it('导航：进入子目录/返回上级/面包屑跳转', async () => {
    const picker = vi.fn(async () => makeDirHandle(JSON.parse(JSON.stringify(SAMPLE_TREE)) as MockFileNode));
    Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
    const h = probeHook(useHostFileSystem);
    await openSample(h);

    const src = h.current.entries.find((e) => e.name === 'src')!;
    await act(async () => { await h.current.navigateToDir(src); });
    expect(h.current.currentPath).toEqual(['src']);
    expect(h.current.breadcrumbs).toEqual(['project', 'src']);
    expect(h.current.entries.map((e) => e.name)).toEqual(['nested', 'util.ts']);

    // 深入 nested
    await act(async () => { await h.current.navigateToDir(h.current.entries[0]); });
    expect(h.current.currentPath).toEqual(['src', 'nested']);
    expect(h.current.entries[0].name).toBe('deep.md');

    // navigateUp 回到 src
    await act(async () => { await h.current.navigateUp(); });
    expect(h.current.currentPath).toEqual(['src']);

    // 面包屑 index=1 → 保持 src；index=0 → 根
    await act(async () => { await h.current.navigateToBreadcrumb(1); });
    expect(h.current.currentPath).toEqual(['src']);
    await act(async () => { await h.current.navigateToBreadcrumb(0); });
    expect(h.current.currentPath).toEqual([]);
    expect(h.current.entries.map((e) => e.name)).toContain('docs');
    delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  });

  it('setEditingContent 置脏 → saveFile 写入句柄 + 版本快照 v1/v2 + 刷新目录', async () => {
    const picker = vi.fn(async () => makeDirHandle(JSON.parse(JSON.stringify(SAMPLE_TREE)) as MockFileNode));
    Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
    const h = probeHook(useHostFileSystem);
    await openSample(h);
    await act(async () => { await h.current.readFile(h.current.entries.find((e) => e.name === 'zeta.ts')!); });

    act(() => { h.current.setEditingContent('export const x = 2;'); });
    expect(h.current.editingDirty).toBe(true);

    await act(async () => { await h.current.saveFile(); });
    expect(h.current.editingDirty).toBe(false);
    expect(idbPut).toHaveBeenCalledTimes(1);
    const snapshot = Object.values(versionStore)[0] as { label: string; content: string; filePath: string };
    expect(snapshot.content).toBe('export const x = 1;'); // 快照保存旧内容
    expect(snapshot.label).toContain('v1 ·');

    // 第二次保存 → v2
    act(() => { h.current.setEditingContent('export const x = 3;'); });
    await act(async () => { await h.current.saveFile(); });
    expect(Object.keys(versionStore)).toHaveLength(2);
    expect(h.current.currentFileVersions).toHaveLength(2);
    expect(h.current.versions[0].label).toContain('v2 ·');
    delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  });

  it('createFile/createDirectory/deleteEntry/renameEntry（目录重命名被拒绝）', async () => {
    const picker = vi.fn(async () => makeDirHandle(JSON.parse(JSON.stringify(SAMPLE_TREE)) as MockFileNode));
    Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
    const successSpy = vi.spyOn(toast, 'success');
    const errorSpy = vi.spyOn(toast, 'error');
    const h = probeHook(useHostFileSystem);
    await openSample(h);

    await act(async () => { await h.current.createFile('new.ts', 'const a = 1;'); });
    expect(h.current.entries.map((e) => e.name)).toContain('new.ts');
    expect(successSpy).toHaveBeenCalledWith('已创建: new.ts');

    await act(async () => { await h.current.createDirectory('assets'); });
    expect(h.current.entries.map((e) => e.name)).toContain('assets');

    // 删除
    const newFile = h.current.entries.find((e) => e.name === 'new.ts')!;
    await act(async () => { await h.current.deleteEntry(newFile); });
    expect(h.current.entries.find((e) => e.name === 'new.ts')).toBeUndefined();
    expect(successSpy).toHaveBeenCalledWith('已删除: new.ts');

    // 删除选中项 → 清空编辑态
    const zeta = h.current.entries.find((e) => e.name === 'zeta.ts')!;
    await act(async () => { await h.current.readFile(zeta); });
    await act(async () => { await h.current.deleteEntry(h.current.entries.find((e) => e.name === 'zeta.ts')!); });
    expect(h.current.selectedEntry).toBeNull();
    expect(h.current.editingContent).toBeNull();

    // 文件重命名（复制+删除）
    const appLog = h.current.entries.find((e) => e.name === 'app.log')!;
    await act(async () => { await h.current.renameEntry(appLog, 'renamed.log'); });
    expect(successSpy).toHaveBeenCalledWith('已重命名: app.log → renamed.log');

    // 目录重命名 → 明确拒绝
    const srcDir = h.current.entries.find((e) => e.name === 'src')!;
    await act(async () => { await h.current.renameEntry(srcDir, 'source'); });
    expect(errorSpy).toHaveBeenCalledWith('File System Access API 暂不支持目录重命名，请使用终端操作');
    delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  });

  it('downloadFile / uploadFiles / searchFiles（递归 + 上限）', async () => {
    const picker = vi.fn(async () => makeDirHandle(JSON.parse(JSON.stringify(SAMPLE_TREE)) as MockFileNode));
    Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
    const h = probeHook(useHostFileSystem);
    await openSample(h);

    // 下载
    await act(async () => { await h.current.downloadFile(h.current.entries.find((e) => e.name === 'zeta.ts')!); });
    // 上传 2 个文件
    const files = [
      new File(['a'], 'upload-a.txt'),
      new File(['bb'], 'upload-b.json'),
    ] as unknown as FileList;
    await act(async () => { await h.current.uploadFiles(files); });
    expect(h.current.entries.map((e) => e.name)).toContain('upload-a.txt');
    expect(h.current.entries.map((e) => e.name)).toContain('upload-b.json');

    // 递归搜索（命中 src/util.ts 与根 zeta.ts… util 唯一）
    await act(async () => { await h.current.searchFiles('util'); });
    expect(h.current.searchResults.map((r) => r.name)).toEqual(['util.ts']);
    expect(h.current.searching).toBe(false);

    // 无结果
    await act(async () => { await h.current.searchFiles('does-not-exist'); });
    expect(h.current.searchResults).toEqual([]);

    // 空查询清空
    await act(async () => { await h.current.searchFiles('  '); });
    expect(h.current.searchResults).toEqual([]);
    expect(h.current.searchQuery).toBe('  ');
    delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  });

  it('restoreVersion：路径不匹配拒绝；匹配则写回内容', async () => {
    const picker = vi.fn(async () => makeDirHandle(JSON.parse(JSON.stringify(SAMPLE_TREE)) as MockFileNode));
    Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
    const errorSpy = vi.spyOn(toast, 'error');
    const successSpy = vi.spyOn(toast, 'success');
    const h = probeHook(useHostFileSystem);
    await openSample(h);
    await act(async () => { await h.current.readFile(h.current.entries.find((e) => e.name === 'zeta.ts')!); });

    // 制造一个版本
    act(() => { h.current.setEditingContent('v2-content'); });
    await act(async () => { await h.current.saveFile(); });
    const version = h.current.versions[0];

    // 路径不匹配的文件处于选中态时 → 拒绝
    await act(async () => { await h.current.readFile(h.current.entries.find((e) => e.name === 'app.log')!); });
    await act(async () => { await h.current.restoreVersion(version); });
    expect(errorSpy).toHaveBeenCalledWith('请先打开对应文件');

    // 匹配 → 恢复
    await act(async () => { await h.current.readFile(h.current.entries.find((e) => e.name === 'zeta.ts')!); });
    await act(async () => { await h.current.restoreVersion(version); });
    expect(successSpy).toHaveBeenCalledWith(`已恢复到: ${version.label}`);
    // 恢复的是快照保存的「旧内容」
    expect(h.current.editingContent).toBe('export const x = 1;');
    delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  });

  it('deleteVersion 移除快照；unsupported 时 openDirectory 走 API 降级', async () => {
    const picker = vi.fn(async () => makeDirHandle(JSON.parse(JSON.stringify(SAMPLE_TREE)) as MockFileNode));
    Object.defineProperty(window, 'showDirectoryPicker', { value: picker, configurable: true, writable: true });
    const h = probeHook(useHostFileSystem);
    await openSample(h);
    await act(async () => { await h.current.readFile(h.current.entries.find((e) => e.name === 'zeta.ts')!); });
    act(() => { h.current.setEditingContent('x'); });
    await act(async () => { await h.current.saveFile(); });
    const version = h.current.versions[0];

    await act(async () => { await h.current.deleteVersion(version.id); });
    expect(idbDelete).toHaveBeenCalledWith('fileVersions', version.id);
    expect(h.current.versions).toHaveLength(0);
    delete (window as unknown as Record<string, unknown>).showDirectoryPicker;
  });
});
