/**
 * @file: follow-up-edit-dialog.test.tsx
 * @description: FollowUpEditDialog 组件深测 — 新建默认值/编辑回填/负责人联动/选择器四项/截止日期/提交 payload 生成（id/taskId/completedAt）/关闭
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[follow-up-edit-dialog],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from './rtl';
import { FollowUpEditDialog } from '../FollowUpEditDialog';
import type { FollowUpRecord, UserRecord } from '@yyc3-deepstack/core/types';

const USERS: UserRecord[] = [
  { id: 'usr-1', name: '张管理', username: 'admin', email: 'a@x', role: '超级管理员', status: 'online', lastLogin: '', sessions: 1, apiCalls: 1, locked: false },
  { id: 'usr-2', name: '李运维', username: 'ops_li', email: 'o@x', role: '运维工程师', status: 'online', lastLogin: '', sessions: 1, apiCalls: 1, locked: false },
];

const RECORD: FollowUpRecord = {
  id: 'fu-42',
  taskId: 'TASK-042',
  taskName: '温度告警处理',
  assignee: 'usr-2',
  assigneeName: '李运维',
  priority: 'high',
  status: 'in_progress',
  dueDate: 1_900_000_000_000,
  notes: '检查散热',
  category: 'maintenance',
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
};

const baseProps = () => ({
  isOpen: true,
  followUp: null as FollowUpRecord | null,
  users: USERS,
  onSave: vi.fn(),
  onClose: vi.fn(),
});

describe('FollowUpEditDialog', () => {
  beforeEach(() => {
    localStorage.clear();
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('isOpen=false → 渲染 null', () => {
    const { container } = render(<FollowUpEditDialog {...baseProps()} isOpen={false} />);
    expect(container.textContent).toBe('');
  });

  it('新建模式：标题/默认表单（负责人=users[0]、priority=medium、status=pending、category=maintenance）', () => {
    const { container } = render(<FollowUpEditDialog {...baseProps()} />);
    expect(container.querySelector('h2')?.textContent).toBe('新建跟进任务');
    expect(container.textContent).toContain('创建新的跟进任务');
    expect((screen.getByPlaceholderText('输入任务名称') as HTMLInputElement).value).toBe('');
    expect((screen.getByPlaceholderText('TASK-XXX') as HTMLInputElement).value).toBe('');
    // 负责人下拉选中 usr-1
    const selects = container.querySelectorAll('select');
    expect((selects[0] as HTMLSelectElement).value).toBe('usr-1');
    expect((selects[1] as HTMLSelectElement).value).toBe('medium');
    expect((selects[2] as HTMLSelectElement).value).toBe('pending');
    expect((selects[3] as HTMLSelectElement).value).toBe('maintenance');
    // 截止日期默认 7 天后（datetime-local 值）
    const dueInput = container.querySelector('input[type="datetime-local"]') as HTMLInputElement;
    expect(dueInput.value).toBeTruthy();
    // 提交按钮为「创建任务」
    expect(screen.getByText('创建任务')).toBeTruthy();
  });

  it('编辑模式：全量回填（taskName/taskId/assignee/priority/status/category/dueDate/notes）', () => {
    const { container } = render(<FollowUpEditDialog {...baseProps()} followUp={RECORD} />);
    expect(container.querySelector('h2')?.textContent).toBe('编辑跟进任务');
    expect((screen.getByPlaceholderText('输入任务名称') as HTMLInputElement).value).toBe('温度告警处理');
    expect((screen.getByPlaceholderText('TASK-XXX') as HTMLInputElement).value).toBe('TASK-042');
    const selects = container.querySelectorAll('select');
    expect((selects[0] as HTMLSelectElement).value).toBe('usr-2');
    expect((selects[1] as HTMLSelectElement).value).toBe('high');
    expect((selects[2] as HTMLSelectElement).value).toBe('in_progress');
    expect((selects[3] as HTMLSelectElement).value).toBe('maintenance');
    expect((screen.getByPlaceholderText('输入任务备注...') as HTMLTextAreaElement).value).toBe('检查散热');
    expect(screen.getByText('保存修改')).toBeTruthy();
  });

  it('编辑值随 followUp 变化回填（切换到 null → 回到新建默认）', () => {
    const props = baseProps();
    const { rerender, container } = render(<FollowUpEditDialog {...props} followUp={RECORD} />);
    expect((screen.getByPlaceholderText('输入任务名称') as HTMLInputElement).value).toBe('温度告警处理');
    rerender(<FollowUpEditDialog {...props} followUp={null} />);
    expect((screen.getByPlaceholderText('输入任务名称') as HTMLInputElement).value).toBe('');
    expect((selects(container)[1] as HTMLSelectElement).value).toBe('medium');
  });

  function selects(container: HTMLElement) {
    return Array.from(container.querySelectorAll('select'));
  }

  it('负责人切换：assigneeName 联动 users 表', () => {
    const props = baseProps();
    const { container } = render(<FollowUpEditDialog {...props} />);
    fireEvent.change(selects(container)[0], { target: { value: 'usr-2' } });
    fireEvent.change(screen.getByPlaceholderText('输入任务名称'), { target: { value: '新任务' } });
    fireEvent.click(screen.getByText('创建任务'));
    const payload = props.onSave.mock.calls[0][0] as FollowUpRecord;
    expect(payload.assignee).toBe('usr-2');
    expect(payload.assigneeName).toBe('李运维');
  });

  it('提交 payload（新建）：id 留空（由 slice.addFollowUp 统一生成）+ taskId 兜底生成 + createdAt=now + completedAt 条件', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    const now = Date.now();
    const props = baseProps();
    const { container } = render(<FollowUpEditDialog {...props} />);
    fireEvent.change(screen.getByPlaceholderText('输入任务名称'), { target: { value: '新任务A' } });
    // 状态改为 completed → completedAt 应写入
    fireEvent.change(selects(container)[2], { target: { value: 'completed' } });
    fireEvent.click(screen.getByText('创建任务'));
    expect(props.onSave).toHaveBeenCalledTimes(1);
    const payload = props.onSave.mock.calls[0][0] as FollowUpRecord;
    // 回归（缺陷修复）：新建模式 dialog 不再自造 id —— handleSave 以空 id 走 addFollowUp，
    // 避免对不存在 id 执行 updateFollowUp 导致新任务静默丢失
    expect(payload.id).toBe("");
    expect(payload.taskId).toMatch(/^TASK-\d+$/);
    expect(payload.taskName).toBe('新任务A');
    expect(payload.priority).toBe('medium');
    expect(payload.status).toBe('completed');
    expect(payload.category).toBe('maintenance');
    expect(payload.createdAt).toBe(now);
    expect(payload.updatedAt).toBe(now);
    expect(payload.completedAt).toBe(now);
    expect(payload.assigneeName).toBe('张管理');
    vi.useRealTimers();
  });

  it('提交 payload（编辑）：保留原 id/createdAt；未完成 → completedAt undefined', () => {
    const now = Date.now();
    const props = { ...baseProps(), followUp: RECORD };
    render(<FollowUpEditDialog {...props} />);
    fireEvent.click(screen.getByText('保存修改'));
    const payload = props.onSave.mock.calls[0][0] as FollowUpRecord;
    expect(payload.id).toBe('fu-42');
    expect(payload.taskId).toBe('TASK-042');
    expect(payload.createdAt).toBe(1_700_000_000_000);
    // updatedAt 在提交瞬间取值（渲染与点击间隔数 ms）
    expect(payload.updatedAt).toBeGreaterThanOrEqual(now);
    expect(payload.updatedAt).toBeLessThanOrEqual(now + 1000);
    expect(payload.completedAt).toBeUndefined();
    // 编辑表单不重置
    expect((screen.getByPlaceholderText('输入任务名称') as HTMLInputElement).value).toBe('温度告警处理');
  });

  it('表单编辑联动：优先级/分类/备注/截止日期变更进入 payload', () => {
    const props = baseProps();
    const { container } = render(<FollowUpEditDialog {...props} />);
    fireEvent.change(screen.getByPlaceholderText('输入任务名称'), { target: { value: '参数化任务' } });
    fireEvent.change(selects(container)[1], { target: { value: 'critical' } });
    fireEvent.change(selects(container)[3], { target: { value: 'security' } });
    fireEvent.change(screen.getByPlaceholderText('输入任务备注...'), { target: { value: '备注X' } });
    const due = container.querySelector('input[type="datetime-local"]') as HTMLInputElement;
    fireEvent.change(due, { target: { value: '2031-06-01T12:30' } });
    fireEvent.click(screen.getByText('创建任务'));
    const payload = props.onSave.mock.calls[0][0] as FollowUpRecord;
    expect(payload.priority).toBe('critical');
    expect(payload.category).toBe('security');
    expect(payload.notes).toBe('备注X');
    expect(payload.dueDate).toBe(new Date('2031-06-01T12:30').getTime());
  });

  it('取消按钮与 X → onClose', () => {
    const props = baseProps();
    const { container } = render(<FollowUpEditDialog {...props} />);
    fireEvent.click(screen.getByText('取消'));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(container.querySelector('button.p-2') as HTMLButtonElement);
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });
});
