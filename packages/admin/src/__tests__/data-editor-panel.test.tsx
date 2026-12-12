/**
 * @file: data-editor-panel.test.tsx
 * @description: DataEditorPanel 深测 — db-queries(localStorage 真链路) CRUD/校验/排序/搜索/批量/重置 + 七个 store 驱动 Tab（实时节点/性能/操作/雷达/分布/日志/配置中心）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[data-editor-panel],[component],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { DataEditorPanel } from '../DataEditorPanel';
import {
  addDbModel, getActiveModels, resetDbAgents, resetDbModels, resetDbNodes,
} from '@yyc3-deepstack/core/db-queries';
import { useNodeSlice } from '@yyc3-deepstack/store/node-slice';
import { useMetricsSlice } from '@yyc3-deepstack/store/metrics-slice';
import { useAppSlice } from '@yyc3-deepstack/store/app-slice';
import { useLogSlice } from '@yyc3-deepstack/store/log-slice';

// ConfigExportCenter（ops 重依赖）打桩：DataEditorPanel 仅在 export Tab 挂载它
vi.mock('@yyc3/ops/config-export-center', () => ({
  ConfigExportCenter: () => <div data-testid="config-export-center-stub">配置导出中心</div>,
}));

const { toastMock } = vi.hoisted(() => ({
  toastMock: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: toastMock }));

const NODE_SEED = [
  { id: 'GPU-A100-01', status: 'active', gpu: 87, mem: 72, temp: 68, model: 'LLaMA-70B', tasks: 128 },
  { id: 'GPU-A100-02', status: 'active', gpu: 92, mem: 85, temp: 74, model: 'Qwen-72B', tasks: 156 },
] as const;

const OPS_SEED = [
  { id: 'OP-001', action: '模型部署', target: 'DeepSeek-V3 → GPU-A100-03', user: 'admin', time: '14:28:32', status: 'success' as const },
  { id: 'OP-002', action: '推理任务', target: 'Batch#2847 → LLaMA-70B', user: 'api_svc', time: '14:25:10', status: 'running' as const },
];

const LOG_SEED = [
  { id: 'log-001', timestamp: Date.now() - 120000, level: 'info' as const, source: 'GPU-A100-01', message: '推理任务完成 #12847' },
  { id: 'log-002', timestamp: Date.now() - 240000, level: 'error' as const, source: 'GPU-H100-01', message: '推理超时 task #12853' },
];

/** 行内操作按钮：models/nodes/agents 表非编辑态第 1 个为编辑、第 2 个为删除 */
function rowButtons(cellText: string): HTMLButtonElement[] {
  const row = screen.getByText(cellText).closest('tr')!;
  return Array.from(row.querySelectorAll('button'));
}

/** store Tab 卡片头部的「重置」按钮（避免误中页面头部同名按钮） */
function cardResetButton(headerPrefix: string): HTMLButtonElement {
  const p = screen.getByText((_, el) =>
    Boolean(el) && el!.tagName === 'P' && (el!.textContent ?? '').startsWith(headerPrefix),
  );
  return p.closest('div')!.parentElement!.querySelector('button') as HTMLButtonElement;
}

async function gotoTab(label: string) {
  fireEvent.click(screen.getByText(label));
}

beforeEach(() => {
  localStorage.clear();
  // db-queries localStorage 真链路：重置默认种子（顺带清理模块级内存缓存）
  resetDbModels();
  resetDbNodes();
  resetDbAgents();
  // zustand 单例重置（无内建 reset → setState 手动种子）
  useNodeSlice.setState({
    nodes: NODE_SEED.map((n) => ({ ...n })),
    lastSource: null,
    lastUpdateAt: null,
  });
  useMetricsSlice.setState({
    modelPerf: [
      { id: 'mp-1', model: 'LLaMA-70B', accuracy: 94.2, speed: 85, memory: 78, cost: 62 },
      { id: 'mp-2', model: 'Qwen-72B', accuracy: 92.8, speed: 88, memory: 72, cost: 68 },
    ],
    modelDist: [
      { id: 'md-1', name: 'LLaMA-70B', value: 35 },
      { id: 'md-2', name: 'Qwen-72B', value: 25 },
    ],
    radarData: [
      { id: 'rd-1', metric: 'inferenceSpeed', A: 92, B: 85 },
      { id: 'rd-2', metric: 'modelAccuracy', A: 88, B: 94 },
    ],
  });
  useAppSlice.setState({ recentOps: OPS_SEED.map((o) => ({ ...o })) });
  useLogSlice.setState({ logs: LOG_SEED.map((l) => ({ ...l })) });
  cleanup();
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('DataEditorPanel — models Tab（db-queries 真链路）', () => {
  it('默认渲染：标题/Tabs 计数徽标/5 行模型表/搜索框可见', async () => {
    render(<DataEditorPanel />);
    expect(screen.getByTestId('data-editor-panel').textContent).toContain('数据管理');
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    // 计数徽标：models 5 / nodes 5 / agents 5（default seeds）
    expect(screen.getByText('模型管理').textContent).toContain('5');
    expect(screen.getByText('节点管理').textContent).toContain('5');
    expect(screen.getByText('Agent 管理').textContent).toContain('5');
    // 未选行时批量栏不出现
    expect(screen.queryByText(/已选/)).toBeNull();
  });

  it('搜索：命中名称或提供商；无命中显示无匹配结果；重置 Tab 清空搜索', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    const input = screen.getByPlaceholderText('搜索...');
    fireEvent.change(input, { target: { value: 'qwen' } });
    expect(screen.getByText('Qwen-72B')).toBeTruthy();
    expect(screen.queryByText('LLaMA-70B')).toBeNull();
    // provider "Alibaba" 命中 Qwen-72B 行
    fireEvent.change(input, { target: { value: 'alibaba' } });
    expect(screen.getByText('Qwen-72B')).toBeTruthy();
    fireEvent.change(input, { target: { value: 'zzz-not-exist' } });
    expect(screen.getByText('无匹配结果')).toBeTruthy();
  });

  it('新增模型：必填校验（空名禁用）→ 填写后入库回显 + toast', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('新增'));
    expect(screen.getByText('新增模型')).toBeTruthy();
    const addBtn = screen.getByText('添加').closest('button')!;
    expect(addBtn.disabled).toBe(true);

    fireEvent.change(screen.getByPlaceholderText('模型名称 *'), { target: { value: '  Test-Model  ' } });
    expect(addBtn.disabled).toBe(false);
    fireEvent.change(screen.getByPlaceholderText('提供商'), { target: { value: 'Custom' } });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(screen.getByText('Test-Model')).toBeTruthy();
    });
    expect(toastMock.success).toHaveBeenCalledWith('模型已添加', expect.anything());
    // 表单收起，库内确有记录（trim 后入库）
    expect(screen.queryByText('新增模型')).toBeNull();
    await waitFor(async () => {
      const { data } = await getActiveModels();
      expect(data.some((m) => m.name === 'Test-Model')).toBe(true);
    });
  });

  it('编辑模型：非法名称报错不入库 → 合法值保存成功', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    const llamaRow = () => screen.getByText('LLaMA-70B').closest('tr')!;
    // 预填编辑态
    fireEvent.click(rowButtons('LLaMA-70B')[0]);
    const nameInput = screen.getByDisplayValue('LLaMA-70B') as HTMLInputElement;
    // 非法字符 < → modelName 校验失败，显示行内错误
    fireEvent.change(nameInput, { target: { value: 'bad<name' } });
    // 编辑态行内按钮：第 0 个保存 / 第 1 个取消
    const llamaRowEl = nameInput.closest('tr')!;
    fireEvent.click(llamaRowEl.querySelectorAll('button')[0]);
    expect(screen.getByText('模型名称包含非法字符')).toBeTruthy();
    // 取消编辑
    fireEvent.click(llamaRowEl.querySelectorAll('button')[1]);
    expect(screen.queryByText('模型名称包含非法字符')).toBeNull();
    expect(screen.getByText('LLaMA-70B')).toBeTruthy();

    // 合法编辑 → 保存
    fireEvent.click(rowButtons('Qwen-72B')[0]);
    const editInput = screen.getByDisplayValue('Qwen-72B');
    fireEvent.change(editInput, { target: { value: 'Qwen-72B-Edited' } });
    fireEvent.click(editInput.closest('tr')!.querySelectorAll('button')[0]);
    await waitFor(() => {
      expect(screen.getByText('Qwen-72B-Edited')).toBeTruthy();
    });
    expect(toastMock.success).toHaveBeenCalledWith('模型已更新', expect.anything());
  });

  it('删除模型：行按钮直接删除并回显', async () => {
    addDbModel({ name: 'To-Del', provider: 'X', tier: 'standby', avg_latency_ms: 10, throughput: 10, created_at: new Date().toISOString() });
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('To-Del')).toBeTruthy();
    });
    fireEvent.click(rowButtons('To-Del')[1]);
    await waitFor(() => {
      expect(screen.queryByText('To-Del')).toBeNull();
    });
    expect(toastMock.success).toHaveBeenCalledWith('模型已删除', expect.anything());
  });

  it('排序：名称升序/再点降序；数值列按数值排序', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    // 名称升序：Claude-3.5 在最前
    fireEvent.click(screen.getByText('名称'));
    let body = screen.getByText('LLaMA-70B').closest('tbody')!;
    expect((body.querySelector('tr td:nth-child(2)') as HTMLElement).textContent).toBe('Claude-3.5');
    // 再点降序：Mistral-7B 最后一个 → 反转后第一个是字母序最大（vendor OpenAI GPT-4o）
    fireEvent.click(screen.getByText('名称'));
    body = screen.getByText('LLaMA-70B').closest('tbody')!;
    const first = (body.querySelector('tr td:nth-child(2)') as HTMLElement).textContent;
    expect(['GPT-4o', 'Qwen-72B']).toContain(first);
    // 数值列吞吐量升序：Mistral-7B 1200 最大 → 降序第一；升序第一为 GPT-4o 620
    fireEvent.click(screen.getByText('吞吐量'));
    body = screen.getByText('LLaMA-70B').closest('tbody')!;
    expect((body.querySelector('tr td:nth-child(6)') as HTMLElement).textContent).toBe('620');
  });

  it('批量选择 + 批量删除：confirm 拒绝不动 / 允许后删除并清空选择', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    const checkboxOf = (name: string) =>
      screen.getByText(name).closest('tr')!.querySelector('input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(checkboxOf('LLaMA-70B'));
    fireEvent.click(checkboxOf('Qwen-72B'));
    expect(screen.getByText('已选 2 项')).toBeTruthy();

    // confirm=false → 不删
    fireEvent.click(screen.getByText('批量删除'));
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByText('LLaMA-70B')).toBeTruthy();

    // confirm=true → 删除 2 行并清空选择
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getByText('批量删除'));
    await waitFor(() => {
      expect(screen.queryByText('LLaMA-70B')).toBeNull();
    });
    expect(screen.queryByText('Qwen-72B')).toBeNull();
    expect(toastMock.success).toHaveBeenCalledWith('已批量删除 2 项', expect.anything());
    expect(screen.queryByText(/已选/)).toBeNull();
  });

  it('全选框：勾选 → 全行选中；再点 → 清空', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    const theadCheck = screen.getByText('名称').closest('tr')!.querySelector('input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(theadCheck);
    expect(screen.getByText('已选 5 项')).toBeTruthy();
    fireEvent.click(screen.getByText('取消选择'));
    expect(screen.queryByText(/已选/)).toBeNull();
  });

  it('重置按钮：confirm 拒绝不动；确认后恢复默认 5 条', async () => {
    addDbModel({ name: 'Extra', provider: 'X', tier: 'standby', avg_latency_ms: 1, throughput: 1, created_at: new Date().toISOString() });
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('Extra')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('重置'));
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByText('Extra')).toBeTruthy();

    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getByText('重置'));
    await waitFor(() => {
      expect(screen.queryByText('Extra')).toBeNull();
    });
    expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    expect(toastMock.info).toHaveBeenCalledWith('已恢复默认数据', expect.anything());
  });
});

describe('DataEditorPanel — nodes / agents Tab', () => {
  it('节点 Tab：新增节点（温度默认 40）→ 编辑状态与利用率 → 删除', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    await gotoTab('节点管理');
    expect(screen.getByText('GPU-A100-05').textContent).toBeTruthy();

    // 新增：hostname 必填
    fireEvent.click(screen.getByText('新增'));
    const addBtn = screen.getByText('添加').closest('button')!;
    expect(addBtn.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('主机名 *'), { target: { value: 'GPU-TEST-99' } });
    fireEvent.change(screen.getByPlaceholderText('GPU%'), { target: { value: '55' } });
    fireEvent.click(addBtn);
    await waitFor(() => {
      expect(screen.getByText('GPU-TEST-99')).toBeTruthy();
    });
    expect(toastMock.success).toHaveBeenCalledWith('节点已添加', expect.anything());

    // 编辑：改状态为 warning（先持行引用：进入编辑态后 hostname 变 input，getByText 不再命中）
    const nodeRow = screen.getByText('GPU-TEST-99').closest('tr')!;
    expect(nodeRow.textContent).toContain('40°C');
    fireEvent.click(nodeRow.querySelectorAll('button')[0]);
    const statusSelect = nodeRow.querySelector('select') as HTMLSelectElement;
    fireEvent.change(statusSelect, { target: { value: 'warning' } });
    fireEvent.click(nodeRow.querySelectorAll('button')[0]);
    await waitFor(() => {
      expect(toastMock.success).toHaveBeenCalledWith('节点已更新', expect.anything());
    });
    await waitFor(() => {
      expect(screen.getByText('GPU-TEST-99').closest('tr')!.textContent).toContain('warning');
    });

    // 删除
    fireEvent.click(rowButtons('GPU-TEST-99')[1]);
    await waitFor(() => {
      expect(screen.queryByText('GPU-TEST-99')).toBeNull();
    });
  });

  it('Agent Tab：新增 Agent（name_cn 缺省回退英文名）→ 编辑禁用 → 删除', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    await gotoTab('Agent 管理');
    expect(screen.getByText('CodeAssist')).toBeTruthy();
    expect(screen.getByText('SecurityGuard').closest('tr')!.textContent).toContain('禁用');

    fireEvent.click(screen.getByText('新增'));
    fireEvent.change(screen.getByPlaceholderText('英文名 *'), { target: { value: 'AgentX' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    await waitFor(() => {
      // name 与 name_cn 均回退为 AgentX → 行内出现两处
      expect(screen.getAllByText('AgentX').length).toBe(2);
    });
    expect(toastMock.success).toHaveBeenCalledWith('Agent 已添加', expect.anything());
    // 中文名缺省 → 回退英文名（行内 name 与 name_cn 同文本 → 用 getAllByText 取首行）
    const agentRow = screen.getAllByText('AgentX')[0].closest('tr')!;
    expect(agentRow.textContent).toContain('AgentX');

    // 编辑：切禁用
    fireEvent.click(agentRow.querySelectorAll('button')[0]);
    const select = agentRow.querySelector('select') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'false' } });
    fireEvent.click(agentRow.querySelectorAll('button')[0]);
    await waitFor(() => {
      expect(screen.getAllByText('AgentX')[0].closest('tr')!.textContent).toContain('禁用');
    });
    expect(toastMock.success).toHaveBeenCalledWith('Agent 已更新', expect.anything());

    fireEvent.click(screen.getAllByText('AgentX')[0].closest('tr')!.querySelectorAll('button')[1]);
    await waitFor(() => {
      expect(screen.queryByText('AgentX')).toBeNull();
    });
  });
});

describe('DataEditorPanel — store 驱动 Tab', () => {
  it('实时节点 Tab（node-slice）：新增/编辑/删除/重置，操作即时写回 zustand', () => {
    render(<DataEditorPanel />);
    gotoTab('实时节点');
    expect(screen.getByText('GPU-A100-01')).toBeTruthy();
    expect(screen.getByText('GPU-A100-02')).toBeTruthy();

    // 新增
    fireEvent.click(screen.getByText('新增'));
    const addBtn = screen.getByText('添加').closest('button')!;
    expect(addBtn.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('节点ID *'), { target: { value: 'GPU-NEW-01' } });
    fireEvent.click(addBtn);
    expect(screen.getByText('GPU-NEW-01')).toBeTruthy();
    expect(toastMock.success).toHaveBeenCalledWith('实时节点已添加', expect.anything());
    expect(useNodeSlice.getState().nodes.some((n) => n.id === 'GPU-NEW-01')).toBe(true);

    // 编辑：gpu 66
    const row = screen.getByText('GPU-NEW-01').closest('tr')!;
    fireEvent.click(row.querySelectorAll('button')[0]);
    const gpuInput = screen.getByText('GPU-NEW-01').closest('tr')!.querySelector('input') as HTMLInputElement;
    fireEvent.change(gpuInput, { target: { value: '66' } });
    fireEvent.click(screen.getByText('GPU-NEW-01').closest('tr')!.querySelectorAll('button')[0]);
    expect(useNodeSlice.getState().nodes.find((n) => n.id === 'GPU-NEW-01')!.gpu).toBe(66);

    // 删除
    fireEvent.click(screen.getByText('GPU-NEW-01').closest('tr')!.querySelectorAll('button')[1]);
    expect(useNodeSlice.getState().nodes.some((n) => n.id === 'GPU-NEW-01')).toBe(false);
    expect(toastMock.success).toHaveBeenCalledWith('已删除', expect.anything());

    // 重置 → toast（store 重置为 seed）
    fireEvent.click(cardResetButton('Dashboard 实时节点'));
    expect(toastMock.info).toHaveBeenCalledWith('已恢复默认');
    expect(useNodeSlice.getState().nodes.some((n) => n.id === 'GPU-A100-01')).toBe(true);
  });

  it('模型性能 Tab（metrics-slice）：编辑 accuracy/save + 删除 + 清空', () => {
    render(<DataEditorPanel />);
    gotoTab('模型性能');
    expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    expect(screen.getByText('94.2')).toBeTruthy();

    // 编辑 accuracy → 97.5
    fireEvent.click(screen.getByText('94.2').closest('tr')!.querySelectorAll('button')[0]);
    const accInput = screen.getByDisplayValue('94.2');
    fireEvent.change(accInput, { target: { value: '97.5' } });
    fireEvent.click(screen.getByDisplayValue('97.5').closest('tr')!.querySelectorAll('button')[0]);
    expect(toastMock.success).toHaveBeenCalledWith('已更新', expect.anything());
    expect(useMetricsSlice.getState().modelPerf.find((m) => m.id === 'mp-1')!.accuracy).toBe(97.5);

    // 删除 mp-2
    fireEvent.click(screen.getByText('Qwen-72B').closest('tr')!.querySelectorAll('button')[1]);
    expect(useMetricsSlice.getState().modelPerf).toHaveLength(1);

    // 回归（2026-12-12 覆盖率战役缺陷 #5）：原按钮文案「重置」+ toast「已恢复默认」但实际
    // setModelPerf([]) 清空 — 文案已改为「清空/已清空」，行为不变（metrics-slice 无按分区恢复默认 action）
    fireEvent.click(cardResetButton('Dashboard 模型性能对比'));
    expect(toastMock.info).toHaveBeenCalledWith('已清空');
    expect(useMetricsSlice.getState().modelPerf).toHaveLength(0);
    expect(screen.getByText('暂无数据')).toBeTruthy();
  });

  it('操作记录 Tab（app-slice）：新增 op；删除按钮真实移除对应条目', () => {
    // 回归（2026-12-12 覆盖率战役缺陷 #1）：RecentOpsTab.del 原为假删除（`void 0` 只弹 toast），
    // 现接入 app-slice.removeRecentOp(id) — 点击后记录从 store 与界面真实移除。
    render(<DataEditorPanel />);
    gotoTab('操作记录');
    expect(screen.getByText('模型部署')).toBeTruthy();

    // 新增
    fireEvent.click(screen.getByText('新增'));
    fireEvent.change(screen.getByPlaceholderText('操作类型 *'), { target: { value: '缓存清理' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    expect(screen.getByText('缓存清理')).toBeTruthy();
    expect(useAppSlice.getState().recentOps[0].action).toBe('缓存清理');
    // 缺省用户 admin
    expect(useAppSlice.getState().recentOps[0].user).toBe('admin');

    // 删除按钮：真实移除（store 条目消失 + 行消失），其余记录不受影响
    fireEvent.click(screen.getByText('缓存清理').closest('tr')!.querySelectorAll('button')[1]);
    expect(toastMock.success).toHaveBeenCalledWith('已删除', expect.anything());
    expect(useAppSlice.getState().recentOps.some((o) => o.action === '缓存清理')).toBe(false);
    expect(useAppSlice.getState().recentOps.some((o) => o.action === '模型部署')).toBe(true);
    expect(screen.queryByText('缓存清理')).toBeNull();
  });

  it('雷达数据 Tab：新增指标（缺省 A=80/B=75）+ 差值符号展示', () => {
    render(<DataEditorPanel />);
    gotoTab('雷达数据');
    // inferenceSpeed A=92 B=85 → +7
    expect(screen.getByText('+7')).toBeTruthy();
    // modelAccuracy A=88 B=94 → -6
    expect(screen.getByText('-6')).toBeTruthy();

    fireEvent.click(screen.getByText('新增'));
    fireEvent.change(screen.getByPlaceholderText('指标名称 (英文) *'), { target: { value: 'newMetric' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    expect(useMetricsSlice.getState().radarData.some((r) => r.metric === 'newMetric')).toBe(true);
    const added = useMetricsSlice.getState().radarData.find((r) => r.metric === 'newMetric')!;
    expect(added.A).toBe(80);
    expect(added.B).toBe(75);
    expect(screen.getByText('+5')).toBeTruthy();
  });

  it('模型分布 Tab：总计徽标 + 占比% + 数值编辑', () => {
    render(<DataEditorPanel />);
    gotoTab('模型分布');
    // 35+25=60；占比 35/60=58.3%、25/60=41.7%
    expect(screen.getByText('总计: 60')).toBeTruthy();
    expect(screen.getByText('58.3%')).toBeTruthy();
    expect(screen.getByText('41.7%')).toBeTruthy();

    // 编辑 value → md-1 40
    fireEvent.click(screen.getByText('35').closest('tr')!.querySelectorAll('button')[0]);
    const valInput = screen.getByDisplayValue('35');
    fireEvent.change(valInput, { target: { value: '40' } });
    fireEvent.click(screen.getByDisplayValue('40').closest('tr')!.querySelectorAll('button')[0]);
    expect(useMetricsSlice.getState().modelDist.find((m) => m.id === 'md-1')!.value).toBe(40);
    expect(screen.getByText('总计: 65')).toBeTruthy();
  });

  it('日志管理 Tab（log-slice）：计数徽标/级别徽标/新增/删除/清空', () => {
    render(<DataEditorPanel />);
    gotoTab('日志管理');
    expect(screen.getByText('2 条')).toBeTruthy();
    // 级别大写徽标
    expect(screen.getByText('INFO')).toBeTruthy();
    expect(screen.getByText('ERROR')).toBeTruthy();

    // 新增（缺省 level info）
    fireEvent.click(screen.getByText('新增'));
    const addBtn = screen.getByText('添加').closest('button')!;
    expect(addBtn.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('日志内容 *'), { target: { value: '测试日志' } });
    fireEvent.click(addBtn);
    expect(useLogSlice.getState().logs).toHaveLength(3);
    expect(useLogSlice.getState().logs[2].level).toBe('info');
    expect(screen.getByText('3 条')).toBeTruthy();

    // 删除第 1 条
    fireEvent.click(screen.getByText('推理任务完成 #12847').closest('tr')!.querySelectorAll('button')[1]);
    expect(useLogSlice.getState().logs.some((l) => l.message === '推理任务完成 #12847')).toBe(false);

    // 重置 → clearLogs
    fireEvent.click(cardResetButton('Dashboard 日志数据'));
    expect(useLogSlice.getState().logs).toHaveLength(0);
    expect(screen.getByText('0 条')).toBeTruthy();
    expect(toastMock.info).toHaveBeenCalledWith('日志已清空');
  });

  it('配置中心 Tab：渲染 ops ConfigExportCenter 且隐藏 CRUD 工具', () => {
    render(<DataEditorPanel />);
    gotoTab('配置中心');
    expect(screen.getByTestId('config-export-center-stub')).toBeTruthy();
    expect(screen.queryByText('新增')).toBeNull();
    expect(screen.queryByPlaceholderText('搜索...')).toBeNull();
    expect(screen.queryByText('重置')).toBeNull();
  });

  it('切换 Tab 重置编辑态/搜索/选择/排序', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    fireEvent.change(screen.getByPlaceholderText('搜索...'), { target: { value: 'qwen' } });
    expect(screen.queryByText('LLaMA-70B')).toBeNull();
    await gotoTab('节点管理');
    await gotoTab('模型管理');
    // 搜索词被清空 → 全部行恢复
    expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    expect(screen.getByText('Qwen-72B')).toBeTruthy();
  });
});
