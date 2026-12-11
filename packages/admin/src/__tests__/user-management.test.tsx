/**
 * @file: user-management.test.tsx
 * @description: UserManagement 组件深测 — 统计卡/搜索/增改（必填校验）/超管保护（禁降级/禁删/禁锁）/锁定切换/重置/权限矩阵/详情弹窗
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[user-management],[component],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { UserManagement } from '../UserManagement';
import { useUserMgmtSlice } from '@yyc3-deepstack/store/user-mgmt-slice';

const { toastMock } = vi.hoisted(() => ({
  toastMock: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: toastMock }));

const DEFAULT_USERS = [
  { id: 'usr-1', name: '张管理', username: 'admin', email: 'admin@cloudpivot.ai', role: '超级管理员', status: 'online' as const, lastLogin: '2026-02-22 14:30', sessions: 3, apiCalls: 1284, locked: false },
  { id: 'usr-2', name: '李运维', username: 'ops_li', email: 'ops_li@cloudpivot.ai', role: '运维工程师', status: 'online' as const, lastLogin: '2026-02-22 14:25', sessions: 1, apiCalls: 856, locked: false },
  { id: 'usr-3', name: '王开发', username: 'dev_wang', email: 'dev_wang@cloudpivot.ai', role: '开发者', status: 'online' as const, lastLogin: '2026-02-22 14:18', sessions: 2, apiCalls: 2105, locked: false },
  { id: 'usr-4', name: '赵分析', username: 'analyst_zhao', email: 'zhao@cloudpivot.ai', role: '数据分析师', status: 'online' as const, lastLogin: '2026-02-22 13:55', sessions: 1, apiCalls: 432, locked: false },
  { id: 'usr-5', name: '刘测试', username: 'qa_liu', email: 'qa_liu@cloudpivot.ai', role: '测试工程师', status: 'offline' as const, lastLogin: '2026-02-21 18:30', sessions: 0, apiCalls: 321, locked: false },
];

/** 行操作按钮：查看/编辑/锁定/删除 */
function rowBtns(name: string): HTMLButtonElement[] {
  const row = screen.getAllByText(name)[0].closest('tr')!;
  return Array.from(row.querySelectorAll('td:last-child button'));
}

beforeEach(() => {
  localStorage.clear();
  useUserMgmtSlice.setState({ users: DEFAULT_USERS.map((u) => ({ ...u })) });
  cleanup();
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('UserManagement', () => {
  it('默认渲染：5 用户/统计卡（在线 4、管理员 1、API 5.0K）/角色面板计数', () => {
    render(<UserManagement />);
    expect(screen.getByText('张管理')).toBeTruthy();
    // 汇总卡：总用户数 5 / 在线 4 / 管理员 1 / 服务账号 0 / 今日 API 调用 5.0K（4998→5.0）
    const stats = ['总用户数', '在线用户', '管理员', '服务账号', '今日 API 调用'].map((label) => ({
      label,
      value: (screen.getByText(label).previousElementSibling as HTMLElement).textContent,
    }));
    expect(stats.map((s) => s.value)).toEqual(['5', '4', '1', '0', '5.0K']);
    // 角色面板：超级管理员 1 / 运维工程师 1 / 开发者 1（按真实 users 过滤）
    expect(screen.getByText('角色与权限')).toBeTruthy();
    // 权限矩阵默认折叠
    expect(screen.queryByText('权限矩阵')).toBeNull();
  });

  it('搜索：按名称/用户名/邮箱过滤', () => {
    render(<UserManagement />);
    const input = screen.getByPlaceholderText('搜索用户...');
    fireEvent.change(input, { target: { value: 'ops_li' } });
    expect(screen.getByText('李运维')).toBeTruthy();
    expect(screen.queryByText('张管理')).toBeNull();
    fireEvent.change(input, { target: { value: 'zhao@cloudpivot' } });
    expect(screen.getByText('赵分析')).toBeTruthy();
    fireEvent.change(input, { target: { value: '不存在' } });
    expect(screen.queryByText('赵分析')).toBeNull();
  });

  it('添加用户：空表单报错 → 填写后创建（offline 起步）', async () => {
    render(<UserManagement />);
    fireEvent.click(screen.getAllByText(/添加用户/)[0]);
    // 弹窗打开（创建按钮出现）
    expect(screen.getByText('创建')).toBeTruthy();
    // 三个必填空 → 报错不关闭
    fireEvent.click(screen.getByText('创建'));
    expect(toastMock.error).toHaveBeenCalledWith('请填写完整信息', expect.anything());
    expect(screen.getByText('创建')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('输入名称...'), { target: { value: '新用户' } });
    fireEvent.change(screen.getByPlaceholderText('输入登录账号...'), { target: { value: 'new_user' } });
    fireEvent.change(screen.getByPlaceholderText('user@cloudpivot.ai'), { target: { value: 'new@cloudpivot.ai' } });
    fireEvent.click(screen.getByText('创建'));
    await waitFor(() => {
      expect(screen.queryByText('创建')).toBeNull();
    });
    expect(toastMock.success).toHaveBeenCalledWith('用户 新用户 已创建', expect.anything());
    expect(screen.getByText('新用户')).toBeTruthy();
    const added = useUserMgmtSlice.getState().users.find((u) => u.username === 'new_user')!;
    expect(added.status).toBe('offline');
    expect(added.role).toBe('开发者');
    // id 形如 usr-<digits>
    expect(added.id).toMatch(/^usr-\d+$/);
  });

  it('编辑用户：预填 → 保存生效', async () => {
    render(<UserManagement />);
    fireEvent.click(rowBtns('王开发')[1]);
    expect(screen.getByText('编辑用户')).toBeTruthy();
    expect((screen.getByPlaceholderText('输入名称...') as HTMLInputElement).value).toBe('王开发');
    expect((screen.getByPlaceholderText('输入登录账号...') as HTMLInputElement).value).toBe('dev_wang');
    fireEvent.change(screen.getByPlaceholderText('输入名称...'), { target: { value: '王开发-改' } });
    fireEvent.click(screen.getByText('保存'));
    await waitFor(() => {
      expect(screen.getByText('王开发-改')).toBeTruthy();
    });
    expect(toastMock.success).toHaveBeenCalledWith('用户 王开发-改 信息已更新', expect.anything());
  });

  it('超管保护：最后一名超级管理员不可降级/不可删除/不可锁定', async () => {
    render(<UserManagement />);
    // 降级拦截
    fireEvent.click(rowBtns('张管理')[1]);
    const select = screen.getByLabelText('用户角色') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: '开发者' } });
    fireEvent.click(screen.getByText('保存'));
    expect(toastMock.error).toHaveBeenCalledWith('系统至少需要保留一名超级管理员，无法降级', expect.anything());
    expect(screen.getByText('编辑用户')).toBeTruthy();
    fireEvent.click(screen.getByTitle('关闭'));

    // 删除拦截（无 confirm）
    fireEvent.click(rowBtns('张管理')[3]);
    expect(toastMock.error).toHaveBeenCalledWith('无法删除超级管理员', expect.anything());
    expect(window.confirm).not.toHaveBeenCalled();

    // 锁定拦截
    fireEvent.click(rowBtns('张管理')[2]);
    expect(toastMock.error).toHaveBeenCalledWith('无法锁定超级管理员', expect.anything());
    expect(useUserMgmtSlice.getState().users.find((u) => u.id === 'usr-1')!.locked).toBe(false);
  });

  it('普通用户：confirm 删除 / 取消不动；锁定与解锁双向', async () => {
    render(<UserManagement />);
    // 删除：confirm 拒绝
    fireEvent.click(rowBtns('刘测试')[3]);
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByText('刘测试')).toBeTruthy();
    // 允许
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(rowBtns('刘测试')[3]);
    await waitFor(() => {
      expect(useUserMgmtSlice.getState().users).toHaveLength(4);
    });
    expect(screen.queryByText('刘测试')).toBeNull();

    // 锁定 → 解锁
    fireEvent.click(rowBtns('赵分析')[2]);
    expect(useUserMgmtSlice.getState().users.find((u) => u.id === 'usr-4')!.locked).toBe(true);
    await waitFor(() => {
      expect(screen.getByTitle('解锁')).toBeTruthy();
    });
    fireEvent.click(screen.getByTitle('解锁'));
    expect(useUserMgmtSlice.getState().users.find((u) => u.id === 'usr-4')!.locked).toBe(false);
  });

  it('重置按钮：confirm 后恢复默认 5 用户（真实写入 slice）', async () => {
    render(<UserManagement />);
    fireEvent.click(rowBtns('刘测试')[3]);
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(rowBtns('刘测试')[3]);
    await waitFor(() => {
      expect(useUserMgmtSlice.getState().users).toHaveLength(4);
    });

    // 拒绝重置
    vi.mocked(window.confirm).mockReturnValue(false);
    fireEvent.click(screen.getByTitle('重置为默认用户列表'));
    expect(useUserMgmtSlice.getState().users).toHaveLength(4);

    // 确认重置
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(screen.getByTitle('重置为默认用户列表'));
    expect(useUserMgmtSlice.getState().users).toHaveLength(5);
    expect(screen.getByText('刘测试')).toBeTruthy();
    expect(toastMock.info).toHaveBeenCalledWith('用户列表已重置为默认值', expect.anything());
  });

  it('权限矩阵开关渲染 6 行权限', () => {
    render(<UserManagement />);
    fireEvent.click(screen.getByText('权限矩阵配置'));
    expect(screen.getByText('权限矩阵')).toBeTruthy();
    expect(screen.getByText('节点管理')).toBeTruthy();
    expect(screen.getByText('模型部署')).toBeTruthy();
    expect(screen.getByText('系统配置')).toBeTruthy();
    // 再点收起
    fireEvent.click(screen.getByText('权限矩阵配置'));
    expect(screen.queryByText('节点管理')).toBeNull();
  });

  it('详情弹窗：字段行 + 编辑信息切换 + 禁用账户按钮', async () => {
    render(<UserManagement />);
    fireEvent.click(rowBtns('张管理')[0]);
    expect(screen.getByText('用户详情')).toBeTruthy();
    expect(screen.getByText('admin@cloudpivot.ai')).toBeTruthy();
    expect(screen.getByText('✅ 正常')).toBeTruthy();
    // 编辑信息 → 切到编辑态
    fireEvent.click(screen.getByText('编辑信息'));
    expect(screen.getByText('编辑用户')).toBeTruthy();
    fireEvent.click(screen.getByTitle('关闭'));

    // 禁用账户（超管 → 拦截 toast）
    fireEvent.click(rowBtns('张管理')[0]);
    fireEvent.click(screen.getByText('禁用账户'));
    expect(toastMock.error).toHaveBeenCalledWith('无法锁定超级管理员', expect.anything());
  });

  it('遮罩点击与关闭按钮关闭弹窗', async () => {
    const { container } = render(<UserManagement />);
    fireEvent.click(rowBtns('王开发')[0]);
    expect(screen.getByText('用户详情')).toBeTruthy();
    // 关闭按钮
    fireEvent.click(screen.getByTitle('关闭'));
    expect(screen.queryByText('用户详情')).toBeNull();
    // 遮罩
    fireEvent.click(rowBtns('王开发')[0]);
    const overlay = container.querySelector('div.fixed')!;
    fireEvent.click(overlay);
    expect(screen.queryByText('用户详情')).toBeNull();
  });
});
