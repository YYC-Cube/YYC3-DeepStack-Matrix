/**
 * @file: env-config-editor.test.tsx
 * @description: EnvConfigEditor 组件深测 — 分组折叠/不可逆字段强确认/行内编辑（字符串/数值严格校验/布尔开关）/复制/重置/导入导出（FileReader 链路）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[env-config-editor],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { EnvConfigEditor } from '../EnvConfigEditor';
import { getEnvConfig, resetEnvConfig } from '@yyc3-deepstack/core/env-config';

const { toastMock } = vi.hoisted(() => ({
  toastMock: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: toastMock }));

beforeEach(() => {
  localStorage.clear();
  resetEnvConfig();
  cleanup();
  vi.clearAllMocks();
  // navigator.clipboard 打桩（jsdom 未实现）
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
  vi.spyOn(window, 'confirm').mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** FieldRow 外层容器（按钮均挂在外层的右列） */
function fieldRow(key: string): HTMLElement {
  return screen.getByText(key).closest('div')!.parentElement!.parentElement!;
}

describe('EnvConfigEditor', () => {
  it('默认渲染：全部分组展开/标题统计/不可逆警示条', () => {
    const { container } = render(<EnvConfigEditor />);
    expect(screen.getByTestId('env-config-editor')).toBeTruthy();
    // 六个分组全展开
    expect(screen.getByText('系统标识')).toBeTruthy();
    expect(screen.getByText('网络端点')).toBeTruthy();
    expect(screen.getByText('存储配置')).toBeTruthy();
    expect(screen.getByText('AI 默认配置')).toBeTruthy();
    expect(screen.getByText('安全配置')).toBeTruthy();
    expect(screen.getByText('功能开关')).toBeTruthy();
    // 头部统计：EnvConfig 默认 36 键；GROUPS 中不可逆字段 7 个
    expect(container.textContent).toContain('36 项配置');
    expect(container.textContent).toContain('7 项不可逆');
    // 默认值显示
    expect(screen.getByText('YYC³ Cloud Intelli-Matrix')).toBeTruthy();
    expect(screen.getByText('http://localhost:3113/api')).toBeTruthy();
  });

  it('分组折叠：点击组头收起（▼→▶）再展开', () => {
    render(<EnvConfigEditor />);
    fireEvent.click(screen.getByText('系统标识'));
    // 收起后字段行消失（SYSTEM_NAME 值不在文档）
    expect(screen.queryByText('YYC³ Cloud Intelli-Matrix')).toBeNull();
    fireEvent.click(screen.getByText('系统标识'));
    expect(screen.getByText('YYC³ Cloud Intelli-Matrix')).toBeTruthy();
  });

  it('字符串编辑（普通字段）：点击编辑 → 输入 → Enter 保存 → localStorage 持久化', async () => {
    render(<EnvConfigEditor />);
    fireEvent.click(fieldRow('CLUSTER_ID').querySelectorAll('button')[1]); // 编辑按钮（第 0 个复制、第 1 个编辑）
    const input = fieldRow('CLUSTER_ID').querySelector('input')!;
    fireEvent.change(input, { target: { value: 'CN-WEST-TEST-02' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText('CN-WEST-TEST-02')).toBeTruthy();
    expect(toastMock.success).toHaveBeenCalledWith('CLUSTER_ID 已更新');
    expect(JSON.parse(localStorage.getItem('yyc3_env_config')!).CLUSTER_ID).toBe('CN-WEST-TEST-02');
    expect(getEnvConfig().CLUSTER_ID).toBe('CN-WEST-TEST-02');
  });

  it('不可逆字段：confirm 拒绝不进编辑态；允许后可编辑（API_BASE_URL）', () => {
    render(<EnvConfigEditor />);
    // 拒绝
    fireEvent.click(fieldRow('API_BASE_URL').querySelectorAll('button')[1]);
    expect(window.confirm).toHaveBeenCalled();
    expect(fieldRow('API_BASE_URL').querySelector('input')).toBeNull();
    // 允许
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(fieldRow('API_BASE_URL').querySelectorAll('button')[1]);
    const input = fieldRow('API_BASE_URL').querySelector('input')!;
    expect((input as HTMLInputElement).value).toBe('http://localhost:3113/api');
    fireEvent.change(input, { target: { value: 'http://10.0.0.8/api' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText('http://10.0.0.8/api')).toBeTruthy();
  });

  it('数值字段严格校验：非法数字报错并保留编辑态；合法小数入库（DEFAULT_AI_TEMPERATURE）', () => {
    render(<EnvConfigEditor />);
    fireEvent.click(fieldRow('DEFAULT_AI_TEMPERATURE').querySelectorAll('button')[1]);
    const input = fieldRow('DEFAULT_AI_TEMPERATURE').querySelector('input')!;
    // 12abc → parseInt 截断已修复为严格校验 → 报错
    fireEvent.change(input, { target: { value: '12abc' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(toastMock.error).toHaveBeenCalledWith('无效数值：请输入合法整数或小数');
    // 编辑态保留
    expect(fieldRow('DEFAULT_AI_TEMPERATURE').querySelector('input')).toBeTruthy();
    // 合法小数
    fireEvent.change(input, { target: { value: '1.25' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(getEnvConfig().DEFAULT_AI_TEMPERATURE).toBe(1.25);
    expect(toastMock.success).toHaveBeenCalledWith('DEFAULT_AI_TEMPERATURE 已更新');
  });

  it('数值字段 Escape 取消编辑', () => {
    render(<EnvConfigEditor />);
    fireEvent.click(fieldRow('DEFAULT_AI_TIMEOUT').querySelectorAll('button')[1]);
    const input = fieldRow('DEFAULT_AI_TIMEOUT').querySelector('input')!;
    fireEvent.change(input, { target: { value: '99999' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(fieldRow('DEFAULT_AI_TIMEOUT').querySelector('input')).toBeNull();
    expect(screen.getByText('30000')).toBeTruthy();
    expect(getEnvConfig().DEFAULT_AI_TIMEOUT).toBe(30000);
  });

  it('布尔开关：ENABLE_DEBUG 关 → 开写入 slice；ENABLE_MOCK_MODE 开 → 关', () => {
    render(<EnvConfigEditor />);
    fireEvent.click(fieldRow('ENABLE_DEBUG').querySelector('button')!);
    expect(getEnvConfig().ENABLE_DEBUG).toBe(true);
    expect(toastMock.success).toHaveBeenCalledWith('ENABLE_DEBUG 已更新');
    fireEvent.click(fieldRow('ENABLE_MOCK_MODE').querySelector('button')!);
    expect(getEnvConfig().ENABLE_MOCK_MODE).toBe(false);
  });

  it('复制按钮：写剪贴板 + toast', () => {
    render(<EnvConfigEditor />);
    fireEvent.click(fieldRow('NODE_ENV').querySelectorAll('button')[0]);
    // vitest 的 import.meta.env.MODE='test' 以 env 优先级覆写 NODE_ENV（env > localStorage > 默认值）
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('test');
    expect(toastMock.success).toHaveBeenCalledWith('已复制: NODE_ENV');
  });

  it('重置：confirm 拒绝不动；确认后恢复默认（清 localStorage 覆盖）', () => {
    render(<EnvConfigEditor />);
    fireEvent.click(fieldRow('CLUSTER_ID').querySelectorAll('button')[1]);
    const input = fieldRow('CLUSTER_ID').querySelector('input')!;
    fireEvent.change(input, { target: { value: 'OVERRIDE-1' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    fireEvent.click(screen.getByText('重置'));
    expect(getEnvConfig().CLUSTER_ID).toBe('OVERRIDE-1');
    // 确认
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getByText('重置'));
    expect(getEnvConfig().CLUSTER_ID).toBe('CN-EAST-PROD-01');
    expect(localStorage.getItem('yyc3_env_config')).toBeNull();
    expect(toastMock.info).toHaveBeenCalledWith('环境变量已重置为默认值');
  });

  it('导出：Blob 下载 env-config JSON', async () => {
    const createObjectURL = vi.fn((_b: Blob) => 'blob:mock-env');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<EnvConfigEditor />);
    fireEvent.click(screen.getByText('导出'));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    const payload = JSON.parse(await blob.text());
    expect(payload._type).toBe('env-config');
    expect(payload.config.SYSTEM_NAME).toBe('YYC³ Cloud Intelli-Matrix');
    expect(toastMock.success).toHaveBeenCalledWith('环境变量已导出');

    delete (URL as unknown as Record<string, unknown>).createObjectURL;
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
  });

  it('导入：合法 JSON → 配置刷新；非法 JSON → 失败 toast（FileReader 真链路）', async () => {
    render(<EnvConfigEditor />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

    // 非法 JSON
    fireEvent.change(fileInput, {
      target: { files: [new File(['{bad json'], 'env.json', { type: 'application/json' })] },
    });
    await waitFor(() => {
      expect(toastMock.error).toHaveBeenCalledWith('导入失败: JSON 格式错误');
    });

    // 合法 JSON（export 格式）
    const good = JSON.stringify({
      _type: 'env-config',
      config: { ...getEnvConfig(), SYSTEM_NAME: 'IMPORTED-NAME' },
    });
    fireEvent.change(fileInput, {
      target: { files: [new File([good], 'env.json', { type: 'application/json' })] },
    });
    await waitFor(() => {
      expect(toastMock.success).toHaveBeenCalledWith('环境变量已导入');
    });
    expect(screen.getByText('IMPORTED-NAME')).toBeTruthy();
    expect(getEnvConfig().SYSTEM_NAME).toBe('IMPORTED-NAME');
    void act;
  });
});
