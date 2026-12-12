/**
 * @file: data-editor-tabs-walkthrough.test.tsx
 * @description: DataEditorPanel 七 Tab 补充走查 — 每个 store Tab 的完整编辑闭环（表单全部输入/行内全字段编辑/保存/搜索/删除/重置），覆盖编辑态闭包分支
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[data-editor-panel],[component],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { DataEditorPanel } from '../DataEditorPanel';
import { useNodeSlice } from '@yyc3-deepstack/store/node-slice';
import { useMetricsSlice } from '@yyc3-deepstack/store/metrics-slice';
import { useAppSlice } from '@yyc3-deepstack/store/app-slice';
import { useLogSlice } from '@yyc3-deepstack/store/log-slice';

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
];

const LOG_SEED = [
  { id: 'log-001', timestamp: Date.now() - 120000, level: 'info' as const, source: 'GPU-A100-01', message: '推理任务完成 #12847' },
];

beforeEach(() => {
  localStorage.clear();
  useNodeSlice.setState({ nodes: NODE_SEED.map((n) => ({ ...n })), lastSource: null, lastUpdateAt: null });
  useMetricsSlice.setState({
    modelPerf: [{ id: 'mp-1', model: 'LLaMA-70B', accuracy: 94.2, speed: 85, memory: 78, cost: 62 }],
    modelDist: [{ id: 'md-1', name: 'LLaMA-70B', value: 35 }],
    radarData: [{ id: 'rd-1', metric: 'inferenceSpeed', A: 92, B: 85 }],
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

function gotoTab(label: string) {
  fireEvent.click(screen.getByText(label));
}

/** 编辑当前行（click 编辑按钮）并逐个输入字段后保存 */
function editRowAndSave(cellText: string, fields: Array<[string, string]>) {
  const row = screen.getByText(cellText).closest('tr')!;
  fireEvent.click(row.querySelectorAll('button')[0]);
  for (const [placeholder, value] of fields) {
    const input = row.querySelector(`input[placeholder="${placeholder}"]`) as HTMLInputElement
      ?? row.querySelector('input');
    fireEvent.change(input, { target: { value } });
  }
  fireEvent.click(row.querySelectorAll('button')[0]);
}

describe('DataEditorPanel — store Tab 编辑闭环走查', () => {
  it('节点 Tab：表单全字段 + 行内全字段编辑保存 + 搜索过滤', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });
    gotoTab('节点管理');

    // 新增表单：全字段输入（mem/temp/model/tasks/status select）
    fireEvent.click(screen.getByText('新增'));
    fireEvent.change(screen.getByPlaceholderText('主机名 *'), { target: { value: 'GPU-FULL-01' } });
    fireEvent.change(screen.getByPlaceholderText('GPU%'), { target: { value: '70' } });
    fireEvent.change(screen.getByPlaceholderText('内存%'), { target: { value: '60' } });
    fireEvent.change(screen.getByPlaceholderText('温度°C'), { target: { value: '55' } });
    fireEvent.change(screen.getByPlaceholderText('部署模型'), { target: { value: 'GLM-4' } });
    fireEvent.change(screen.getByPlaceholderText('任务数'), { target: { value: '7' } });
    // 状态 select（新增表单内）
    const statusSelect = screen.getByText('新增节点').closest('div')!.querySelector('select')!;
    fireEvent.change(statusSelect, { target: { value: 'warning' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    await waitFor(() => {
      expect(screen.getByText('GPU-FULL-01')).toBeTruthy();
    });
    const added = useNodeSlice.getState().nodes.find((n) => n.id === 'GPU-FULL-01')!;
    // nodes Tab 数据源是 db-queries（localStorage），断言 UI 回显即可
    expect(screen.getByText('GPU-FULL-01').closest('tr')!.textContent).toContain('55°C');

    // 行内全字段编辑：gpu/mem/temp/model/tasks + status select → 保存
    const row = screen.getByText('GPU-FULL-01').closest('tr')!;
    fireEvent.click(row.querySelectorAll('button')[0]);
    // 编辑态文本输入：[hostname, gpu, mem, temp, model, tasks]（hostname 保持不变）
    const inputs = Array.from(row.querySelectorAll('input')).filter((i) => i.type !== 'checkbox');
    fireEvent.change(inputs[1], { target: { value: '99' } }); // gpu
    fireEvent.change(inputs[2], { target: { value: '88' } }); // mem
    fireEvent.change(inputs[3], { target: { value: '77' } }); // temp
    fireEvent.change(inputs[4], { target: { value: 'DeepSeek-V3' } }); // model
    fireEvent.change(inputs[5], { target: { value: '3' } }); // tasks
    fireEvent.change(row.querySelector('select')!, { target: { value: 'active' } });
    fireEvent.click(row.querySelectorAll('button')[0]);
    await waitFor(() => {
      expect(screen.getByText('GPU-FULL-01').closest('tr')!.textContent).toContain('99%');
    });
    expect(toastMock.success).toHaveBeenCalledWith('节点已更新', expect.anything());

    // 搜索过滤（id/model 命中）
    fireEvent.change(screen.getByPlaceholderText('搜索...'), { target: { value: 'deepseek' } });
    expect(screen.getByText('GPU-FULL-01')).toBeTruthy();
    expect(screen.queryByText('GPU-A100-01')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('搜索...'), { target: { value: 'zzz' } });
    expect(screen.getByText('无匹配结果')).toBeTruthy();
  });

  it('模型性能 Tab：表单全字段 + 行内编辑（speed/memory/cost）+ 搜索', () => {
    render(<DataEditorPanel />);
    gotoTab('模型性能');

    fireEvent.click(screen.getByText('新增'));
    fireEvent.change(screen.getByPlaceholderText('模型名称 *'), { target: { value: 'GLM-4.7' } });
    fireEvent.change(screen.getByPlaceholderText('准确率'), { target: { value: '96.5' } });
    fireEvent.change(screen.getByPlaceholderText('速度'), { target: { value: '90' } });
    fireEvent.change(screen.getByPlaceholderText('内存'), { target: { value: '70' } });
    fireEvent.change(screen.getByPlaceholderText('成本'), { target: { value: '55' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    expect(useMetricsSlice.getState().modelPerf.find((m) => m.model === 'GLM-4.7')).toMatchObject({
      accuracy: 96.5, speed: 90, memory: 70, cost: 55,
    });

    // 行内编辑 speed/memory/cost
    const row = screen.getByText('GLM-4.7').closest('tr')!;
    fireEvent.click(row.querySelectorAll('button')[0]);
    const inputs = row.querySelectorAll('input');
    fireEvent.change(inputs[0], { target: { value: 'GLM-4.7-Edited' } });
    fireEvent.change(inputs[1], { target: { value: '97' } });
    fireEvent.change(inputs[2], { target: { value: '91' } });
    fireEvent.change(inputs[3], { target: { value: '71' } });
    fireEvent.change(inputs[4], { target: { value: '56' } });
    fireEvent.click(row.querySelectorAll('button')[0]);
    expect(useMetricsSlice.getState().modelPerf.find((m) => m.model === 'GLM-4.7-Edited')).toMatchObject({
      accuracy: 97, speed: 91, memory: 71, cost: 56,
    });

    // 搜索（model 命中）+ 删除 + 空态
    fireEvent.change(screen.getByPlaceholderText('搜索...'), { target: { value: 'glm' } });
    fireEvent.click(screen.getByText('GLM-4.7-Edited').closest('tr')!.querySelectorAll('button')[1]);
    expect(screen.getByText('暂无数据')).toBeTruthy();
  });

  it('操作记录 Tab：表单（target/user/status）+ 行内全字段编辑 + 搜索', () => {
    render(<DataEditorPanel />);
    gotoTab('操作记录');

    fireEvent.click(screen.getByText('新增'));
    fireEvent.change(screen.getByPlaceholderText('操作类型 *'), { target: { value: '节点扩容' } });
    fireEvent.change(screen.getByPlaceholderText('目标'), { target: { value: 'GPU-H100 加入' } });
    fireEvent.change(screen.getByPlaceholderText('用户'), { target: { value: 'ops_bot' } });
    // 状态 select（表单网格内唯一下拉）
    const statusSelect = document.querySelector('select')!;
    fireEvent.change(statusSelect, { target: { value: 'running' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    const added = useAppSlice.getState().recentOps.find((o) => o.action === '节点扩容')!;
    expect(added).toMatchObject({ target: 'GPU-H100 加入', user: 'ops_bot', status: 'running' });
    // time 为新增时的本地时间字符串
    expect(added.time).toBeTruthy();

    // 行内全字段编辑 → 保存（updateRecentOp 原位替换）
    // 回归（2026-12-12 覆盖率战役缺陷 #2）：原 save 用 addRecentOp({ id: editingId, ... }) 前插，
    // 编辑保存产生同 id 重复记录（React key 冲突 + 数据翻倍）；现按 id 原位替换，条数不变
    const row = screen.getByText('节点扩容').closest('tr')!;
    fireEvent.click(row.querySelectorAll('button')[0]);
    const inputs = row.querySelectorAll('input');
    fireEvent.change(inputs[0], { target: { value: '节点缩容' } });
    fireEvent.change(inputs[1], { target: { value: 'GPU-A100-05 下线' } });
    fireEvent.change(inputs[2], { target: { value: 'admin2' } });
    fireEvent.change(inputs[3], { target: { value: '15:00:00' } });
    fireEvent.change(row.querySelector('select')!, { target: { value: 'warning' } });
    fireEvent.click(row.querySelectorAll('button')[0]);
    expect(useAppSlice.getState().recentOps[0]).toMatchObject({
      action: '节点缩容', target: 'GPU-A100-05 下线', user: 'admin2', time: '15:00:00', status: 'warning',
    });
    // 原位替换：条数不变（seed 1 + 新增 1）、被编辑 id 仍只有一份、无重复 id
    const ops = useAppSlice.getState().recentOps;
    expect(ops).toHaveLength(2);
    expect(ops.filter((o) => o.id === added.id)).toHaveLength(1);
    expect(new Set(ops.map((o) => o.id)).size).toBe(ops.length);
    // 未编辑的种子记录不受影响
    expect(ops[1]).toMatchObject({ action: '模型部署', user: 'admin' });

    // 搜索
    fireEvent.change(screen.getByPlaceholderText('搜索...'), { target: { value: '缩容' } });
    expect(screen.getByText('节点缩容')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('搜索...'), { target: { value: 'zzz' } });
    expect(screen.getByText('暂无操作记录')).toBeTruthy();
  });

  it('雷达数据 Tab：表单（A/B）+ 行内编辑 + 删除 + 清空', () => {
    render(<DataEditorPanel />);
    gotoTab('雷达数据');

    fireEvent.click(screen.getByText('新增'));
    fireEvent.change(screen.getByPlaceholderText('指标名称 (英文) *'), { target: { value: 'stability' } });
    fireEvent.change(screen.getByPlaceholderText('方案 A 分值'), { target: { value: '70' } });
    fireEvent.change(screen.getByPlaceholderText('方案 B 分值'), { target: { value: '95' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    expect(useMetricsSlice.getState().radarData.find((r) => r.metric === 'stability')).toMatchObject({ A: 70, B: 95 });

    // 行内编辑 metric/A/B
    const row = screen.getByText('stability').closest('tr')!;
    fireEvent.click(row.querySelectorAll('button')[0]);
    const inputs = row.querySelectorAll('input');
    fireEvent.change(inputs[0], { target: { value: 'stability2' } });
    fireEvent.change(inputs[1], { target: { value: '96' } });
    fireEvent.change(inputs[2], { target: { value: '94' } });
    fireEvent.click(row.querySelectorAll('button')[0]);
    expect(useMetricsSlice.getState().radarData.find((r) => r.metric === 'stability2')).toMatchObject({ A: 96, B: 94 });
    expect(screen.getByText('+2')).toBeTruthy();

    // 删除 + 清空
    fireEvent.click(screen.getByText('stability2').closest('tr')!.querySelectorAll('button')[1]);
    expect(useMetricsSlice.getState().radarData).toHaveLength(1);
    // 回归（2026-12-12 覆盖率战役缺陷 #5）：卡片头按钮原文案「重置」+「已恢复默认」但实际
    // setRadarData([]) 清空 — 文案改为「清空/已清空」，行为不变
    const p = screen.getByText((_, el) => el?.tagName === 'P' && (el!.textContent ?? '').startsWith('Dashboard 雷达对比数据'));
    fireEvent.click(p.closest('div')!.parentElement!.querySelector('button')!);
    expect(toastMock.info).toHaveBeenCalledWith('已清空');
    expect(useMetricsSlice.getState().radarData).toHaveLength(0);
    expect(screen.getByText('暂无雷达数据')).toBeTruthy();
  });

  it('模型分布 Tab：表单 value + 删除至空态 + 占比 0 分支', () => {
    render(<DataEditorPanel />);
    gotoTab('模型分布');

    fireEvent.click(screen.getByText('新增'));
    fireEvent.change(screen.getByPlaceholderText('模型名称 *'), { target: { value: 'Mixtral' } });
    fireEvent.change(screen.getByPlaceholderText(/占/), { target: { value: '65' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    expect(useMetricsSlice.getState().modelDist.find((m) => m.name === 'Mixtral')!.value).toBe(65);
    expect(screen.getByText('总计: 100')).toBeTruthy();

    // 删除全部 → total 0 → 占比 "0%"
    const deleteAll = () => {
      const rows = document.querySelectorAll('tbody tr');
      fireEvent.click(rows[0].querySelectorAll('button')[1]);
    };
    deleteAll();
    deleteAll();
    expect(useMetricsSlice.getState().modelDist).toHaveLength(0);
    expect(screen.getByText('暂无分布数据')).toBeTruthy();
  });

  it('日志 Tab：表单 level/source + 行内编辑（level select/source/message）+ 搜索', () => {
    render(<DataEditorPanel />);
    gotoTab('日志管理');

    fireEvent.click(screen.getByText('新增'));
    // level select（表单内）
    const formSelect = document.querySelector('select')!;
    fireEvent.change(formSelect, { target: { value: 'fatal' } });
    fireEvent.change(screen.getByPlaceholderText(/来源/), { target: { value: 'scheduler-2' } });
    fireEvent.change(screen.getByPlaceholderText('日志内容 *'), { target: { value: '熔断触发' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    expect(useLogSlice.getState().logs.find((l) => l.message === '熔断触发')).toMatchObject({
      level: 'fatal', source: 'scheduler-2',
    });
    expect(screen.getByText('FATAL')).toBeTruthy();

    // 行内编辑 level/source/message → 保存
    const row = screen.getByText('熔断触发').closest('tr')!;
    fireEvent.click(row.querySelectorAll('button')[0]);
    fireEvent.change(row.querySelector('select')!, { target: { value: 'warn' } });
    const inputs = row.querySelectorAll('input');
    fireEvent.change(inputs[0], { target: { value: 'scheduler-3' } });
    fireEvent.change(inputs[1], { target: { value: '熔断已恢复' } });
    fireEvent.click(row.querySelectorAll('button')[0]);
    expect(useLogSlice.getState().logs.find((l) => l.message === '熔断已恢复')).toMatchObject({
      level: 'warn', source: 'scheduler-3',
    });
    expect(toastMock.success).toHaveBeenCalledWith('日志已更新', expect.anything());

    // 搜索（level/source/message 命中）
    fireEvent.change(screen.getByPlaceholderText('搜索...'), { target: { value: 'warn' } });
    expect(screen.getByText('熔断已恢复')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('搜索...'), { target: { value: 'zzz' } });
    expect(screen.getByText('暂无日志数据')).toBeTruthy();
  });

  it('模型 Tab（db 链路）：新增表单 tier select + 行内 tier/provider/数值编辑', async () => {
    render(<DataEditorPanel />);
    await waitFor(() => {
      expect(screen.getByText('LLaMA-70B')).toBeTruthy();
    });

    // 新增表单：tier select 缺省 standby + 数值缺省 100/500
    fireEvent.click(screen.getByText('新增'));
    fireEvent.change(screen.getByPlaceholderText('模型名称 *'), { target: { value: 'Full-Fields' } });
    fireEvent.change(screen.getByPlaceholderText('提供商'), { target: { value: 'Meta' } });
    fireEvent.change(screen.getByPlaceholderText('延迟 (ms)'), { target: { value: '150' } });
    fireEvent.change(screen.getByPlaceholderText('吞吐量'), { target: { value: '900' } });
    fireEvent.click(screen.getByText('添加').closest('button')!);
    await waitFor(() => {
      expect(screen.getByText('Full-Fields')).toBeTruthy();
    });
    expect(screen.getByText('Full-Fields').closest('tr')!.textContent).toContain('150');

    // 行内编辑：provider/tier select/latency/throughput（首列 checkbox 需过滤）
    const row = screen.getByText('Full-Fields').closest('tr')!;
    fireEvent.click(row.querySelectorAll('button')[0]);
    const inputs = Array.from(row.querySelectorAll('input')).filter((i) => i.type !== 'checkbox');
    fireEvent.change(inputs[0], { target: { value: 'Full-Fields-2' } }); // name
    fireEvent.change(inputs[1], { target: { value: 'OpenAI' } }); // provider
    fireEvent.change(row.querySelector('select')!, { target: { value: 'primary' } }); // tier
    fireEvent.change(inputs[2], { target: { value: '160' } }); // latency
    fireEvent.change(inputs[3], { target: { value: '950' } }); // throughput
    fireEvent.click(row.querySelectorAll('button')[0]);
    await waitFor(() => {
      expect(screen.getByText('Full-Fields-2')).toBeTruthy();
    });
    expect(screen.getByText('Full-Fields-2').closest('tr')!.textContent).toContain('160');
  });
});
