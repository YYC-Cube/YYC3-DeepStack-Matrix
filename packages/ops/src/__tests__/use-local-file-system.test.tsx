/**
 * @file: use-local-file-system.test.tsx
 * @description: useLocalFileSystem hook 深测 — 默认文件树/zustand 持久化树 CRUD（含目录重命名子孙 path 修复）/导航面包屑/日志三维筛选/报告生成三格式
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[use-local-file-system],[hook],[zustand],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from './rtl';
import { toast } from 'sonner';
import { useFSSlice } from '@yyc3-deepstack/store/fs-slice';
import { useLocalFileSystem } from '../hooks/useLocalFileSystem';

function probeHook<T>(useHook: () => T): { current: T } {
  const ref: { current: T } = { current: undefined as unknown as T };
  function Probe() {
    ref.current = useHook();
    return null;
  }
  render(<Probe />);
  return ref;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  // zustand 单例重置（persist 中间件会在 setState 时回写 localStorage，属预期）
  useFSSlice.setState({ fileTree: null, fileContents: {}, recentFiles: [] });
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useLocalFileSystem', () => {
  it('默认文件树：5 个根目录，currentItems 即根列表，面包屑仅根', () => {
    const h = probeHook(useLocalFileSystem);
    expect(h.current.fileTree.map((n) => n.name)).toEqual(['logs', 'reports', 'backups', 'configs', 'cache']);
    expect(h.current.currentPath).toBe('~/.yyc3-cloudpivot');
    expect(h.current.currentItems).toHaveLength(5);
    expect(h.current.breadcrumbs).toEqual([{ label: '~/.yyc3-cloudpivot', path: '~/.yyc3-cloudpivot' }]);
    // 树已写入 zustand（首次初始化）
    expect(useFSSlice.getState().fileTree).not.toBeNull();
  });

  it('导航：进入子目录 → 面包屑/条目更新；goUp 逐级返回；selectFile 目录跳转、文件选中', () => {
    const h = probeHook(useLocalFileSystem);
    const logs = h.current.fileTree[0];

    act(() => { h.current.navigateTo(logs.path); });
    expect(h.current.currentItems.map((i) => i.name)).toEqual(['node', 'system']);
    expect(h.current.breadcrumbs.map((b) => b.label)).toEqual(['~/.yyc3-cloudpivot', 'logs']);

    act(() => { h.current.selectFile(h.current.currentItems[0]); }); // 目录 → 导航
    expect(h.current.currentPath).toBe(logs.children![0].path);
    expect(h.current.currentItems[0].name).toBe('GPU-A100-01');

    act(() => { h.current.goUp(); });
    expect(h.current.currentPath).toBe(logs.path);
    act(() => { h.current.goUp(); });
    expect(h.current.currentPath).toBe('~/.yyc3-cloudpivot');
    // 根目录 goUp no-op
    act(() => { h.current.goUp(); });
    expect(h.current.currentPath).toBe('~/.yyc3-cloudpivot');

    // 文件选中
    const file = logs.children![0].children![0].children![0]; // inference.log
    act(() => { h.current.navigateTo('~/.yyc3-cloudpivot'); });
    act(() => { h.current.selectFile(file); });
    expect(h.current.selectedFile!.id).toBe('f-inf01');
  });

  it('addFile/addDirectory：根与子目录两分支 + toast', () => {
    const successSpy = vi.spyOn(toast, 'success');
    const h = probeHook(useLocalFileSystem);

    act(() => { h.current.addFile('~/.yyc3-cloudpivot', 'root.json', 'json'); });
    expect(h.current.currentItems.some((i) => i.name === 'root.json')).toBe(true);

    const logsPath = h.current.fileTree[0].path;
    act(() => { h.current.addFile(logsPath, 'debug.log'); });
    const logsNode = useFSSlice.getState().fileTree![0];
    expect(logsNode.children!.some((c) => c.name === 'debug.log' && c.extension === 'log')).toBe(true);

    act(() => { h.current.addDirectory(logsPath, 'archive'); });
    expect(useFSSlice.getState().fileTree![0].children!.some((c) => c.name === 'archive')).toBe(true);
    expect(successSpy).toHaveBeenCalledWith('文件已创建: root.json');
    expect(successSpy).toHaveBeenCalledWith('目录已创建: archive');
  });

  it('renameItem：文件改名同步 extension；目录改名递归更新子孙 path（质量审核 #16 修复）', () => {
    const h = probeHook(useLocalFileSystem);
    const logsNode = h.current.fileTree[0];
    const gpuDir = logsNode.children![0]; // logs/node
    const infLog = gpuDir.children![0].children![0]; // GPU-A100-01/inference.log

    // 文件重命名
    act(() => { h.current.renameItem(infLog.id, 'trace.log'); });
    const tree = useFSSlice.getState().fileTree!;
    const renamed = tree[0].children![0].children![0].children![0];
    expect(renamed.name).toBe('trace.log');
    expect(renamed.path).toBe(`${gpuDir.children![0].path}/trace.log`);
    expect(renamed.extension).toBe('log');

    // 目录重命名 → 子孙 path 旧前缀不残留
    act(() => { h.current.renameItem(gpuDir.id, 'node-v2'); });
    const tree2 = useFSSlice.getState().fileTree!;
    const renamedDir = tree2[0].children![0];
    expect(renamedDir.path).toBe(`${tree2[0].path}/node-v2`);
    expect(renamedDir.children![0].path.startsWith(`${renamedDir.path}/`)).toBe(true);
    expect(renamedDir.children![0].children![0].path).toBe(
      `${renamedDir.path}/${renamedDir.children![0].name}/trace.log`,
    );

    // 未知 id → false
    act(() => { expect(h.current.renameItem('nope', 'x')).toBe(false); });
  });

  it('deleteItem / deleteBatch / resetFileTree', () => {
    const h = probeHook(useLocalFileSystem);
    const cacheNode = h.current.fileTree[4]; // cache

    act(() => { expect(h.current.deleteItem('missing')).toBe(false); });
    act(() => { expect(h.current.deleteItem(cacheNode.id)).toBe(true); });
    expect(h.current.currentItems).toHaveLength(4);

    act(() => { expect(h.current.deleteBatch(['d-logs', 'd-reports', 'missing'])).toBe(2); });
    expect(h.current.currentItems.map((i) => i.name)).toEqual(['backups', 'configs']);

    act(() => { h.current.resetFileTree(); });
    expect(h.current.currentItems).toHaveLength(5);
    expect(h.current.fileTree[0].name).toBe('logs');
  });

  it('exportFileTree / importFileTree：合法 {tree:[]}、裸数组与非法 JSON 三分支', () => {
    const h = probeHook(useLocalFileSystem);
    const exported = h.current.exportFileTree();
    expect(JSON.parse(exported)._type).toBe('file-tree');
    expect(JSON.parse(exported).tree).toHaveLength(5);

    act(() => { expect(h.current.importFileTree(exported)).toBe(true); });
    act(() => { expect(h.current.importFileTree('[{"id":"x","name":"x","type":"directory","path":"/x","modifiedAt":1}]')).toBe(true); });
    expect(h.current.currentItems[0].id).toBe('x');

    act(() => { expect(h.current.importFileTree('{broken')).toBe(false); });
    act(() => { expect(h.current.importFileTree('{"tree":"not-array"}')).toBe(false); });
  });

  it('日志：50 条 mock，级别/来源/搜索三维筛选，logSources 去重', () => {
    const h = probeHook(useLocalFileSystem);
    expect(h.current.allLogs).toHaveLength(50);
    expect(h.current.logSources).toHaveLength(6);

    act(() => { h.current.setLogLevelFilter('fatal'); });
    expect(h.current.logs.every((l) => l.level === 'fatal')).toBe(true);
    expect(h.current.logs.length).toBeGreaterThan(0);

    act(() => {
      h.current.setLogLevelFilter('all');
      h.current.setLogSourceFilter('system');
    });
    expect(h.current.logs.every((l) => l.source === 'system')).toBe(true);

    act(() => {
      h.current.setLogSourceFilter('all');
      h.current.setLogSearchQuery('GPU-A100-01');
    });
    expect(h.current.logs.every((l) => l.message.includes('GPU-A100-01') || l.source.includes('GPU-A100-01'))).toBe(true);
  });

  it('generateReport：三种格式 preview 内容各异，文件名按类型与日期', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    const h = probeHook(useLocalFileSystem);
    const today = new Date().toISOString().slice(0, 10);

    let p!: Promise<unknown>;
    act(() => { p = h.current.generateReport({ type: 'performance', format: 'json', dateRange: 'today', includeCharts: true, includeRawData: false }); });
    expect(h.current.isGenerating).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(3200); await p; });

    expect(h.current.isGenerating).toBe(false);
    expect(h.current.reports).toHaveLength(1);
    const jsonRpt = h.current.reports[0];
    expect(jsonRpt.filename).toBe(`yyc3-performance-${today}.json`);
    expect(JSON.parse(jsonRpt.previewContent).report.type).toBe('performance');
    expect(infoSpy).toHaveBeenCalledWith('正在生成报告...');

    // markdown
    act(() => { p = h.current.generateReport({ type: 'health', format: 'markdown', dateRange: 'week', includeCharts: false, includeRawData: false }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(3200); await p; });
    expect(h.current.reports[0].filename).toBe(`yyc3-health-${today}.md`);
    expect(h.current.reports[0].previewContent).toContain('# YYC³ Cloud Intelli-Matrix 健康报告');

    // csv
    act(() => { p = h.current.generateReport({ type: 'security', format: 'csv', dateRange: 'month', includeCharts: false, includeRawData: false }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(3200); await p; });
    expect(h.current.reports[0].filename).toBe(`yyc3-security-${today}.csv`);
    expect(h.current.reports[0].previewContent.split('\n')[0]).toContain('type,dateRange');
    expect(h.current.reports[0].size).toBeGreaterThan(0);
  });

  it('formatSize 三档 + 未知值占位', () => {
    const h = probeHook(useLocalFileSystem);
    expect(h.current.formatSize(undefined)).toBe('--');
    expect(h.current.formatSize(null as unknown as number)).toBe('--');
    expect(h.current.formatSize(512)).toBe('512B');
    expect(h.current.formatSize(2048)).toBe('2.0KB');
    expect(h.current.formatSize(2 * 1048576)).toBe('2.0MB');
  });

  it('getFileContent：按扩展名生成模拟内容，fileContents 缓存优先', () => {
    const h = probeHook(useLocalFileSystem);
    const jsonFile = h.current.fileTree[1].children![0].children![0]; // 2026-02-25.json

    const jsonContent = h.current.getFileContent(jsonFile.id);
    expect(JSON.parse(jsonContent).system).toBe('yyc3-matrix');

    const logContent = h.current.getFileContent('f-app-log');
    expect(logContent).toContain('INFO  系统启动完成');

    expect(h.current.getFileContent('missing-id')).toBe('');

    // md / csv / 默认分支：通过 addFile 注入不同扩展名文件
    let mdId = ''; let csvId = ''; let txtId = '';
    act(() => { mdId = h.current.addFile('~/.yyc3-cloudpivot', 'doc.md').id; });
    act(() => { csvId = h.current.addFile('~/.yyc3-cloudpivot', 'data.csv').id; });
    act(() => { txtId = h.current.addFile('~/.yyc3-cloudpivot', 'plain.txt').id; });
    expect(h.current.getFileContent(mdId)).toContain('# doc.md');
    expect(h.current.getFileContent(csvId)).toContain('node,gpu,mem,temp,status');
    expect(h.current.getFileContent(txtId)).toContain('// plain.txt');

    // 已保存内容优先于模拟生成
    act(() => { useFSSlice.getState().setOneFileContent(txtId, 'CUSTOM'); });
    expect(h.current.getFileContent(txtId)).toBe('CUSTOM');
  });

  it('saveFileContent：写入 zustand + 更新树中 size/modifiedAt + toast', () => {
    const successSpy = vi.spyOn(toast, 'success');
    const h = probeHook(useLocalFileSystem);
    const jsonFile = h.current.fileTree[1].children![0].children![0];
    const before = jsonFile.size;
    const content = '{"patched":true}';

    act(() => { h.current.saveFileContent(jsonFile.id, content); });
    expect(useFSSlice.getState().fileContents[jsonFile.id]).toBe(content);
    const patched = useFSSlice.getState().fileTree![1].children![0].children![0];
    expect(patched.size).toBe(new TextEncoder().encode(content).length);
    expect(patched.size).not.toBe(before);
    expect(successSpy).toHaveBeenCalledWith('文件已保存');
  });

  it('演示占位操作：downloadLogs/executeBackup/clearCache 提示文案标注演示', async () => {
    const infoSpy = vi.spyOn(toast, 'info');
    const h = probeHook(useLocalFileSystem);

    act(() => { h.current.downloadLogs(); });
    expect(infoSpy).toHaveBeenCalledWith('[演示] 日志导出占位：接入 Electron IPC 后生效');

    let p1!: Promise<void>;
    act(() => { p1 = h.current.executeBackup(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); await p1; });
    let p2!: Promise<void>;
    act(() => { p2 = h.current.clearCache(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); await p2; });
    expect(infoSpy).toHaveBeenCalledWith('[演示] 备份占位：接入 Electron IPC 后生效');
    expect(infoSpy).toHaveBeenCalledWith('[演示] 缓存清理占位：接入 Electron IPC 后生效');
  });
});
