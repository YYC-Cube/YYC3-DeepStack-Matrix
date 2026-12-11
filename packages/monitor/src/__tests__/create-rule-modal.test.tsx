/**
 * @file: create-rule-modal.test.tsx
 * @description: CreateRuleModal 组件深测 — 双模式（新建/编辑回填）/阈值增删改/聚合去重联动/升级策略上限与渠道回退/节点选择/校验与提交
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[create-rule-modal],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from './rtl';
import { CreateRuleModal } from '../CreateRuleModal';
import type { AlertRule } from '@yyc3-deepstack/core/types';

const EDIT_RULE: AlertRule = {
  id: 'rule-777',
  name: '存储告警(编辑)',
  enabled: false,
  severity: 'critical',
  thresholds: [
    { metric: 'disk', condition: 'gte', value: 85, unit: '%', duration: 120 },
    { metric: 'network', condition: 'lt', value: 50, unit: 'ms', duration: 0 },
  ],
  aggregation: { enabled: false, windowMinutes: 8, maxGroupSize: 6 },
  deduplication: { enabled: false, cooldownMinutes: 30 },
  escalation: [
    { level: 1, delayMinutes: 5, notifyChannels: ['email', 'sms'], autoAction: 'log_capture' },
    { level: 2, delayMinutes: 15, notifyChannels: ['webhook'] },
    { level: 3, delayMinutes: 45, notifyChannels: ['sms'] },
  ],
  targets: ['NAS-01', 'NAS-02'],
  createdAt: 1_700_000_000_000,
  lastTriggered: null,
  triggerCount: 3,
};

const baseProps = () => ({
  open: true,
  onClose: vi.fn(),
  onSubmit: vi.fn(),
  editRule: null as AlertRule | null,
});

describe('CreateRuleModal', () => {
  beforeEach(() => {
    localStorage.clear();
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('open=false → 渲染 null', () => {
    const { container } = render(<CreateRuleModal {...baseProps()} open={false} />);
    expect(container.textContent).toBe('');
  });

  it('新建模式：标题/默认表单（warning 严重度 + gpu>90 阈值 + 聚合去重开启 + L1 + 默认节点）', () => {
    const { container } = render(<CreateRuleModal {...baseProps()} />);
    expect(container.querySelector('h2')?.textContent).toBe('新建告警规则');
    expect((screen.getByTestId('rule-name-input') as HTMLInputElement).value).toBe('');
    // 严重级别 4 档，默认 warning 选中
    expect(screen.getByTestId('severity-warning')).toBeTruthy();
    // 阈值默认行：GPU > 90
    expect((screen.getByTestId('threshold-metric-0') as HTMLSelectElement).value).toBe('gpu');
    expect((screen.getByTestId('threshold-condition-0') as HTMLSelectElement).value).toBe('gt');
    expect((screen.getByTestId('threshold-value-0') as HTMLInputElement).value).toBe('90');
    // 单阈值行无删除按钮
    expect(screen.queryByTestId('remove-threshold-0')).toBeNull();
    // 聚合/去重默认开启，字段可见
    expect((screen.getByTestId('agg-toggle') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByTestId('agg-window-input')).toBeTruthy();
    expect((screen.getByTestId('dedup-toggle') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByTestId('dedup-cooldown-input')).toBeTruthy();
    // 升级策略默认 L1，无添加按钮显示（length < 3 才显示 → 应有）
    expect(screen.getByTestId('add-escalation-btn')).toBeTruthy();
    // 默认选中 GPU-A100-01
    expect((screen.getByTestId('node-GPU-A100-01').closest('button') as HTMLButtonElement).style.color).toContain('0, 255, 136');
    // 提交按钮为「新建规则」
    expect(screen.getByTestId('submit-rule-btn').textContent).toBe('新建规则');
  });

  it('校验：空名称/空节点阻断提交并显示必填错误', () => {
    const props = baseProps();
    render(<CreateRuleModal {...props} />);

    // 空名称
    fireEvent.click(screen.getByTestId('submit-rule-btn'));
    expect(screen.getByText('请填写必填项')).toBeTruthy();
    expect(props.onSubmit).not.toHaveBeenCalled();

    // 填名称后取消唯一选中节点 → 节点为空错误
    fireEvent.change(screen.getByTestId('rule-name-input'), { target: { value: '规则A' } });
    fireEvent.click(screen.getByTestId('node-GPU-A100-01'));
    fireEvent.click(screen.getByTestId('submit-rule-btn'));
    expect(screen.getByText('请填写必填项')).toBeTruthy();
    expect(props.onSubmit).not.toHaveBeenCalled();

    // 选回节点 → 提交成功且错误清空
    fireEvent.click(screen.getByTestId('node-GPU-A100-02'));
    fireEvent.click(screen.getByTestId('submit-rule-btn'));
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('请填写必填项')).toBeNull();
  });

  it('阈值行删除保护：两行时可删任意行，单行时删除按钮消失（thresholds=0 校验分支 UI 不可达）', () => {
    render(<CreateRuleModal {...baseProps()} />);
    fireEvent.click(screen.getByTestId('add-threshold-btn'));
    expect(screen.getByTestId('remove-threshold-0')).toBeTruthy();
    expect(screen.getByTestId('remove-threshold-1')).toBeTruthy();
    // 删除第二行
    fireEvent.click(screen.getByTestId('remove-threshold-1'));
    // 剩单行 → 删除按钮消失（防御：阈值列表永远 ≥ 1）
    expect(screen.queryByTestId('remove-threshold-0')).toBeNull();
    expect((screen.getByTestId('threshold-metric-0') as HTMLSelectElement).value).toBe('gpu');
  });

  it('提交 payload（新建）：trim 名称/所选严重度/两行阈值/聚合去重参数/升级链/目标节点，且表单重置', () => {
    const props = baseProps();
    render(<CreateRuleModal {...props} />);

    fireEvent.change(screen.getByTestId('rule-name-input'), { target: { value: '  CPU 熔断  ' } });
    fireEvent.click(screen.getByTestId('severity-critical'));
    // 追加第二个阈值：CPU gt 80
    fireEvent.click(screen.getByTestId('add-threshold-btn'));
    fireEvent.change(screen.getByTestId('threshold-metric-1'), { target: { value: 'cpu' } });
    fireEvent.change(screen.getByTestId('threshold-condition-1'), { target: { value: 'gte' } });
    fireEvent.change(screen.getByTestId('threshold-value-1'), { target: { value: '80' } });
    // 单位与持续时间
    fireEvent.change(screen.getAllByPlaceholderText('单位')[0], { target: { value: '%%' } });
    // 聚合参数
    fireEvent.change(screen.getByTestId('agg-window-input'), { target: { value: '12' } });
    // 去重冷却
    fireEvent.change(screen.getByTestId('dedup-cooldown-input'), { target: { value: '7' } });
    // 升级链：加到 L2、L3
    fireEvent.click(screen.getByTestId('add-escalation-btn'));
    fireEvent.click(screen.getByTestId('add-escalation-btn'));
    fireEvent.click(screen.getByTestId('channel-email-1'));
    // 节点
    fireEvent.click(screen.getByTestId('node-GPU-H100-01'));

    fireEvent.click(screen.getByTestId('submit-rule-btn'));
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
    const payload = props.onSubmit.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.name).toBe('CPU 熔断');
    expect(payload.enabled).toBe(true); // 新建固定 true
    expect(payload.severity).toBe('critical');
    expect(payload.thresholds).toEqual([
      { metric: 'gpu', condition: 'gt', value: 90, unit: '%%', duration: 60 },
      { metric: 'cpu', condition: 'gte', value: 80, unit: '%', duration: 0 },
    ]);
    expect(payload.aggregation).toEqual({ enabled: true, windowMinutes: 12, maxGroupSize: 10 });
    expect(payload.deduplication).toEqual({ enabled: true, cooldownMinutes: 7 });
    expect(payload.escalation).toEqual([
      { level: 1, delayMinutes: 0, notifyChannels: ['dashboard'] },
      { level: 2, delayMinutes: 20, notifyChannels: ['dashboard', 'email'] },
      { level: 3, delayMinutes: 30, notifyChannels: ['dashboard'] },
    ]);
    expect(payload.targets).toEqual(['GPU-A100-01', 'GPU-H100-01']);

    // 提交后（新建模式）表单重置
    expect((screen.getByTestId('rule-name-input') as HTMLInputElement).value).toBe('');
    expect(screen.queryByText('CPU 熔断')).toBeNull();
  });

  it('升级策略：上限 3 条后添加按钮消失；仅剩 1 条时无删除按钮', () => {
    render(<CreateRuleModal {...baseProps()} />);
    expect(screen.getByTestId('add-escalation-btn')).toBeTruthy();
    fireEvent.click(screen.getByTestId('add-escalation-btn'));
    fireEvent.click(screen.getByTestId('add-escalation-btn'));
    // 3 条后不再显示添加
    expect(screen.queryByTestId('add-escalation-btn')).toBeNull();
    // L1/L2/L3 徽标
    expect(screen.getByText('L1')).toBeTruthy();
    expect(screen.getByText('L2')).toBeTruthy();
    expect(screen.getByText('L3')).toBeTruthy();
    // 删除 L3 → 回到 2 条，添加按钮恢复
    const l3Badge = screen.getByText('L3');
    const delBtn = l3Badge.parentElement!.querySelector('button') as HTMLButtonElement;
    fireEvent.click(delBtn);
    expect(screen.getByTestId('add-escalation-btn')).toBeTruthy();
  });

  it('通知渠道切换：全取消时回退为 dashboard；组合选择提交生效', () => {
    const props = baseProps();
    render(<CreateRuleModal {...props} />);
    // L1 默认含 dashboard → 取消后回退 dashboard（仍选中态）
    fireEvent.click(screen.getByTestId('channel-dashboard-0'));
    expect((screen.getByTestId('channel-dashboard-0').closest('button') as HTMLButtonElement).style.color).toContain('0, 212, 255');
    // 加 email → ['dashboard', 'email']
    fireEvent.click(screen.getByTestId('channel-email-0'));
    fireEvent.change(screen.getByTestId('rule-name-input'), { target: { value: '渠道规则' } });
    fireEvent.click(screen.getByTestId('submit-rule-btn'));
    const payload = props.onSubmit.mock.calls[0][0] as { escalation: { notifyChannels: string[] }[] };
    expect(payload.escalation[0].notifyChannels).toEqual(['dashboard', 'email']);
  });

  it('编辑模式：标题/全量回填/enabled 保留/保存后不重置表单', () => {
    const props = { ...baseProps(), editRule: EDIT_RULE };
    const { container } = render(<CreateRuleModal {...props} />);
    expect(container.querySelector('h2')?.textContent).toBe('编辑告警规则');
    expect((screen.getByTestId('rule-name-input') as HTMLInputElement).value).toBe('存储告警(编辑)');
    expect((screen.getByTestId('threshold-metric-0') as HTMLSelectElement).value).toBe('disk');
    expect((screen.getByTestId('threshold-condition-0') as HTMLSelectElement).value).toBe('gte');
    expect((screen.getByTestId('threshold-value-0') as HTMLInputElement).value).toBe('85');
    expect((screen.getByTestId('threshold-metric-1') as HTMLSelectElement).value).toBe('network');
    // 两行阈值 → 删除按钮出现
    expect(screen.getByTestId('remove-threshold-0')).toBeTruthy();
    // 聚合关闭 → 窗口字段隐藏；去重关闭 → 冷却隐藏
    expect((screen.getByTestId('agg-toggle') as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByTestId('agg-window-input')).toBeNull();
    expect((screen.getByTestId('dedup-toggle') as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByTestId('dedup-cooldown-input')).toBeNull();
    // 3 条升级 → 无添加按钮
    expect(screen.queryByTestId('add-escalation-btn')).toBeNull();
    // 提交按钮为「保存修改」
    expect(screen.getByTestId('submit-rule-btn').textContent).toBe('保存修改');

    fireEvent.change(screen.getByTestId('rule-name-input'), { target: { value: '改名后的规则' } });
    fireEvent.click(screen.getByTestId('submit-rule-btn'));
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
    const payload = props.onSubmit.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.name).toBe('改名后的规则');
    expect(payload.enabled).toBe(false); // 编辑模式保留原 enabled
    expect(payload.targets).toEqual(['NAS-01', 'NAS-02']);
    // 编辑模式不重置表单
    expect((screen.getByTestId('rule-name-input') as HTMLInputElement).value).toBe('改名后的规则');
  });

  it('编辑规则切换（不同 id）→ 表单重新回填；editRule 清空 → prevEditId 复位', () => {
    const props = { ...baseProps(), editRule: EDIT_RULE };
    const { rerender } = render(<CreateRuleModal {...props} />);
    expect((screen.getByTestId('rule-name-input') as HTMLInputElement).value).toBe('存储告警(编辑)');

    // 切换到另一条规则（不同 id）→ 回填新值
    const rule2: AlertRule = { ...EDIT_RULE, id: 'rule-888', name: '另一条规则' };
    rerender(<CreateRuleModal {...props} editRule={rule2} />);
    expect((screen.getByTestId('rule-name-input') as HTMLInputElement).value).toBe('另一条规则');

    // 关闭编辑（editRule=null）→ 表单保持，prevEditId 复位；再次打开同一 rule-777 → 重新回填
    rerender(<CreateRuleModal {...props} editRule={null} />);
    rerender(<CreateRuleModal {...props} editRule={EDIT_RULE} />);
    expect((screen.getByTestId('rule-name-input') as HTMLInputElement).value).toBe('存储告警(编辑)');
  });

  it('遮罩点击与右上角 X / 取消按钮 → onClose', () => {
    const props = baseProps();
    const { container } = render(<CreateRuleModal {...props} />);
    // 遮罩（overlay 自身）
    fireEvent.click(screen.getByTestId('create-rule-modal-overlay'));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    // 弹窗主体点击不关闭（stopPropagation）
    fireEvent.click(screen.getByTestId('create-rule-modal'));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    // X 按钮（header 内 title=关闭）
    fireEvent.click(container.querySelector('button[title="关闭"]')!);
    expect(props.onClose).toHaveBeenCalledTimes(2);
    // 取消按钮
    fireEvent.click(screen.getByTestId('cancel-btn'));
    expect(props.onClose).toHaveBeenCalledTimes(3);
  });
});

