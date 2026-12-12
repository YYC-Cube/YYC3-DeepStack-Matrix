/**
 * @file: provider-editor-modal.test.tsx
 * @description: ProviderEditorModal 组件测试 — 新增/编辑双模式、内置服务商锁定、认证方式联动、模型列表管理、onReset
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai],[provider-editor-modal],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from './rtl';
import { ProviderEditorModal } from '../ProviderEditorModal';
import type { ModelProviderDef } from '@yyc3-deepstack/core/types';

const BUILTIN_ZHIPU: ModelProviderDef = {
  id: 'zhipu',
  label: 'Z.ai (智谱)',
  baseUrl: 'https://open.bigmodel.cn/api/coding/paas/v4',
  authType: 'api-key',
  models: ['glm-4-flash', 'glm-4-plus'],
  requiresApiKey: true,
  isLocal: false,
  isBuiltin: true,
};

const CUSTOM_VLLM: ModelProviderDef = {
  id: 'custom-vllm',
  label: '本地 vLLM',
  baseUrl: 'http://192.168.1.20:8000/v1',
  authType: 'none',
  models: ['qwen3-32b'],
  requiresApiKey: false,
  isLocal: true,
  isCustom: true,
  createdAt: 1_700_000_000_000,
};

const baseProps = () => ({
  isOpen: true,
  onClose: vi.fn(),
  editingProvider: null as ModelProviderDef | null,
  onSave: vi.fn(),
  onUpdate: vi.fn(),
  onReset: vi.fn() as ((id: string) => void) | undefined,
});

const fill = (label: string, value: string) => {
  fireEvent.change(screen.getByPlaceholderText(label), { target: { value } });
};

describe('ProviderEditorModal', () => {
  beforeEach(() => {
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('isOpen=false 时渲染 null', () => {
    const { container } = render(<ProviderEditorModal {...baseProps()} isOpen={false} />);
    expect(container.textContent).toBe('');
  });

  it('新增模式：标题/占位符/提交禁用；空表单点击不触发 onSave', () => {
    const props = baseProps();
    const { container } = render(<ProviderEditorModal {...props} />);
    expect(container.querySelector('h3')?.textContent).toBe('添加自定义服务商');
    expect((screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...') as HTMLInputElement).value).toBe('');
    expect((screen.getByPlaceholderText('https://api.example.com/v1') as HTMLInputElement).value).toBe('');
    expect(screen.getByText('暂无模型，请添加')).toBeTruthy();

    const save = screen.getByText('添加服务商').closest('button') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(props.onSave).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
    // 新增模式无「恢复默认」
    expect(screen.queryByText('恢复默认')).toBeNull();
  });

  it('新增模式：填写名称与地址 → onSave 收到默认 bearer 认证参数并关闭', () => {
    const props = baseProps();
    render(<ProviderEditorModal {...props} />);
    fill('例如: Claude API / 本地 vLLM...', '  My Cloud  ');
    fill('https://api.example.com/v1', '  https://api.my.com/v1  ');
    fireEvent.click(screen.getByText('添加服务商'));

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onSave).toHaveBeenCalledWith({
      label: 'My Cloud',
      baseUrl: 'https://api.my.com/v1',
      authType: 'bearer',
      requiresApiKey: true,
      isLocal: false,
      models: [],
    });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('编辑内置服务商：预填表单/内置徽标/名称禁用/恢复默认按钮触发 onReset + onClose', () => {
    const props = { ...baseProps(), editingProvider: BUILTIN_ZHIPU, onReset: vi.fn() };
    const { container } = render(<ProviderEditorModal {...props} />);
    expect(container.querySelector('h3')?.textContent).toBe('编辑服务商');
    expect(screen.getByText('内置')).toBeTruthy();
    expect((screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...') as HTMLInputElement).value).toBe('Z.ai (智谱)');
    expect((screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('内置服务商名称不可修改')).toBeTruthy();
    expect(screen.getByText('模型列表 (2)')).toBeTruthy();

    fireEvent.click(screen.getByText('恢复默认'));
    expect(props.onReset).toHaveBeenCalledWith('zhipu');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('编辑模式：修改 Base URL 保存 → onUpdate 收到 id + 全量更新', () => {
    const props = { ...baseProps(), editingProvider: BUILTIN_ZHIPU, onReset: vi.fn() };
    render(<ProviderEditorModal {...props} />);
    fill('https://api.example.com/v1', 'https://open.bigmodel.cn/api/new-path');
    fireEvent.click(screen.getByText('保存修改'));

    expect(props.onUpdate).toHaveBeenCalledTimes(1);
    expect(props.onUpdate).toHaveBeenCalledWith('zhipu', {
      label: 'Z.ai (智谱)',
      baseUrl: 'https://open.bigmodel.cn/api/new-path',
      authType: 'api-key',
      requiresApiKey: true,
      isLocal: false,
      models: ['glm-4-flash', 'glm-4-plus'],
    });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('isBuiltin 但未传 onReset → 不渲染恢复默认按钮', () => {
    const props = { ...baseProps(), editingProvider: BUILTIN_ZHIPU, onReset: undefined };
    render(<ProviderEditorModal {...props} />);
    expect(screen.queryByText('恢复默认')).toBeNull();
    // 保存按钮仍可用
    expect(screen.getByText('保存修改')).toBeTruthy();
  });

  it('认证方式下拉 → 切换无认证：requiresApiKey=false 且 isLocal 联动勾选；切回 bearer 后 isLocal 复位 false', () => {
    const props = baseProps();
    render(<ProviderEditorModal {...props} />);
    // 默认 Bearer Token
    expect(screen.getByText('Bearer Token')).toBeTruthy();

    fireEvent.click(screen.getByText('Bearer Token'));
    expect(screen.getByText('API Key Header')).toBeTruthy();
    expect(screen.getByText('无认证 (本地)')).toBeTruthy();

    fireEvent.click(screen.getByText('无认证 (本地)'));
    // 下拉关闭，选中项切换
    expect(screen.queryByText('API Key Header')).toBeNull();
    expect(screen.getByText('无认证 (本地)')).toBeTruthy();
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);

    // 回归（缺陷修复）：无认证 → 切回 bearer/api-key 时 isLocal 必须复位为 false，云端服务商不被误标本地
    fireEvent.click(screen.getByText('无认证 (本地)'));
    fireEvent.click(screen.getByText('Bearer Token'));
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByText('Bearer Token'));
    fireEvent.click(screen.getByText('API Key Header'));
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);

    // 再切回无认证完成保存（isLocal 重新联动为 true）
    fireEvent.click(screen.getByText('API Key Header'));
    fireEvent.click(screen.getByText('无认证 (本地)'));
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true);

    fill('例如: Claude API / 本地 vLLM...', 'Local Only');
    fill('https://api.example.com/v1', 'http://127.0.0.1:9000');
    fireEvent.click(screen.getByText('添加服务商'));
    expect(props.onSave).toHaveBeenCalledWith({
      label: 'Local Only',
      baseUrl: 'http://127.0.0.1:9000',
      authType: 'none',
      requiresApiKey: false,
      isLocal: true,
      models: [],
    });
  });

  it('模型列表：回车添加/去重/删除，ollama 空态文案不同', () => {
    const props = baseProps();
    const { rerender } = render(<ProviderEditorModal {...props} />);

    const input = screen.getByPlaceholderText('输入模型名称，回车添加...') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'glm-5' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText('模型列表 (1)')).toBeTruthy();
    expect(screen.getByText('glm-5')).toBeTruthy();
    // 输入已清空
    expect(input.value).toBe('');

    // 重复名被拒
    fireEvent.change(input, { target: { value: 'glm-5' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText('模型列表 (1)')).toBeTruthy();

    // 空名回车不添加
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText('模型列表 (1)')).toBeTruthy();

    // 删除模型（Trash2 按钮位于该行内）
    const row = screen.getByText('glm-5').closest('div') as HTMLElement;
    const removeBtn = row.querySelector('button') as HTMLButtonElement;
    fireEvent.click(removeBtn);
    expect(screen.queryByText('模型列表 (1)')).toBeNull();
    expect(screen.getByText('暂无模型，请添加')).toBeTruthy();

    // ollama 编辑模式的空态文案
    const ollamaProps = {
      ...baseProps(),
      editingProvider: {
        ...BUILTIN_ZHIPU,
        id: 'ollama',
        models: [],
      } as ModelProviderDef,
    };
    rerender(<ProviderEditorModal {...ollamaProps} />);
    expect(screen.getByText('Ollama 模型从本地自动检测')).toBeTruthy();
  });

  it('模型列表：「+」按钮添加路径 + 编辑自定义服务商预填', () => {
    const props = { ...baseProps(), editingProvider: CUSTOM_VLLM, onReset: undefined };
    const { container } = render(<ProviderEditorModal {...props} />);
    expect(container.querySelector('h3')?.textContent).toBe('编辑服务商');
    expect((screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...') as HTMLInputElement).value).toBe('本地 vLLM');
    expect(screen.getByText('模型列表 (1)')).toBeTruthy();
    expect(screen.getByText('qwen3-32b')).toBeTruthy();
    // 自定义服务商无「内置」徽标、无「恢复默认」
    expect(screen.queryByText('内置')).toBeNull();
    expect(screen.queryByText('恢复默认')).toBeNull();

    // 「+」按钮添加（位于添加输入框同一行）
    const input = screen.getByPlaceholderText('输入模型名称，回车添加...') as HTMLInputElement;
    const addBtn = input.parentElement!.querySelector('button') as HTMLButtonElement;
    // 空输入时添加按钮禁用
    expect(addBtn.disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'deepseek-v4' } });
    expect(addBtn.disabled).toBe(false);
    fireEvent.click(addBtn);
    expect(screen.getByText('模型列表 (2)')).toBeTruthy();
    expect(screen.getByText('deepseek-v4')).toBeTruthy();

    // 本地服务开关可手动切换
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    fireEvent.click(checkbox);
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);

    fireEvent.click(screen.getByText('保存修改'));
    expect(props.onUpdate).toHaveBeenCalledWith('custom-vllm', {
      label: '本地 vLLM',
      baseUrl: 'http://192.168.1.20:8000/v1',
      authType: 'none',
      requiresApiKey: false,
      isLocal: false,
      models: ['qwen3-32b', 'deepseek-v4'],
    });
  });

  it('关闭按钮 → resetForm + onClose；重新打开时表单按新 editingProvider 初始化', () => {
    const props = { ...baseProps(), editingProvider: BUILTIN_ZHIPU, onReset: vi.fn() };
    const { container, rerender } = render(<ProviderEditorModal {...props} />);
    expect((screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...') as HTMLInputElement).value).toBe('Z.ai (智谱)');

    // X 关闭按钮（位于 sticky header 内，标题之后的第一个按钮）
    const closeBtn = container.querySelector('div.sticky')!.querySelector('button') as HTMLButtonElement;
    fireEvent.click(closeBtn);
    expect(props.onClose).toHaveBeenCalledTimes(1);

    // 切换为新增模式重新打开 → 表单已重置为空
    const props2 = baseProps();
    rerender(<ProviderEditorModal {...props2} />);
    expect((screen.getByPlaceholderText('例如: Claude API / 本地 vLLM...') as HTMLInputElement).value).toBe('');
    expect(screen.getByText('暂无模型，请添加')).toBeTruthy();

    // 新 props 的遮罩点击 → onClose
    fireEvent.click(container.querySelector('div.fixed')!.firstElementChild as Element);
    expect(props2.onClose).toHaveBeenCalledTimes(1);
  });

  it('遮罩点击触发 onClose（父组件受控关闭）', () => {
    const props = baseProps();
    const { container } = render(<ProviderEditorModal {...props} />);
    const backdrop = container.querySelector('div.fixed')!.firstElementChild as Element;
    fireEvent.click(backdrop);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
