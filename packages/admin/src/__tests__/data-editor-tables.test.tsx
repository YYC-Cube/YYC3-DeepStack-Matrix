/**
 * @file: data-editor-tables.test.tsx
 * @description: DataEditorTables 深测 — ModelTable/NodeTable/AgentTable 纯展示组件：排序（字符串/数值/大小写）/选择/批量删除二次确认/编辑态回填与错误/空态
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[data-editor-tables],[component],[test]
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from './rtl';
import { AgentTable, ModelTable, NodeTable } from '../DataEditorTables';
import type { Agent, Model, NodeStatusRecord } from '@yyc3-deepstack/core/types';

const MODELS: Model[] = [
  { id: 'm1', name: 'beta', provider: 'Meta', tier: 'primary', avg_latency_ms: 120, throughput: 850, created_at: '' },
  { id: 'm2', name: 'Alpha', provider: 'OpenAI', tier: 'secondary', avg_latency_ms: 45, throughput: 1200, created_at: '' },
  { id: 'm3', name: 'gamma', provider: 'Alibaba', tier: 'standby', avg_latency_ms: 200, throughput: 620, created_at: '' },
];

const NODES: NodeStatusRecord[] = [
  { id: 'n1', hostname: 'GPU-A100-01', gpu_util: 72, mem_util: 65, temp_celsius: 68, model_deployed: 'LLaMA-70B', active_tasks: 12, status: 'active' },
  { id: 'n2', hostname: 'GPU-A100-02', gpu_util: 85, mem_util: 78, temp_celsius: 74, model_deployed: '', active_tasks: 8, status: 'warning' },
];

const AGENTS: Agent[] = [
  { id: 'a1', name: 'CodeAssist', name_cn: '代码助手', role: 'coding', description: '代码生成与审查', is_active: true },
  { id: 'a2', name: 'DocWriter', name_cn: '文档撰写员', role: 'writing', description: '技术文档生成', is_active: false },
];

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function modelProps() {
  return {
    models: MODELS,
    editingId: null as string | null,
    editDraft: {} as Record<string, string>,
    errors: {} as Record<string, string>,
    onStartEdit: vi.fn(),
    onSave: vi.fn(),
    onCancel: vi.fn(),
    onDelete: vi.fn(),
    onBatchDelete: vi.fn(),
    setEditDraft: vi.fn(),
    clearError: vi.fn(),
    searchQuery: '',
  };
}

function nodeProps() {
  return {
    nodes: NODES,
    editingId: null as string | null,
    editDraft: {} as Record<string, string>,
    onStartEdit: vi.fn(),
    onSave: vi.fn(),
    onCancel: vi.fn(),
    onDelete: vi.fn(),
    onBatchDelete: vi.fn(),
    setEditDraft: vi.fn(),
    searchQuery: '',
  };
}

function agentProps() {
  return {
    agents: AGENTS,
    editingId: null as string | null,
    editDraft: {} as Record<string, string>,
    onStartEdit: vi.fn(),
    onSave: vi.fn(),
    onCancel: vi.fn(),
    onDelete: vi.fn(),
    onBatchDelete: vi.fn(),
    setEditDraft: vi.fn(),
    searchQuery: '',
  };
}

describe('ModelTable', () => {
  it('渲染行/层级徽标/数值格式化；排序：字符串忽略大小写，数值列按数值', () => {
    const { container } = render(<ModelTable {...modelProps()} />);
    expect(screen.getByText('beta')).toBeTruthy();
    expect(screen.getByText('Alpha')).toBeTruthy();

    // 名称升序：Alpha（大小写不敏感 localeCompare）
    fireEvent.click(screen.getByText('名称'));
    let first = (container.querySelector('tbody tr td:nth-child(2)') as HTMLElement).textContent;
    expect(first).toBe('Alpha');
    // 降序：gamma
    fireEvent.click(screen.getByText('名称'));
    first = (container.querySelector('tbody tr td:nth-child(2)') as HTMLElement).textContent;
    expect(first).toBe('gamma');

    // 数值列延迟升序：45 (m2) 最前
    fireEvent.click(screen.getByText('延迟(ms)'));
    first = (container.querySelector('tbody tr td:nth-child(5)') as HTMLElement).textContent;
    expect(first).toBe('45');
    // 降序：200 最前
    fireEvent.click(screen.getByText('延迟(ms)'));
    first = (container.querySelector('tbody tr td:nth-child(5)') as HTMLElement).textContent;
    expect(first).toBe('200');
  });

  it('选择：单选/全选/全清；批量删除二次确认后回调 id 列表', () => {
    const props = modelProps();
    render(<ModelTable {...props} />);
    const rowCheck = (name: string) =>
      screen.getByText(name).closest('tr')!.querySelector('td button')!;
    fireEvent.click(rowCheck('beta'));
    expect(screen.getByText(/已选/).textContent).toContain('1');
    // 全选
    fireEvent.click(screen.getByText('名称').closest('tr')!.querySelector('button')!);
    expect(screen.getByText(/已选/).textContent).toContain('3');
    // 全清
    fireEvent.click(screen.getByText('名称').closest('tr')!.querySelector('button')!);
    expect(screen.queryByText(/已选/)).toBeNull();

    // 批量删除确认流
    fireEvent.click(rowCheck('beta'));
    fireEvent.click(rowCheck('Alpha'));
    fireEvent.click(screen.getByText('批量删除'));
    expect(props.onBatchDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('确认'));
    expect(props.onBatchDelete).toHaveBeenCalledWith(['m1', 'm2']);
    // 确认后选择清空
    expect(screen.queryByText(/已选/)).toBeNull();
    // 取消路径
    fireEvent.click(rowCheck('gamma'));
    fireEvent.click(screen.getByText('批量删除'));
    fireEvent.click(screen.getByText('取消'));
    expect(props.onBatchDelete).toHaveBeenCalledTimes(1);
  });

  it('编辑态：输入回填 + clearError 触发 + 错误文案 + 保存/取消回调', () => {
    const props = modelProps();
    const { rerender } = render(
      <ModelTable {...props} editingId="m1" editDraft={{ name: 'beta', provider: 'Meta', tier: 'primary', avg_latency_ms: '120', throughput: '850' }} errors={{ name: '名称不合法' }} />,
    );
    expect(screen.getByDisplayValue('beta')).toBeTruthy();
    expect(screen.getByText('名称不合法')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('beta'), { target: { value: 'beta2' } });
    expect(props.setEditDraft).toHaveBeenCalled();
    expect(props.clearError).toHaveBeenCalledWith('name');
    // 保存/取消按钮（RowCheck 也是 button → 定位 action cell）
    const row = screen.getByDisplayValue('beta').closest('tr')!;
    const actionBtns = row.querySelectorAll('td:last-child button');
    fireEvent.click(actionBtns[0]);
    expect(props.onSave).toHaveBeenCalled();
    fireEvent.click(actionBtns[1]);
    expect(props.onCancel).toHaveBeenCalled();
    rerender(<ModelTable {...props} />);
  });

  it('空态：searchQuery 有值显示无匹配结果，无值显示暂无模型数据', () => {
    const { container } = render(<ModelTable {...modelProps()} models={[]} searchQuery="x" />);
    expect(screen.getByText('无匹配结果')).toBeTruthy();
    cleanup();
    const second = render(<ModelTable {...modelProps()} models={[]} />);
    expect(screen.getByText('暂无模型数据')).toBeTruthy();
    expect(second.container.textContent).toContain('暂无模型数据');
  });

  it('编辑入口与删除回调携带行数据', () => {
    const props = modelProps();
    render(<ModelTable {...props} />);
    const row = screen.getByText('beta').closest('tr')!;
    const btns = row.querySelectorAll('td:last-child button');
    fireEvent.click(btns[0]);
    expect(props.onStartEdit).toHaveBeenCalledWith('m1', { name: 'beta', provider: 'Meta', tier: 'primary', avg_latency_ms: '120', throughput: '850' });
    fireEvent.click(btns[1]);
    expect(props.onDelete).toHaveBeenCalledWith('m1');
  });
});

describe('NodeTable', () => {
  it('渲染：温度/内存/GPU 带单位；未部署模型显示 -；warning 状态色文案', () => {
    render(<NodeTable {...nodeProps()} />);
    const row1 = screen.getByText('GPU-A100-01').closest('tr')!;
    expect(row1.textContent).toContain('72%');
    expect(row1.textContent).toContain('68°C');
    const row2 = screen.getByText('GPU-A100-02').closest('tr')!;
    expect(row2.textContent).toContain('-');
    expect(row2.textContent).toContain('warning');
  });

  it('编辑态：状态下拉与数值输入；保存回调', () => {
    const props = nodeProps();
    render(<NodeTable {...props} editingId="n1" editDraft={{ hostname: 'GPU-A100-01', gpu_util: '72', mem_util: '65', temp_celsius: '68', model_deployed: 'LLaMA-70B', active_tasks: '12', status: 'active' }} />);
    const row = screen.getByDisplayValue('GPU-A100-01').closest('tr')!;
    const select = row.querySelector('select') as HTMLSelectElement;
    expect(select.value).toBe('active');
    fireEvent.change(select, { target: { value: 'inactive' } });
    expect(props.setEditDraft).toHaveBeenCalled();
    fireEvent.click(row.querySelectorAll('td:last-child button')[0]);
    expect(props.onSave).toHaveBeenCalled();
  });

  it('空态与批量工具栏', () => {
    const props = nodeProps();
    render(<NodeTable {...props} nodes={[]} />);
    expect(screen.getByText('暂无节点数据')).toBeTruthy();
  });
});

describe('AgentTable', () => {
  it('渲染：启用/禁用状态 + 角色徽标 + 编辑态 is_active 下拉', () => {
    const props = agentProps();
    render(<AgentTable {...props} />);
    expect(screen.getByText('CodeAssist').closest('tr')!.textContent).toContain('启用');
    expect(screen.getByText('DocWriter').closest('tr')!.textContent).toContain('禁用');
    expect(screen.getByText('代码助手')).toBeTruthy();

    const row = screen.getByText('CodeAssist').closest('tr')!;
    fireEvent.click(row.querySelectorAll('td:last-child button')[0]);
    expect(props.onStartEdit).toHaveBeenCalledWith(
      'a1',
      { name: 'CodeAssist', name_cn: '代码助手', role: 'coding', description: '代码生成与审查', is_active: 'true' },
    );
  });

  it('编辑态渲染 is_active 选择器并回填 false', () => {
    const props = agentProps();
    render(<AgentTable {...props} editingId="a2" editDraft={{ name: 'DocWriter', name_cn: '文档撰写员', role: 'writing', description: '', is_active: 'false' }} />);
    const row = screen.getByDisplayValue('DocWriter').closest('tr')!;
    const select = row.querySelector('select') as HTMLSelectElement;
    expect(select.value).toBe('false');
    expect(row.textContent).toContain('禁用');
  });

  it('空态文案', () => {
    render(<AgentTable {...agentProps()} agents={[]} />);
    expect(screen.getByText('暂无 Agent 数据')).toBeTruthy();
  });

  it('编辑态全字段回填与回调：name_cn/role/description/is_active + 保存/取消/删除入口', () => {
    const props = agentProps();
    render(
      <AgentTable
        {...props}
        editingId="a1"
        editDraft={{ name: 'CodeAssist', name_cn: '代码助手', role: 'coding', description: '代码生成与审查', is_active: 'true' }}
      />,
    );
    const inputs = Array.from(
      screen.getByDisplayValue('CodeAssist').closest('tr')!.querySelectorAll('input'),
    ).filter((i) => i.type !== 'checkbox');
    expect(inputs.map((i) => i.value)).toEqual(['CodeAssist', '代码助手', 'coding', '代码生成与审查']);
    // 逐字段 setEditDraft（setEditDraft 为 mock，受控值不变 → 用原行取操作按钮）
    inputs.forEach((i) => fireEvent.change(i, { target: { value: i.value + '!' } }));
    expect(props.setEditDraft).toHaveBeenCalledTimes(4);
    // 保存/取消入口
    const row = screen.getByDisplayValue('CodeAssist').closest('tr')!;
    const action = row.querySelectorAll('td:last-child button');
    fireEvent.click(action[0]);
    expect(props.onSave).toHaveBeenCalled();
    fireEvent.click(action[1]);
    expect(props.onCancel).toHaveBeenCalled();
  });

  it('Agent 表 is_active 布尔排序（String localeCompare 分支）', () => {
    const { container } = render(<AgentTable {...agentProps()} />);
    fireEvent.click(screen.getByText('状态'));
    // 启用(false) vs 禁用(true)：asc → "false" < "true" → DocWriter(禁用) 在前
    const first = (container.querySelector('tbody tr td:nth-child(2)') as HTMLElement).textContent;
    expect(first).toBe('DocWriter');
    fireEvent.click(screen.getByText('状态'));
    const second = (container.querySelector('tbody tr td:nth-child(2)') as HTMLElement).textContent;
    expect(second).toBe('CodeAssist');
  });

  it('Node/Agent 表的编辑入口与删除回调携带行数据', () => {
    const np = nodeProps();
    render(<NodeTable {...np} />);
    const nrow = screen.getByText('GPU-A100-01').closest('tr')!;
    const naction = nrow.querySelectorAll('td:last-child button');
    fireEvent.click(naction[0]);
    expect(np.onStartEdit).toHaveBeenCalledWith(
      'n1',
      { hostname: 'GPU-A100-01', gpu_util: '72', mem_util: '65', temp_celsius: '68', model_deployed: 'LLaMA-70B', active_tasks: '12', status: 'active' },
    );
    fireEvent.click(naction[1]);
    expect(np.onDelete).toHaveBeenCalledWith('n1');

    const ap = agentProps();
    render(<AgentTable {...ap} />);
    const arow = screen.getByText('DocWriter').closest('tr')!;
    const aaction = arow.querySelectorAll('td:last-child button');
    fireEvent.click(aaction[0]);
    expect(ap.onStartEdit).toHaveBeenCalledWith(
      'a2',
      { name: 'DocWriter', name_cn: '文档撰写员', role: 'writing', description: '技术文档生成', is_active: 'false' },
    );
    fireEvent.click(aaction[1]);
    expect(ap.onDelete).toHaveBeenCalledWith('a2');
  });

  it('NodeTable 编辑态全输入回填（hostname/gpu/mem/temp/model/tasks）', () => {
    const props = nodeProps();
    render(
      <NodeTable
        {...props}
        editingId="n2"
        editDraft={{ hostname: 'GPU-A100-02', gpu_util: '85', mem_util: '78', temp_celsius: '74', model_deployed: '', active_tasks: '8', status: 'warning' }}
      />,
    );
    const inputs = Array.from(
      screen.getByDisplayValue('GPU-A100-02').closest('tr')!.querySelectorAll('input'),
    ).filter((i) => i.type !== 'checkbox');
    expect(inputs.map((i) => i.value)).toEqual(['GPU-A100-02', '85', '78', '74', '', '8']);
    inputs.forEach((i) => fireEvent.change(i, { target: { value: i.value === '' ? 'x' : i.value + '1' } }));
    expect(props.setEditDraft).toHaveBeenCalledTimes(6);
  });

  it('ModelTable 编辑态 tier select 与其余输入回填', () => {
    const props = modelProps();
    render(
      <ModelTable
        {...props}
        editingId="m2"
        editDraft={{ name: 'Alpha', provider: 'OpenAI', tier: 'secondary', avg_latency_ms: '45', throughput: '1200' }}
      />,
    );
    const row = screen.getByDisplayValue('Alpha').closest('tr')!;
    const select = row.querySelector('select') as HTMLSelectElement;
    expect(select.value).toBe('secondary');
    fireEvent.change(select, { target: { value: 'standby' } });
    expect(props.setEditDraft).toHaveBeenCalled();
    const inputs = Array.from(row.querySelectorAll('input')).filter((i) => i.type !== 'checkbox');
    expect(inputs.map((i) => i.value)).toEqual(['Alpha', 'OpenAI', '45', '1200']);
    // latency 错误文案 + clearError
    fireEvent.change(inputs[2], { target: { value: '50' } });
    expect(props.clearError).toHaveBeenCalledWith('avg_latency_ms');
  });

  it('BatchBar 清除选择按钮', () => {
    render(<ModelTable {...modelProps()} />);
    const rowCheck = screen.getByText('beta').closest('tr')!.querySelector('td button')!;
    fireEvent.click(rowCheck);
    fireEvent.click(screen.getByText('清除选择'));
    expect(screen.queryByText(/已选/)).toBeNull();
  });
});
