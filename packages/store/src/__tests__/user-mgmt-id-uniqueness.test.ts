/**
 * @file: user-mgmt-id-uniqueness.test.ts
 * @description: user-mgmt-slice 建号 id 唯一性回归 — 同毫秒批量 addUser 不得产生重复 id
 *               （CI flake 根因：usr-${Date.now()} 重复 → toggleLock 按 id 批量翻转错乱）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [store],[user-mgmt],[id-uniqueness],[regression]
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUserMgmtSlice } from '../user-mgmt-slice';

const baseUser = {
  name: '批量用户',
  username: 'batch_user',
  email: 'batch@cloudpivot.ai',
  role: '测试工程师',
  status: 'online' as const,
  lastLogin: '',
  sessions: 0,
  apiCalls: 0,
  locked: false,
};

beforeEach(() => {
  useUserMgmtSlice.setState({ users: useUserMgmtSlice.getInitialState().users });
  vi.restoreAllMocks();
});

describe('user-mgmt-slice id 唯一性', () => {
  it('同毫秒批量建号 → id 全唯一（Date.now 冻结也不碰撞）', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    for (let i = 1; i <= 5; i++) {
      useUserMgmtSlice.getState().addUser({ ...baseUser, username: `batch_user_${i}` });
    }
    const batch = useUserMgmtSlice.getState().users.filter((u) => u.username.startsWith('batch_user_'));
    expect(batch).toHaveLength(5);
    expect(new Set(batch.map((u) => u.id)).size).toBe(5);
  });

  it('批量锁定逐个生效（重复 id 场景的回归）', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    for (let i = 1; i <= 3; i++) {
      useUserMgmtSlice.getState().addUser({ ...baseUser, username: `batch_user_${i}` });
    }
    const batch = useUserMgmtSlice.getState().users.filter((u) => u.username.startsWith('batch_user_'));
    batch.forEach((u) => useUserMgmtSlice.getState().toggleLock(u.id));
    for (const u of batch) {
      const updated = useUserMgmtSlice.getState().users.find((x) => x.id === u.id);
      expect(updated?.locked, `${u.username} 应被锁定`).toBe(true);
    }
  });

  it('toggleLock 只影响目标 id（唯一性保障下的作用域）', () => {
    useUserMgmtSlice.getState().addUser({ ...baseUser, username: 'solo_user' });
    const solo = useUserMgmtSlice.getState().users.find((u) => u.username === 'solo_user')!;
    useUserMgmtSlice.getState().toggleLock(solo.id);
    const others = useUserMgmtSlice.getState().users.filter((u) => u.id !== solo.id);
    expect(others.every((u) => u.locked === false)).toBe(true);
  });
});
