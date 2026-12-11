/**
 * @file: ai-diagnostics.test.tsx
 * @description: AIDiagnostics 组件测试 — 诊断全链路（fake timers 推进 1.8s 至 complete）/四视图切换/动作执行/历史记录
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai],[ai-diagnostics],[component],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { AIDiagnostics } from '../AIDiagnostics';

// WebSocket hook 打桩：避免 jsdom 下真实 WS 连接/2s 模拟循环；AIDiagnostics 只消费 nodes/liveQPS/liveLatency
// 节点 gpu 值特意覆盖 high(>85)/medium(60-85)/low 三档置信分支
const MOCK_WS = vi.hoisted(() => ({
  nodes: [
    { id: 'GPU-A100-01', gpu: 92, mem: 71, temp: 66, status: 'online', tasks: 12 },
    { id: 'GPU-A100-02', gpu: 58, mem: 40, temp: 52, status: 'online', tasks: 6 },
    { id: 'GPU-A100-03', gpu: 72, mem: 55, temp: 61, status: 'online', tasks: 9 },
  ],
  liveQPS: 4200,
  liveLatency: 95,
}));

vi.mock('@yyc3-deepstack/store/use-websocket-data', () => ({
  useWebSocketData: () => MOCK_WS,
}));

/** 历史行文本形如 “4 个模式 · 5 项建议”（仅叶子节点参与匹配，避免祖先容器重复命中） */
const historyRows = () =>
  screen.getAllByText((_, el) => {
    if (!el || el.children.length > 0) { return false; }
    return /个模式 · \d+ 项建议/.test(el.textContent ?? '');
  });

describe('AIDiagnostics', () => {
  beforeEach(() => {
    cleanup();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('空闲态：标题/启动按钮/空态提示/默认 3 条历史记录，无视图 Tab', () => {
    const { container } = render(<AIDiagnostics />);
    expect(container.querySelector('h1')?.textContent).toBe('AI 辅助诊断');
    expect(screen.getByTestId('start-diagnosis-button').textContent).toContain('启动诊断');
    expect(screen.getByText('点击「启动诊断」开始 AI 辅助分析')).toBeTruthy();
    expect(screen.getByText('诊断历史')).toBeTruthy();
    expect(historyRows()).toHaveLength(3);
    // session 为空时无视图 Tab / 摘要卡
    expect(screen.queryByText('AI 诊断摘要')).toBeNull();
    expect(screen.queryByText('模式识别')).toBeNull();
  });

  it('诊断进行中：按钮禁用 + 分析动画；推进 1.8s 后进入 complete 全链路', async () => {
    render(<AIDiagnostics />);

    const start = screen.getByTestId('start-diagnosis-button');
    fireEvent.click(start);

    // analyzing 态：按钮禁用、动画提示出现、空态/历史卡隐藏
    expect((start as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('AI 正在分析...')).toBeTruthy();
    expect(screen.getByText('正在扫描历史数据、识别异常模式、生成解决方案')).toBeTruthy();
    expect(screen.queryByText('点击「启动诊断」开始 AI 辅助分析')).toBeNull();

    // 1.8s 定时器推进到 complete（hook 内 setTimeout）
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });

    // 按钮恢复可点
    expect((screen.getByTestId('start-diagnosis-button') as HTMLButtonElement).disabled).toBe(false);

    // 摘要卡：基于 WebSocket 实时数据 + 确定性统计（3 节点 / 2 紧急 / 耗时 2.5s）
    expect(screen.getByText('AI 诊断摘要')).toBeTruthy();
    const summary = screen.getByText((_, el) =>
      Boolean(el?.textContent?.includes('基于 WebSocket 实时数据流分析')) &&
      el?.tagName === 'P',
    );
    expect(summary.textContent).toContain('3 个节点');
    expect(summary.textContent).toContain('2 项紧急操作建议');
    expect(screen.getByText('2.5s')).toBeTruthy();

    // 视图 Tab 出现，默认 patterns 视图
    expect(screen.getByText('模式识别')).toBeTruthy();
    const patternTitles = screen.getAllByText((_, el) =>
      Boolean(el?.textContent?.includes('异常检测')) && el?.tagName === 'SPAN',
    );
    expect(patternTitles.length).toBeGreaterThanOrEqual(3);
    // 三档置信标签齐备（92/72/58 → high/medium/low；同一节点可能随模式数循环出现多次）
    expect(screen.getAllByText('高置信').length).toBeGreaterThan(0);
    expect(screen.getAllByText('中置信').length).toBeGreaterThan(0);
    expect(screen.getAllByText('低置信').length).toBeGreaterThan(0);
    // 会话存在期间历史卡不渲染（仅空闲态显示），此处不校验历史条数
  });

  it('异常分析视图：预期/实际/根因行 + 偏差百分比', async () => {
    render(<AIDiagnostics />);
    fireEvent.click(screen.getByTestId('start-diagnosis-button'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });

    fireEvent.click(screen.getByText('异常分析'));
    // 主节点 + 2 个次级节点（liveNodes.slice(1) 重命名 Node-02/Node-03）
    expect(screen.getByText('GPU-A100-01')).toBeTruthy();
    expect(screen.getByText('Node-02')).toBeTruthy();
    expect(screen.getByText('Node-03')).toBeTruthy();
    // “预期/实际/根因” 标签与数值拼接在同一叶子节点内，用前缀匹配
    const leafCount = (prefix: string) =>
      screen.getAllByText((_, el) =>
        Boolean(el) && el!.children.length === 0 && (el!.textContent ?? '').startsWith(prefix),
      ).length;
    expect(leafCount('预期')).toBe(3);
    expect(leafCount('实际')).toBe(3);
    expect(leafCount('根因')).toBe(3);
    // 偏差徽标（+xx.x%）
    const badges = screen.getAllByText((_, el) => /^\+\d+\.\d%$/.test(el?.textContent ?? ''));
    expect(badges).toHaveLength(3);
    // patterns 视图内容已随切换消失
    expect(screen.queryByText('高置信')).toBeNull();
  });

  it('解决方案视图：5 张建议卡（2 紧急/2 建议/1 可选），3 个可一键执行；执行后 2s 生效', async () => {
    render(<AIDiagnostics />);
    fireEvent.click(screen.getByTestId('start-diagnosis-button'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });

    fireEvent.click(screen.getByText('解决方案'));
    expect(screen.getByText('迁移工作负载')).toBeTruthy();
    expect(screen.getByText('重启推理服务')).toBeTruthy();
    expect(screen.getByText('启用动态负载均衡')).toBeTruthy();
    expect(screen.getByText('扩容节点池')).toBeTruthy();
    expect(screen.getByText('调整批处理大小')).toBeTruthy();

    expect(screen.getAllByText('紧急')).toHaveLength(2);
    expect(screen.getAllByText('建议')).toHaveLength(2);
    expect(screen.getAllByText('可选')).toHaveLength(1);
    expect(screen.getByText('识别目标节点')).toBeTruthy();

    // 仅 autoExecutable 的 3 个建议有一键执行按钮
    const execButtons = screen.getAllByText('一键执行').map((el) => el.closest('button')!);
    expect(execButtons).toHaveLength(3);

    // 点击第一个（迁移工作负载）→ 执行中，其余两个仍可点击
    fireEvent.click(execButtons[0]);
    expect(screen.getByText('执行中...')).toBeTruthy();
    expect(screen.getAllByText('一键执行')).toHaveLength(2);

    // 2s 模拟执行定时器 → 标题打勾、优先级降为可选、按钮恢复
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText('✓ 迁移工作负载')).toBeTruthy();
    expect(screen.getAllByText('可选')).toHaveLength(2);
    expect(screen.getAllByText('紧急')).toHaveLength(1);
    expect(screen.getAllByText('一键执行')).toHaveLength(3);
  });

  it('趋势预测视图：5 张预测卡，QPS 预测值与风险标签（安全/风险/危险）', async () => {
    render(<AIDiagnostics />);
    fireEvent.click(screen.getByTestId('start-diagnosis-button'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });

    fireEvent.click(screen.getByText('趋势预测'));
    expect(screen.getByText('GPU 利用率')).toBeTruthy();
    expect(screen.getByText('QPS (查询/秒)')).toBeTruthy();
    expect(screen.getByText('推理延迟')).toBeTruthy();
    expect(screen.getByText('内存使用率')).toBeTruthy();
    // 每张预测卡都有「当前值」标签 → 共 5 个
    expect(screen.getAllByText('当前值')).toHaveLength(5);

    // liveQPS=4200 → 预测 4830；liveLatency=95 → 预测 133（danger 档）
    expect(screen.getByText('4200')).toBeTruthy();
    expect(screen.getByText('4830')).toBeTruthy();
    expect(screen.getByText('133')).toBeTruthy();
    expect(screen.getByText('危险')).toBeTruthy();
    expect(screen.getAllByText('安全')).toHaveLength(2);
    expect(screen.getAllByText('风险')).toHaveLength(2);
  });

  it('再次启动诊断 → 会话清空回到 analyzing，再推进生成新会话', async () => {
    render(<AIDiagnostics />);
    fireEvent.click(screen.getByTestId('start-diagnosis-button'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(screen.getByText('AI 诊断摘要')).toBeTruthy();

    fireEvent.click(screen.getByTestId('start-diagnosis-button'));
    // 旧会话立即清空
    expect(screen.queryByText('AI 诊断摘要')).toBeNull();
    expect(screen.getByText('AI 正在分析...')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    expect(screen.getByText('AI 诊断摘要')).toBeTruthy();
  });
});
