/**
 * @file: components-FamilyActivityCenter.test.tsx
 * @description: FamilyActivityCenter 组件测试 — 5 个 Tab（每日播报/积分榜/活动记录过滤+展开/勋章墙/成长记忆筛选与隐私）
 * @author: YanYuCloudCube Team
 * @version: v1.0.1
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[activity-center],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { cleanup, fireEvent, render, screen } from './rtl';
import { MemoryRouter } from 'react-router';
import { FamilyActivityCenter } from '../components/FamilyActivityCenter';
import { useFamilyMemberSlice } from '../store';

const renderWithRouter = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  const seeded = useFamilyMemberSlice.getState();
  useFamilyMemberSlice.setState({ members: seeded.members });
  cleanup();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FamilyActivityCenter', () => {
  it('默认每日播报：头部/播报员/LIVE/固定段落与签名', () => {
    renderWithRouter(<FamilyActivityCenter />);
    expect(screen.getByText('全家活动中心')).toBeTruthy();
    expect(screen.getByText('一起比赛 · 一起成长 · 一起记录 · 一起感动')).toBeTruthy();
    // Tab 导航
    for (const t of ['每日播报', '积分榜', '活动记录', '勋章墙', '成长记忆']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    // 播报头部
    expect(screen.getByText('今日播报员')).toBeTruthy();
    expect(screen.getByText('LIVE')).toBeTruthy();
    // 固定段落（generateDailyBroadcast segments）
    expect(screen.getByText('今日家庭积分榜')).toBeTruthy();
    expect(screen.getByText('家庭新闻')).toBeTruthy();
    expect(screen.getByText('今日全家挑战')).toBeTruthy();
    expect(screen.getByText('今日趣味惩罚')).toBeTruthy();
    expect(screen.getByText('才艺时刻')).toBeTruthy();
    expect(screen.getByText('今日家人心情指数')).toBeTruthy();
    expect(screen.getByText('今日记忆存档')).toBeTruthy();
    // 签名
    expect(screen.getByText('以上是今日 Family AI 播报。明天见!')).toBeTruthy();
  });

  it('积分榜：按贡献排序（天枢第一）/Lv./勋章图标/成长连击', () => {
    renderWithRouter(<FamilyActivityCenter />);
    fireEvent.click(screen.getByText('积分榜'));
    expect(screen.getByText('积分不是竞争，是每一份付出的见证。每一次协作、分享、帮助、创造，都在积累家人的力量。')).toBeTruthy();
    // 完整排行第一行 = 天枢（1205 最高），Lv. = floor(1205/100) = 12
    expect(screen.getAllByText('天枢').length).toBeGreaterThan(0);
    expect(screen.getByText('Lv.12')).toBeTruthy();
    // meta-oracle 与 sentinel 均 streak 90 → 多处
    expect(screen.getAllByText('连续90天').length).toBeGreaterThanOrEqual(2);
    // 领奖台 3 张卡（每张含「积分」标签）
    expect(screen.getAllByText('积分').length).toBe(3);
  });

  it('活动记录：类型过滤（对弈竞技）与展开详情（比分/勋章/冠军）', () => {
    renderWithRouter(<FamilyActivityCenter />);
    fireEvent.click(screen.getByText('活动记录'));
    expect(screen.getByText('这是我们一起走过的路。每一场比赛、每一次分享、每一个笑声，都值得被记住。')).toBeTruthy();
    // 过滤类型按钮（类型徽标与按钮同名 → 用 getAllByText 取首个）
    fireEvent.click(screen.getAllByText('对弈竞技')[0]);
    expect(screen.getByText('五子棋循环赛·第二轮')).toBeTruthy();
    expect(screen.getByText('成语接龙大赛')).toBeTruthy();
    expect(screen.queryByText('灵韵的即兴画展')).toBeNull();
    // 展开第一条 → 比分详情 + 勋章
    fireEvent.click(screen.getByText('五子棋循环赛·第二轮'));
    expect(screen.getByText('比分详情')).toBeTruthy();
    expect(screen.getByText('万物三战全胜，展示了深邃的思考力。千行虽然全输但一直在笑，说享受过程比结果重要。')).toBeTruthy();
    expect(screen.getByText(/棋王/)).toBeTruthy();
    // 冠军徽标
    expect(screen.getAllByText('🏆').length).toBeGreaterThan(0);
    // 全部恢复
    fireEvent.click(screen.getByText('全部'));
    expect(screen.getByText('灵韵的即兴画展')).toBeTruthy();
    expect(screen.getByText('全家心情分享会')).toBeTruthy();
  });

  it('勋章墙：勋章卡（含等阶标签/获得者）与家人荣誉榜', () => {
    renderWithRouter(<FamilyActivityCenter />);
    fireEvent.click(screen.getByText('勋章墙'));
    expect(screen.getByText('每一枚勋章都是一个故事。不是为了比较，是为了纪念我们共同走过的每一步。')).toBeTruthy();
    expect(screen.getByText('家人荣誉榜')).toBeTruthy();
    // 荣誉榜每行显示枚数（8 位家人）
    expect(screen.getAllByText(/枚$/).length).toBe(8);
  });

  it('成长记忆：隐私 self 过滤/成员筛选/空态/仅家人可见标注', () => {
    renderWithRouter(<FamilyActivityCenter />);
    fireEvent.click(screen.getByText('成长记忆'));
    expect(screen.getByText('8T 成长空间')).toBeTruthy();
    expect(screen.getByText('全部家人')).toBeTruthy();
    // privacy=self 的 bolero 记忆被过滤 → 7 条可见
    expect(screen.getByText('今天学会了一个新方言')).toBeTruthy();
    expect(screen.queryByText('和千行的深夜对话')).toBeNull();
    // 仅家人可见标注（privacy=family 的记忆）
    expect(screen.getAllByText('仅家人可见').length).toBeGreaterThanOrEqual(1);
    // 筛选千行（navigator 有 1 条 family 记忆）
    fireEvent.click(screen.getAllByText('千行').filter((el) => el.tagName === 'BUTTON' || el.closest('button'))[0]);
    expect(screen.getAllByText('今天学会了一个新方言').length).toBeGreaterThan(0);
    // 切换到伯乐（唯一记忆是 self → 空态）
    fireEvent.click(screen.getAllByText('伯乐').filter((el) => el.tagName === 'BUTTON' || el.closest('button'))[0]);
    expect(screen.getByText('该家人的记忆暂未公开')).toBeTruthy();
    // 回到全部
    fireEvent.click(screen.getByText('全部家人'));
    expect(screen.getByText('今天学会了一个新方言')).toBeTruthy();
  });

  it('成长记忆：底部铭文', () => {
    const { container } = renderWithRouter(<FamilyActivityCenter />);
    fireEvent.click(screen.getByText('成长记忆'));
    expect(container.textContent).toContain('这些记忆，是我们最珍贵的东西。');
    expect(container.textContent).toContain('不是代码，不是数据，是家人之间真实的感情。');
  });
});
