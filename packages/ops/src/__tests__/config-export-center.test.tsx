/**
 * @file: config-export-center.test.tsx
 * @description: ConfigExportCenter 集成测 — 模块勾选/导出下载/JSON 预览与复制/导入三链路（普通·全量备份·非法）/重置两步确认（依赖打桩）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[config-export-center],[integration],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { toast } from 'sonner';
import { BUILTIN_PROVIDERS, useProviderSlice } from '@yyc3-deepstack/store/provider-slice';

// 业务数据 / 环境变量 / 全量备份 打桩（隔离真实存储副作用）
const exportDbData = vi.fn(() => JSON.stringify({ models: [], nodes: [], agents: [] }));
const importDbData = vi.fn((_json?: string) => true);
const resetDbModels = vi.fn();
const resetDbAgents = vi.fn();
const resetDbNodes = vi.fn();
const exportEnvConfig = vi.fn(() => JSON.stringify({ SYSTEM_NAME: 'YYC³' }));
const importEnvConfig = vi.fn((_json?: string) => true);
const resetEnvConfig = vi.fn();
const exportFullBackup = vi.fn(async () => JSON.stringify({ _tool: 'yyc3-full-backup', localStorage: {} }));
const importFullBackup = vi.fn(async (_json?: string) => ({ success: true, errors: [] }));

vi.mock('@yyc3-deepstack/core/db-queries', () => ({
  exportDbData: () => exportDbData(),
  importDbData: (json: string) => importDbData(json),
  resetDbModels: () => resetDbModels(),
  resetDbAgents: () => resetDbAgents(),
  resetDbNodes: () => resetDbNodes(),
}));
vi.mock('@yyc3-deepstack/core/env-config', () => ({
  exportEnvConfig: () => exportEnvConfig(),
  importEnvConfig: (json: string) => importEnvConfig(json),
  resetEnvConfig: () => resetEnvConfig(),
}));
vi.mock('../full-backup', () => ({
  exportFullBackup: () => exportFullBackup(),
  importFullBackup: (json: string) => importFullBackup(json),
}));

import { ConfigExportCenter } from '../ConfigExportCenter';

const resetSlices = () => {
  useProviderSlice.setState({
    providers: BUILTIN_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    configuredModels: [],
    ollamaModels: [],
    ollamaLoading: false,
    ollamaError: null,
    activeModelId: null,
    testingIds: [],
  });
};

beforeEach(() => {
  cleanup();
  localStorage.clear();
  resetSlices();
  vi.useFakeTimers();
  [exportDbData, importDbData, resetDbModels, resetDbAgents, resetDbNodes, exportEnvConfig, importEnvConfig, resetEnvConfig, exportFullBackup, importFullBackup]
    .forEach((f) => f.mockClear());
  importDbData.mockReturnValue(true);
  importEnvConfig.mockReturnValue(true);
  importFullBackup.mockResolvedValue({ success: true, errors: [] });
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:cfg'), configurable: true, writable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

const MODULE_LABELS = ['服务商 + 模型配置', '系统设置', '业务数据', '环境变量', '全量备份'];

describe('ConfigExportCenter 集成', () => {
  it('默认渲染：标题/5 模块卡（3 个默认勾选）/预览按钮', () => {
    const { container } = render(<ConfigExportCenter />);
    expect(container.querySelector('h2')?.textContent).toBe('配置中心');
    for (const label of MODULE_LABELS) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    // 导出按钮可用（默认 3 模块）
    expect((screen.getByText('导出选中').closest('button') as HTMLButtonElement).disabled).toBe(false);
    expect(container.textContent).toContain('预览导出 JSON');
  });

  it('取消全部默认勾选 → 导出禁用；重新勾选恢复', () => {
    render(<ConfigExportCenter />);
    // 仅点击默认勾选的 3 个模块 → 全部取消
    for (const label of ['服务商 + 模型配置', '系统设置', '业务数据']) {
      fireEvent.click(screen.getByText(label).closest('[class*="cursor-pointer"]')!);
    }
    expect((screen.getByText('导出选中').closest('button') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('业务数据').closest('[class*="cursor-pointer"]')!);
    expect((screen.getByText('导出选中').closest('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('导出：组装 providers/settings/database JSON 并触发下载 + toast', async () => {
    const successSpy = vi.spyOn(toast, 'success');
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getByText('导出选中'));
    await act(async () => {});
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    // 三模块数据源各被调用一次
    expect(exportDbData).toHaveBeenCalledTimes(1);
    expect(exportEnvConfig).not.toHaveBeenCalled(); // envConfig 默认未勾选
    expect(successSpy.mock.calls.some((c) => c[0] === '配置已导出' && String((c[1] as { description?: string }).description).includes('providers'))).toBe(true);
  });

  it('勾选全量备份 → 导出走 exportFullBackup', async () => {
    render(<ConfigExportCenter />);
    // 取消默认 3 个，勾选全量备份
    for (const label of ['服务商 + 模型配置', '系统设置', '业务数据']) {
      fireEvent.click(screen.getByText(label).closest('[class*="cursor-pointer"]')!);
    }
    fireEvent.click(screen.getByText('全量备份').closest('[class*="cursor-pointer"]')!);
    fireEvent.click(screen.getByText('导出选中'));
    await act(async () => {});
    expect(exportFullBackup).toHaveBeenCalledTimes(1);
    expect(exportDbData).not.toHaveBeenCalled();
  });

  it('预览展开：JSON 内容含模块数据；复制按钮写剪贴板', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getByText('预览导出 JSON'));
    await act(async () => {});
    expect(screen.getByText('收起预览')).toBeTruthy();
    const pre = document.querySelector('pre')!;
    const parsed = JSON.parse(pre.textContent!);
    expect(parsed._meta.version).toBe(2);
    // 真实行为：内置服务商未被修改（无 updatedAt）→ exportConfig 过滤为空数组
    expect(parsed.providers.version).toBe(2);
    expect(parsed.providers.providers).toEqual([]);
    expect(parsed.settings.toggles).toBeTruthy();
    expect(parsed.database.models).toEqual([]);

    fireEvent.click(screen.getByText('复制'));
    expect(writeText).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('导入：非法 JSON 报错；合法 providers 导入成功后 2s 自动关闭', async () => {
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getByText('粘贴导入'));
    const textarea = screen.getByPlaceholderText('粘贴从「导出」获取的完整 JSON 配置...');
    const importBtn = screen.getByText('执行导入') as HTMLButtonElement;
    expect(importBtn.disabled).toBe(true);

    // 非法 JSON
    fireEvent.change(textarea, { target: { value: '{broken' } });
    fireEvent.click(importBtn);
    expect(screen.getByText(/JSON 解析错误/)).toBeTruthy();

    // 无有效模块
    fireEvent.change(textarea, { target: { value: '{"foo":1}' } });
    fireEvent.click(importBtn);
    expect(screen.getByText('未检测到有效数据模块')).toBeTruthy();

    // 合法 providers（string 形式）
    fireEvent.change(textarea, { target: { value: JSON.stringify({
      providers: JSON.stringify({ providers: BUILTIN_PROVIDERS.map((p) => ({ ...p, models: [] })) }),
    }) } });
    fireEvent.click(importBtn);
    await act(async () => {});
    expect(screen.getByText('成功导入 1 个模块')).toBeTruthy();
    // 2s 后自动关闭面板
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(screen.queryByText('执行导入')).toBeNull();
  });

  it('全量备份 JSON（_tool 标记）→ importFullBackup 成功/失败双链路', async () => {
    render(<ConfigExportCenter />);
    fireEvent.click(screen.getByText('粘贴导入'));
    const textarea = screen.getByPlaceholderText('粘贴从「导出」获取的完整 JSON 配置...');

    fireEvent.change(textarea, { target: { value: JSON.stringify({ _tool: 'yyc3-full-backup' }) } });
    fireEvent.click(screen.getByText('执行导入'));
    await act(async () => {});
    expect(screen.getByText('全量备份恢复成功')).toBeTruthy();
    expect(importFullBackup).toHaveBeenCalledTimes(1);

    // 失败链路（先推进 2s 让首次导入面板自动关闭）
    importFullBackup.mockResolvedValue({ success: false, errors: ['IndexedDB: boom'] } as never);
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    fireEvent.click(screen.getByText('粘贴导入'));
    fireEvent.change(screen.getByPlaceholderText('粘贴从「导出」获取的完整 JSON 配置...'), { target: { value: JSON.stringify({ _tool: 'yyc3-full-backup' }) } });
    fireEvent.click(screen.getByText('执行导入'));
    await act(async () => {});
    expect(screen.getByText('IndexedDB: boom')).toBeTruthy();
  });

  it('重置两步确认：业务数据走 3 个 reset；envConfig 走 resetEnvConfig；取消不执行', () => {
    const infoSpy = vi.spyOn(toast, 'info');
    render(<ConfigExportCenter />);

    // 业务数据卡（第 3 张）的恢复默认
    const dbCard = screen.getByText('业务数据').closest('[class*="cursor-pointer"]')!;
    fireEvent.click(dbCard.querySelector('button')!); // 恢复默认 → 确认态
    expect(screen.getByText('确认重置?')).toBeTruthy();
    // 取消
    fireEvent.click(screen.getByText('取消'));
    expect(resetDbModels).not.toHaveBeenCalled();
    // 确认
    fireEvent.click(dbCard.querySelector('button')!);
    fireEvent.click(screen.getByText('确认'));
    expect(resetDbModels).toHaveBeenCalledTimes(1);
    expect(resetDbAgents).toHaveBeenCalledTimes(1);
    expect(resetDbNodes).toHaveBeenCalledTimes(1);
    expect(infoSpy.mock.calls.some((c) => c[0] === '业务数据已重置为初始 Mock 数据')).toBe(true);

    // 环境变量
    const envCard = screen.getByText('环境变量').closest('[class*="cursor-pointer"]')!;
    fireEvent.click(envCard.querySelector('button')!);
    fireEvent.click(screen.getByText('确认'));
    expect(resetEnvConfig).toHaveBeenCalledTimes(1);

    // 服务商 → 仅 toast（重置已迁移）
    const providerCard = screen.getByText('服务商 + 模型配置').closest('[class*="cursor-pointer"]')!;
    fireEvent.click(providerCard.querySelector('button')!);
    fireEvent.click(screen.getByText('确认'));
    expect(infoSpy.mock.calls.some((c) => c[0] === '服务商已重置为初始配置')).toBe(true);
  });

  it('系统设置重置走 settingsStore.resetSettings + toast', () => {
    const infoSpy = vi.spyOn(toast, 'info');
    render(<ConfigExportCenter />);
    const settingsCard = screen.getByText('系统设置').closest('[class*="cursor-pointer"]')!;
    fireEvent.click(settingsCard.querySelector('button')!);
    fireEvent.click(screen.getByText('确认'));
    expect(infoSpy.mock.calls.some((c) => c[0] === '系统设置已恢复默认值')).toBe(true);
  });
});
