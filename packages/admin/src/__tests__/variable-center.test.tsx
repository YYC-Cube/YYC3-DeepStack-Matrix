/**
 * @file: variable-center.test.tsx
 * @description: VariableCenter 组件深测 — 分类侧栏/分组渲染/字符串+数值编辑（validateVariable 越界报错）/密码掩码切换/保存持久化/单值重置/重置全部/导入导出（脱敏确认）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[variable-center],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { VariableCenter } from '../VariableCenter';

/** createObjectURL 捕获的 Blob（导出内容）+ createElement 捕获的锚点（文件名） */
let exportedBlob: Blob | null = null;
let exportedAnchor: HTMLAnchorElement | null = null;

beforeEach(() => {
  localStorage.clear();
  localStorage.removeItem('yyc3-variable-values');
  exportedBlob = null;
  exportedAnchor = null;
  cleanup();
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  // jsdom Blob URL / 锚点下载打桩（导出用 createElement('a') 动态创建，不挂 DOM）
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn((b: Blob) => { exportedBlob = b; return 'blob:mock-var'; }),
    configurable: true, writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    exportedAnchor = this;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

/** 取变量行容器（labelCn → grid 行） */
function varRow(labelCn: string): HTMLElement {
  return screen.getByText(labelCn).closest('div.grid') as HTMLElement;
}

describe('VariableCenter', () => {
  it('默认渲染：标题/六个分类计数/设备变量分组（节点配置）', () => {
    const { container } = render(<VariableCenter />);
    expect(container.textContent).toContain('变量中心');
    expect(container.textContent).toContain('统一管理设备、人员、密钥、模型、系统等所有变量');
    // 分类计数徽标（device/user/secret/model/system/env 顺序）
    expect(screen.getByText('设备变量')).toBeTruthy();
    expect(screen.getByText('人员变量')).toBeTruthy();
    expect(screen.getByText('密钥变量')).toBeTruthy();
    // 设备变量默认分类：节点配置组 + 默认主机名/端口
    expect(screen.getByText('节点配置')).toBeTruthy();
    expect(screen.getByText('默认主机名')).toBeTruthy();
    expect(screen.getByDisplayValue('yyc3-node')).toBeTruthy();
    expect(screen.getByDisplayValue('3218')).toBeTruthy();
    // 无改动时保存禁用
    expect((screen.getByText('保存').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('字符串编辑：修改默认主机名 → 未保存徽标/已修改图标/保存写 localStorage', () => {
    render(<VariableCenter />);
    const input = screen.getByDisplayValue('yyc3-node');
    fireEvent.change(input, { target: { value: 'edge-node-01' } });
    expect(screen.getByText('未保存')).toBeTruthy();
    expect((screen.getByText('保存').closest('button') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByText('保存').closest('button')!);
    const stored = JSON.parse(localStorage.getItem('yyc3-variable-values')!);
    expect(stored['node.defaultHostname'].value).toBe('edge-node-01');
    expect(stored['node.defaultHostname'].source).toBe('user');
    expect((screen.getByText('保存').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('数值编辑越界：node.defaultPort 输入 80 → 校验错误文案 + destructive 边框类', () => {
    render(<VariableCenter />);
    const input = screen.getByDisplayValue('3218');
    fireEvent.change(input, { target: { value: '80' } });
    // validateVariable min 1024 → errors[0] 渲染（默认端口 不能小于 1024）
    expect(screen.getByText('默认端口 不能小于 1024')).toBeTruthy();
    expect(input.classList.contains('border-destructive')).toBe(true);
    // 回到合法值清除错误
    fireEvent.change(input, { target: { value: '4000' } });
    expect(input.classList.contains('border-destructive')).toBe(false);
  });

  it('密码变量：掩码输入 + 眼睛切换明文（secret.openaiKey）', () => {
    render(<VariableCenter />);
    fireEvent.click(screen.getByText('密钥变量'));
    expect(screen.getByText('OpenAI密钥')).toBeTruthy();
    // 敏感徽标
    expect(screen.getAllByText('敏感').length).toBeGreaterThan(0);
    const input = document.querySelector('input[type="password"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { value: 'sk-secret-123' } });
    // 眼睛按钮（relative 容器内的按钮）
    const eyeBtn = input.parentElement!.querySelector('button')!;
    fireEvent.click(eyeBtn);
    const visible = document.querySelector('input[type="text"]') as HTMLInputElement;
    expect(visible.value).toBe('sk-secret-123');
  });

  it('搜索过滤：命中 key/中文标签；无结果显示未找到变量', () => {
    render(<VariableCenter />);
    fireEvent.change(screen.getByPlaceholderText('搜索变量...'), { target: { value: 'defaultHostname' } });
    expect(screen.getByText('默认主机名')).toBeTruthy();
    expect(screen.queryByText('GPU配置')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('搜索变量...'), { target: { value: '主机名' } });
    expect(screen.getByText('默认主机名')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('搜索变量...'), { target: { value: 'zzz-not-exist' } });
    expect(screen.getByText('未找到变量')).toBeTruthy();
    expect(screen.getByText('尝试其他搜索词')).toBeTruthy();
  });

  it('单值重置：修改后出现重置按钮 → 点击恢复默认值并标脏', () => {
    render(<VariableCenter />);
    const input = screen.getByDisplayValue('yyc3-node');
    fireEvent.change(input, { target: { value: 'modified' } });
    const row = input.closest('div.grid') as HTMLElement;
    const resetBtn = row.querySelector('button[title="重置为默认值"]') as HTMLButtonElement;
    expect(resetBtn).toBeTruthy();
    fireEvent.click(resetBtn);
    expect((screen.getByText('保存').closest('button') as HTMLButtonElement).disabled).toBe(false);
    expect((input as HTMLInputElement).value).toBe('yyc3-node');
  });

  it('重置全部：confirm 拒绝不动；确认后清空 user 值回默认', () => {
    render(<VariableCenter />);
    const input = screen.getByDisplayValue('yyc3-node');
    fireEvent.change(input, { target: { value: 'modified-all' } });
    fireEvent.click(screen.getByText('保存').closest('button')!);
    expect(JSON.parse(localStorage.getItem('yyc3-variable-values')!)['node.defaultHostname'].value).toBe('modified-all');

    // 拒绝
    fireEvent.click(screen.getByText('重置全部').closest('button')!);
    expect(screen.getByDisplayValue('modified-all')).toBeTruthy();

    // 确认
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getByText('重置全部').closest('button')!);
    expect((screen.getByDisplayValue('yyc3-node') as HTMLInputElement).value).toBe('yyc3-node');
    expect(localStorage.getItem('yyc3-variable-values')).toBeNull();
  });

  it('导出：confirm=false 脱敏导出（文件名不带 -SENSITIVE）；confirm=true 含敏感项', async () => {
    render(<VariableCenter />);
    // 脱敏导出
    fireEvent.click(screen.getByText('导出').closest('button')!);
    expect(window.confirm).toHaveBeenCalled();
    expect(exportedAnchor!.download).not.toContain('SENSITIVE');
    const masked = JSON.parse(await exportedBlob!.text());
    expect(masked.sensitive).toBe(false);

    // 含敏感导出
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getByText('导出').closest('button')!);
    expect(exportedAnchor!.download).toContain('SENSITIVE');
    const full = JSON.parse(await exportedBlob!.text());
    expect(full.sensitive).toBe(true);
  });

  it('导入：动态创建 file input → FileReader 读取 → importVariables → alert 汇总', async () => {
    render(<VariableCenter />);
    // 修改并保存 → 导出（含敏感确认放行）→ 捕获导出 Blob
    const input = screen.getByDisplayValue('yyc3-node');
    fireEvent.change(input, { target: { value: 'reimported-node' } });
    fireEvent.click(screen.getByText('保存').closest('button')!);
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getByText('导出').closest('button')!);
    const exportedText = await exportedBlob!.text();

    // 清库重挂（模拟新会话）
    localStorage.removeItem('yyc3-variable-values');
    cleanup();
    render(<VariableCenter />);
    expect(screen.getByDisplayValue('yyc3-node')).toBeTruthy();

    // 劫持 createElement 捕获动态 input[type=file]
    const originalCreate = document.createElement.bind(document);
    let capturedInput: HTMLInputElement | null = null;
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = originalCreate(tag);
      if (tag === 'input') { capturedInput = el as HTMLInputElement; }
      return el;
    });
    fireEvent.click(screen.getByText('导入').closest('button')!);
    expect(capturedInput).toBeTruthy();

    Object.defineProperty(capturedInput!, 'files', {
      value: [new File([exportedText], 'vars.json', { type: 'application/json' })],
      configurable: true,
    });
    fireEvent.change(capturedInput!, {});
    await waitFor(() => {
      expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('已导入'));
    });
    expect(screen.getByDisplayValue('reimported-node')).toBeTruthy();
    createSpy.mockRestore();
    void act;
  });
});
