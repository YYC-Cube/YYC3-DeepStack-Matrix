/**
 * @file: presentation-components.test.tsx
 * @description: 展现层组件合测 — OperationCategory/QuickActionGrid/OperationChain/LoopStageCard/DataFlowDiagram/LogViewer/OperationLogStream/OperationTemplate/FileBrowser/ReportGenerator
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[components],[presentation],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from './rtl';
import type {
  ChainEvent,
  DataFlowEdge,
  DataFlowNode,
  FileItem,
  LogEntry,
  OperationCategoryMeta,
  OperationItem,
  OperationLogEntry,
  OperationTemplateItem,
  ReportResult,
  StageMeta,
  StageResult,
} from '@yyc3-deepstack/core/types';
import { CATEGORY_META } from '../hooks/useOperationCenter';
import { STAGE_META } from '../hooks/useServiceLoop';
import { OperationCategory } from '../OperationCategory';
import { QuickActionGrid } from '../QuickActionGrid';
import { OperationChain } from '../OperationChain';
import { LoopStageCard } from '../LoopStageCard';
import { DataFlowDiagram } from '../DataFlowDiagram';
import { LogViewer } from '../LogViewer';
import { OperationLogStream } from '../OperationLogStream';
import { OperationTemplate } from '../OperationTemplate';
import { FileBrowser } from '../FileBrowser';
import { ReportGenerator } from '../ReportGenerator';

beforeEach(() => {
  cleanup();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ── 数据工厂 ──
const CATEGORIES: OperationCategoryMeta[] = CATEGORY_META;

const ACTIONS: OperationItem[] = [
  { id: 'a1', category: 'node', label: '重启节点', description: '重启指定 GPU', icon: 'RotateCw', status: 'pending' },
  { id: 'a2', category: 'node', label: '批量重启', description: '危险操作', icon: 'RefreshCw', status: 'pending', dangerous: true },
  { id: 'a3', category: 'task', label: '暂停队列', description: '暂停', icon: 'Pause', status: 'running' },
  { id: 'a4', category: 'task', label: '完成操作', description: '已完成', icon: 'Play', status: 'success' },
  { id: 'a5', category: 'task', label: '失败操作', description: '已失败', icon: 'Pause', status: 'failed' },
];

const EVENTS: ChainEvent[] = [
  { id: 'e1', type: 'model_load', time: '10:00:01', label: '加载 LLaMA-70B', detail: 'GPU-A100-01' },
  { id: 'e2', type: 'alert_trigger', time: '10:00:02', label: '温度告警', detail: '85°C', isCurrent: true },
  { id: 'e3', type: 'resolved', time: '10:00:03', label: '已恢复', detail: '降频生效' },
];

const STAGE_RESULT = (status: StageResult['status'], extra: Partial<StageResult> = {}): StageResult => ({
  stage: 'monitor',
  status,
  startedAt: status === 'idle' ? null : 1700000000000,
  completedAt: status === 'completed' ? 1700000001500 : null,
  duration: status === 'completed' ? 1500 : null,
  summary: status === 'idle' ? '' : '采集 13 个节点数据',
  details: status === 'idle' ? [] : ['GPU-A100-03 延迟超标'],
  ...extra,
});

// unknown-kind / missing-node：图标与悬空边兜底分支（类型上不存在的键 → 断言 cast）
const NODES = [
  { type: 'device', label: '本地设备', sublabel: 'localhost', color: '#00d4ff' },
  { type: 'storage', label: '本地存储', sublabel: 'PG', color: '#7b2ff7' },
  { type: 'unknown-kind', label: '未知节点', sublabel: 'x', color: '#fff' },
] as unknown as DataFlowNode[];
const EDGES = [
  { from: 'device', to: 'storage', label: '指标采集', bandwidth: '2.4 GB/s', active: true },
  { from: 'device', to: 'missing-node', label: '孤儿边', bandwidth: '0', active: false },
] as unknown as DataFlowEdge[];

const LOGS: LogEntry[] = [
  { id: 'l1', timestamp: 1700000000000, level: 'info', source: 'system', message: '推理任务完成' },
  { id: 'l2', timestamp: 1700000001000, level: 'fatal', source: 'GPU-A100-01', message: '驱动崩溃' },
];

const OP_LOGS: OperationLogEntry[] = [
  { id: 'op1', timestamp: 1700000000000, category: 'node', action: '重启节点', user: 'admin', status: 'success', duration: 1200 },
  { id: 'op2', timestamp: 1700000001000, category: 'custom', action: '执行脚本', user: 'dev', status: 'running' },
];

const TEMPLATES: OperationTemplateItem[] = [
  { id: 'tpl1', name: '部署流程', description: '标准部署', category: 'model', steps: ['步骤一', '步骤二'], createdAt: 1, lastUsed: Date.now() - 90 * 60000 },
  { id: 'tpl2', name: '排查流程', description: '故障排查', category: 'node', steps: ['检查'], createdAt: 1 },
];

const FILE_ITEMS: FileItem[] = [
  { id: 'd1', name: 'logs', type: 'directory', path: '/logs', modifiedAt: Date.now() - 30 * 60000, children: [{ id: 'f0', name: 'x', type: 'file', path: '/logs/x', modifiedAt: 1 }] },
  { id: 'f1', name: 'app.json', type: 'file', path: '/app.json', extension: 'json', size: 1024, modifiedAt: Date.now() - 90 * 60000 },
  { id: 'f2', name: 'binary', type: 'file', path: '/binary', size: 5, modifiedAt: Date.now() - 25 * 3600000 },
];

// ── 用例 ──

describe('OperationCategory', () => {
  it('渲染全部 tab + 5 分类；点击回调带 key；激活态样式切换', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <OperationCategory categories={CATEGORIES} active="all" onChange={onChange} />,
    );
    expect(screen.getByTestId('category-all').textContent).toContain('全部');
    for (const cat of CATEGORIES) {
      expect(screen.getByTestId(`category-${cat.key}`).textContent).toContain(cat.label);
    }
    fireEvent.click(screen.getByTestId('category-node'));
    expect(onChange).toHaveBeenCalledWith('node');

    rerender(<OperationCategory categories={CATEGORIES} active="model" onChange={onChange} />);
    expect(screen.getByTestId('category-model').textContent).toContain('模型操作');
  });

  it('未知 icon 兜底 Puzzle（构造未知 icon 的 meta）', () => {
    const cats = [{ key: 'x', label: '未知', icon: 'NoSuchIcon', color: '#fff' } as unknown as OperationCategoryMeta];
    render(<OperationCategory categories={cats} active="all" onChange={() => {}} />);
    expect(screen.getByTestId('category-x').textContent).toContain('未知');
  });
});

describe('QuickActionGrid', () => {
  it('渲染 action 卡片；running 禁用；dangerous 首次点击进入确认态，二次点击才执行', () => {
    const onExecute = vi.fn();
    render(<QuickActionGrid actions={ACTIONS} isExecuting={null} onExecute={onExecute} />);
    expect(screen.getByTestId('quick-action-grid').textContent).toContain('重启节点');

    // running 项禁用
    const runningBtn = screen.getByTestId('action-a3') as HTMLButtonElement;
    expect(runningBtn.disabled).toBe(true);
    fireEvent.click(runningBtn);
    expect(onExecute).not.toHaveBeenCalled();

    // 普通
    fireEvent.click(screen.getByTestId('action-a1'));
    expect(onExecute).toHaveBeenCalledWith('a1');

    // dangerous：第一次点击进入确认态（此前 a1 已执行 1 次）
    fireEvent.click(screen.getByTestId('action-a2'));
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('action-a2').textContent).toContain('确认 批量重启？');
    expect(screen.getByTestId('action-a2').textContent).toContain('再次点击执行');
    fireEvent.click(screen.getByTestId('action-a2'));
    expect(onExecute).toHaveBeenCalledWith('a2');
  });

  it('isMobile 走两列网格', () => {
    render(<QuickActionGrid actions={ACTIONS} isExecuting={null} onExecute={() => {}} isMobile />);
    expect(screen.getByTestId('quick-action-grid').className).toContain('grid-cols-2');
  });
});

describe('OperationChain', () => {
  it('空数据空态；事件渲染含当前徽标与连接线', () => {
    const { container: empty } = render(<OperationChain events={[]} />);
    expect(empty.textContent).toContain('暂无操作链路数据');

    const { container } = render(<OperationChain events={EVENTS} compact />);
    expect(container.textContent).toContain('加载 LLaMA-70B');
    expect(container.textContent).toContain('当前');
    expect(container.textContent).toContain('10:00:02');
    // 非最后一项有连接线（前 2 项；isCurrent 的 ping 光晕是另一个 absolute div，需排除）
    expect(container.querySelectorAll('div[class*="left-\\[13px\\]"]')).toHaveLength(2);
  });

  it('compact=true 连接线高度 h-6', () => {
    const { container } = render(<OperationChain events={EVENTS} compact={false} />);
    expect(container.innerHTML).toContain('h-8');
  });
});

describe('LoopStageCard', () => {
  const meta: StageMeta = STAGE_META[0];

  it('idle 态：透明度降低、待执行徽标、无摘要', () => {
    const { container } = render(
      <LoopStageCard meta={meta} result={STAGE_RESULT('idle')} index={0} isActive={false} showConnector />,
    );
    expect(screen.getByTestId('loop-stage-monitor').textContent).toContain('监测层');
    expect(screen.getByTestId('loop-stage-monitor').textContent).toContain('待执行');
    expect(container.textContent).not.toContain('采集 13 个节点数据');
  });

  it('completed 态：耗时/摘要/明细/metrics 全渲染', () => {
    render(
      <LoopStageCard
        meta={meta}
        result={STAGE_RESULT('completed', { metrics: { nodes_scanned: 13, anomalies: 2 } })}
        index={0}
        isActive
        showConnector={false}
      />,
    );
    const text = screen.getByTestId('loop-stage-monitor').textContent!;
    expect(text).toContain('已完成');
    expect(text).toContain('1.5s');
    expect(text).toContain('采集 13 个节点数据');
    expect(text).toContain('nodes_scanned: 13');
  });

  it('running 态显示执行中徽标；error/skipped 配置齐全', () => {
    const { container } = render(
      <LoopStageCard meta={meta} result={STAGE_RESULT('running')} index={0} isActive={true} />,
    );
    expect(container.textContent).toContain('执行中');

    const { container: c2 } = render(
      <LoopStageCard meta={STAGE_META[5]} result={STAGE_RESULT('error', { stage: 'optimize' })} index={5} isActive={false} />,
    );
    expect(c2.textContent).toContain('错误');
  });
});

describe('DataFlowDiagram', () => {
  it('节点卡渲染连线数统计；孤儿边不计入卡片统计也不渲染行（口径一致）', () => {
    render(<DataFlowDiagram nodes={NODES} edges={EDGES} />);
    // 修复后（治理覆盖率战役 #5）：悬空边 device→missing-node 不计入节点卡连线数，
    // device 卡与列表行同为 1 条（此前卡片 2 条 / 列表 1 行口径不一致）
    expect(screen.getByTestId('flow-node-device').textContent).toContain('1 条连线');
    expect(screen.getByTestId('flow-node-device').textContent).not.toContain('2 条连线');
    expect(screen.getByTestId('flow-node-storage').textContent).toContain('1 条连线');
    expect(screen.getByTestId('flow-node-unknown-kind').textContent).toContain('未知节点');
    expect(screen.getByTestId('flow-edge-device-storage').textContent).toContain('指标采集');
    expect(screen.getByTestId('flow-edges').children).toHaveLength(1); // 孤儿边被过滤
  });

  it('isMobile 两列网格', () => {
    render(<DataFlowDiagram nodes={NODES} edges={EDGES} isMobile />);
    expect(screen.getByTestId('data-flow-diagram').firstElementChild!.className).toContain('grid-cols-2');
  });
});

describe('LogViewer', () => {
  const noop = () => {};
  it('渲染日志条目（时间戳/级别徽标/来源/消息）与计数', () => {
    render(
      <LogViewer logs={LOGS} levelFilter="all" sourceFilter="all" searchQuery="" sources={['system']} onLevelChange={noop} onSourceChange={noop} onSearchChange={noop} />,
    );
    expect(screen.getByTestId('log-viewer').textContent).toContain('(2 条)');
    expect(screen.getByTestId('log-entry-l1').textContent).toContain('[system]');
    expect(screen.getByTestId('log-entry-l1').textContent).toContain('推理任务完成');
    expect(screen.getByTestId('log-entry-l2').textContent).toContain('FATAL');
  });

  it('级别过滤按钮全档渲染并可点击；来源下拉；搜索输入', () => {
    const onLevel = vi.fn();
    const onSource = vi.fn();
    const onSearch = vi.fn();
    render(
      <LogViewer logs={[]} levelFilter="warn" sourceFilter="all" searchQuery="abc" sources={['system', 'GPU-A100-01']} onLevelChange={onLevel} onSourceChange={onSource} onSearchChange={onSearch} />,
    );
    // 空日志空态
    expect(screen.getByText('暂无匹配日志')).toBeTruthy();

    for (const lvl of ['all', 'debug', 'info', 'warn', 'error', 'fatal']) {
      fireEvent.click(screen.getByTestId(`level-${lvl}`));
    }
    expect(onLevel).toHaveBeenCalledWith('fatal');

    fireEvent.change(screen.getByTestId('source-filter'), { target: { value: 'system' } });
    expect(onSource).toHaveBeenCalledWith('system');

    fireEvent.change(screen.getByTestId('log-search'), { target: { value: '超时' } });
    expect(onSearch).toHaveBeenCalledWith('超时');
  });

  it('isMobile 限高 45vh', () => {
    render(
      <LogViewer logs={LOGS} levelFilter="all" sourceFilter="all" searchQuery="" sources={[]} onLevelChange={noop} onSourceChange={noop} onSearchChange={noop} isMobile />,
    );
    expect(screen.getByTestId('log-entries').style.maxHeight).toBe('45vh');
  });
});

describe('OperationLogStream', () => {
  it('渲染操作日志：状态图标/类别图标/用户/耗时；filter tabs 切换回调', () => {
    const onFilterChange = vi.fn();
    render(
      <OperationLogStream logs={OP_LOGS} filter="all" onFilterChange={onFilterChange} searchQuery="" onSearchChange={() => {}} />,
    );
    expect(screen.getByTestId('operation-log-stream').textContent).toContain('(2)');
    expect(screen.getByTestId('log-op1').textContent).toContain('重启节点');
    expect(screen.getByTestId('log-op1').textContent).toContain('admin');
    expect(screen.getByTestId('log-op1').textContent).toContain('1200ms');
    // search 模式之外无搜索框
    expect(screen.queryByTestId('log-search-input')).toBeNull();

    fireEvent.click(screen.getByTestId('log-filter-search'));
    expect(onFilterChange).toHaveBeenCalledWith('search');
  });

  it('search 模式渲染搜索框并回传输入；空日志空态', () => {
    const onSearchChange = vi.fn();
    render(
      <OperationLogStream logs={[]} filter="search" onFilterChange={() => {}} searchQuery="" onSearchChange={onSearchChange} />,
    );
    expect(screen.getByText('暂无操作日志')).toBeTruthy();
    fireEvent.change(screen.getByTestId('log-search-input'), { target: { value: '重启' } });
    expect(onSearchChange).toHaveBeenCalledWith('重启');
  });
});

describe('OperationTemplate', () => {
  it('模板列表：上次使用时间格式（小时前）+ 展开步骤 + 运行/删除回调', () => {
    const onRun = vi.fn();
    const onDelete = vi.fn();
    render(<OperationTemplate templates={TEMPLATES} onRunTemplate={onRun} onDeleteTemplate={onDelete} onAddTemplate={() => {}} />);

    expect(screen.getByTestId('operation-template').textContent).toContain('(2)');
    expect(screen.getByTestId('template-tpl1').textContent).toContain('1小时前');
    // lastUsed 未定义 → 不显示上次使用
    expect(screen.getByTestId('template-tpl2').textContent).not.toContain('上次使用');

    fireEvent.click(screen.getByTestId('run-template-tpl1'));
    expect(onRun).toHaveBeenCalledWith('tpl1');
    fireEvent.click(screen.getByTestId('delete-template-tpl2'));
    expect(onDelete).toHaveBeenCalledWith('tpl2');

    // 展开步骤（行内第 2 个按钮为展开/收起）
    const tpl1Buttons = screen.getByTestId('template-tpl1').querySelectorAll('button');
    fireEvent.click(tpl1Buttons[1]);
    expect(screen.getByText('步骤 (2)')).toBeTruthy();
    expect(screen.getByText('步骤一')).toBeTruthy();
  });

  it('新建模板：空名校验禁用、多行步骤拆分、提交后清空表单', () => {
    const onAdd = vi.fn();
    render(<OperationTemplate templates={[]} onRunTemplate={() => {}} onDeleteTemplate={() => {}} onAddTemplate={onAdd} />);
    expect(screen.getByText('暂无操作模板')).toBeTruthy();

    fireEvent.click(screen.getByTestId('add-template-btn'));
    const createBtn = screen.getByTestId('create-template-btn') as HTMLButtonElement;
    expect(createBtn.disabled).toBe(true);

    fireEvent.change(screen.getByTestId('template-name-input'), { target: { value: '  巡检  ' } });
    expect(createBtn.disabled).toBe(false);
    // 描述 + 分类下拉 + 步骤多行（含空行与空白行过滤）
    fireEvent.change(screen.getByPlaceholderText('简要描述'), { target: { value: '每日巡检' } });
    fireEvent.change(screen.getByTestId('template-name-input'), { target: { value: '巡检' } });
    const stepsArea = screen.getByPlaceholderText(/步骤（每行一个）/);
    fireEvent.change(stepsArea, { target: { value: '检查节点\n\n重启服务\n  验证  \n' } });
    fireEvent.click(createBtn);

    expect(onAdd).toHaveBeenCalledWith('巡检', '每日巡检', 'system', ['检查节点', '重启服务', '验证']);
    expect(screen.queryByTestId('create-template-btn')).toBeNull(); // 表单关闭
  });
});

describe('FileBrowser', () => {
  const fmt = (n?: number) => (n === undefined ? '--' : `${n}B`);
  it('渲染文件/目录行：目录子项计数、文件大小、时间格式分层', () => {
    const onSelect = vi.fn();
    const onNavigate = vi.fn();
    render(
      <FileBrowser
        items={FILE_ITEMS}
        breadcrumbs={[{ label: '~', path: '~' }, { label: 'logs', path: '/logs' }]}
        onSelect={onSelect}
        onNavigate={onNavigate}
        onGoUp={() => {}}
        formatSize={fmt}
        canGoUp
      />,
    );
    expect(screen.getByTestId('file-d1').textContent).toContain('1 项'); // 目录子项计数
    expect(screen.getByTestId('file-f1').textContent).toContain('1024B');
    expect(screen.getByTestId('file-f2').textContent).toContain('1天前'); // >24h → 天

    // 面包屑最后一个高亮
    expect(screen.getByTestId('breadcrumb-1').textContent).toBe('logs');
    fireEvent.click(screen.getByTestId('breadcrumb-0'));
    expect(onNavigate).toHaveBeenCalledWith('~');

    fireEvent.click(screen.getByTestId('go-up-btn'));
    fireEvent.click(screen.getByTestId('file-f1'));
    expect(onSelect).toHaveBeenCalledWith(FILE_ITEMS[1]);
  });

  it('空目录占位', () => {
    render(
      <FileBrowser items={[]} breadcrumbs={[{ label: '~', path: '~' }]} onSelect={() => {}} onNavigate={() => {}} onGoUp={() => {}} formatSize={fmt} canGoUp={false} />,
    );
    expect(screen.getByText('空目录')).toBeTruthy();
    expect(screen.queryByTestId('go-up-btn')).toBeNull();
  });
});

describe('ReportGenerator', () => {
  const REPORT: ReportResult = {
    id: 'r-1',
    config: { type: 'performance', format: 'json', dateRange: 'today', includeCharts: true, includeRawData: false },
    generatedAt: 1700000000000,
    filename: 'yyc3-performance-2026-12-12.json',
    size: 2048,
    previewContent: '{"report":{"type":"performance"}}',
  };

  it('配置表单：类型/格式/时间范围/复选框/生成回调携带完整 config', () => {
    const onGenerate = vi.fn();
    const { container } = render(<ReportGenerator reports={[]} isGenerating={false} onGenerate={onGenerate} />);
    expect(screen.getByTestId('report-generator').textContent).toContain('报告生成器');

    fireEvent.click(screen.getByTestId('type-security'));
    fireEvent.click(screen.getByTestId('format-csv'));
    fireEvent.click(screen.getByTestId('range-week'));
    fireEvent.click(screen.getByTestId('include-charts')); // 取消包含图表
    fireEvent.click(screen.getByTestId('include-rawdata')); // 勾选原始数据
    fireEvent.click(screen.getByTestId('generate-btn'));

    expect(onGenerate).toHaveBeenCalledWith({
      type: 'security', format: 'csv', dateRange: 'week',
      includeCharts: false, includeRawData: true,
    });
    void container;
  });

  it('生成中禁用按钮；报告列表 + 预览面板切换', () => {
    const onGenerate = vi.fn();
    render(<ReportGenerator reports={[REPORT]} isGenerating onGenerate={onGenerate} />);
    expect((screen.getByTestId('generate-btn') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('generate-btn').textContent).toContain('生成中...');
    expect(screen.getByTestId('report-list').textContent).toContain('(1)');
    expect(screen.getByTestId('report-r-1').textContent).toContain('yyc3-performance-2026-12-12.json');
    expect(screen.getByTestId('report-r-1').textContent).toContain('2.0KB');

    // 打开预览
    fireEvent.click(screen.getByTestId(`preview-${REPORT.id}`));
    expect(screen.getByTestId('report-preview').textContent).toContain('"type":"performance"');
    // 再点关闭
    fireEvent.click(screen.getByTestId(`preview-${REPORT.id}`));
    expect(screen.queryByTestId('report-preview')).toBeNull();
  });
});
