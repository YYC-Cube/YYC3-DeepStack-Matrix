/**
 * @file: components-FamilyCommCenter.test.tsx
 * @description: FamilyCommCenter 组件测试 — 样例消息种子/成员与类型过滤/搜索/发送+AI 自动回复(fake timers)
 *   /全部已读/删除/清空/导出/分页加载更早消息
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[comm-center],[component],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { FamilyCommCenter } from '../components/FamilyCommCenter';
import { useFamilySettingsSlice, type FamilyMessage } from '../store/family-settings-slice';

/** 恢复 slices 默认种子（模块级 zustand 单例 → setState 手动重置） */
function resetSlices() {
  useFamilySettingsSlice.setState({
    voiceProfiles: [], voiceConversations: [], commMessages: [],
    uiConfig: useFamilySettingsSlice.getState().uiConfig,
    modelAssignments: useFamilySettingsSlice.getState().modelAssignments,
    providerKeys: {}, musicWorks: [],
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  localStorage.clear();
  resetSlices();
  cleanup();
  // jsdom 未实现 scrollIntoView（新消息自动滚动用）
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('FamilyCommCenter', () => {
  it('默认渲染：样例消息种子(10)/统计头部/成员栏/类型过滤/日期分组', () => {
    const { container } = render(<FamilyCommCenter />);
    expect(screen.getByText('Family 通信中心')).toBeTruthy();
    expect(container.textContent).toContain('10 条消息 · 7 条未读');
    expect(container.textContent).toContain('人在线');
    expect(screen.getByText('通信就绪')).toBeTruthy();
    // 成员栏（全部 + 8 位家人）—「全部」在成员栏与类型过滤行各出现一次
    expect(screen.getAllByText('全部').length).toBe(2);
    for (const n of ['千行', '万物', '先知', '伯乐', '天枢', '守护', '宗师', '灵韵']) {
      expect(screen.getAllByText(n).length).toBeGreaterThan(0);
    }
    // 类型过滤按钮
    for (const t of ['公告', '警报', '心跳']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    // 样例消息内容 + 日期分组（2026-03-10）
    expect(screen.getByText('全家早会通知：今日由先知主持晨间巡检，请各位家人准时参加。')).toBeTruthy();
    expect(container.textContent).toContain('3月10日');
    // @全家 徽标
    expect(screen.getAllByText('@全家').length).toBeGreaterThanOrEqual(1);
    // 已读双勾
    // 已读图标为 CheckCheck svg，无文本节点
  });

  it('类型过滤：警报 → 仅 1 条（msg-002）', () => {
    const { container } = render(<FamilyCommCenter />);
    fireEvent.click(screen.getByText('警报'));
    expect(screen.getByText('天枢，凌晨3:17检测到一次异常端口扫描，已自动封禁。详细报告已存档。')).toBeTruthy();
    expect(screen.queryByText('全家早会通知：今日由先知主持晨间巡检，请各位家人准时参加。')).toBeNull();
    expect(container.textContent).toContain('共 1 条');
    // 回到全部（类型过滤行内的全部按钮）
    fireEvent.click(container.querySelector('div[class*="gap-1.5"][class*="my-3"] button') as HTMLButtonElement);
    expect(container.textContent).toContain('共 10 条');
  });

  it('成员过滤：先知 → from/to 先知或 @全家（7 条）', () => {
    const { container } = render(<FamilyCommCenter />);
    fireEvent.click(screen.getAllByText('先知').filter((el) => el.closest('button'))[0]);
    expect(container.textContent).toContain('共 7 条');
    expect(screen.getByText('先知，昨晚的数据分析显示内存使用率有上升趋势，你看看这个趋势线。')).toBeTruthy();
    // 宙 msg-002 (sentinel→meta-oracle) 不显示
    expect(screen.queryByText(/异常端口扫描/)).toBeNull();
  });

  it('搜索：展开搜索栏 → 命中 1 条 + 结果计数', () => {
    const { container } = render(<FamilyCommCenter />);
    fireEvent.click(screen.getByTitle('搜索'));
    const input = screen.getByPlaceholderText('搜索消息内容或家人名称...');
    fireEvent.change(input, { target: { value: '端口扫描' } });
    expect(container.textContent).toContain('1 条结果');
    expect(screen.getByText(/异常端口扫描/)).toBeTruthy();
    // 清空搜索
    fireEvent.click(screen.getByTitle('清除搜索'));
    expect(container.textContent).not.toContain('1 条结果');
  });

  it('发送消息：立即上屏（今天分组）+ 定时 AI 自动回复两条（fake timers）', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const { container } = render(<FamilyCommCenter />);
    const input = screen.getByPlaceholderText('输入消息...') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '全体注意，今晚 8 点演练' } });
    fireEvent.click(screen.getByTitle('发送'));
    // 消息立即入库并显示
    const msgs = useFamilySettingsSlice.getState().commMessages;
    expect(msgs).toHaveLength(11);
    expect(msgs[10].content).toBe('全体注意，今晚 8 点演练');
    expect(msgs[10].from).toBe('meta-oracle');
    expect(input.value).toBe('');
    expect(container.textContent).toContain('今天');
    // 自动回复：500ms 后调度 2 位响应者（800ms / 1400ms）
    await advance(600);
    await advance(900); // 1500 → 第一条回复（navigator）
    expect(useFamilySettingsSlice.getState().commMessages).toHaveLength(12);
    await advance(700); // 2200 → 第二条回复（thinker）
    const finalMsgs = useFamilySettingsSlice.getState().commMessages;
    expect(finalMsgs).toHaveLength(13);
    const replyFroms = [finalMsgs[11].from, finalMsgs[12].from].sort();
    expect(replyFroms).toEqual(['navigator', 'thinker']);
  });

  it('全部已读：未读数归零', () => {
    const { container } = render(<FamilyCommCenter />);
    expect(container.textContent).toContain('7 条未读');
    fireEvent.click(screen.getByTitle('全部已读'));
    expect(container.textContent).toContain('0 条未读');
    const msgs = useFamilySettingsSlice.getState().commMessages;
    expect(msgs.every((m) => m.read)).toBe(true);
  });

  it('删除消息：气泡删除按钮移除对应消息', () => {
    const { container } = render(<FamilyCommCenter />);
    expect(container.textContent).toContain('10 条消息');
    const delBtn = screen.getAllByTitle('删除消息')[0];
    fireEvent.click(delBtn);
    expect(useFamilySettingsSlice.getState().commMessages).toHaveLength(9);
    expect(container.textContent).toContain('9 条消息');
  });

  it('清空全部：空态展示', () => {
    render(<FamilyCommCenter />);
    fireEvent.click(screen.getByTitle('清空全部'));
    expect(useFamilySettingsSlice.getState().commMessages).toHaveLength(0);
    expect(screen.getByText('暂无消息')).toBeTruthy();
  });

  it('导出记录：Blob→a.download 链路', () => {
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:comm'), configurable: true, writable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(), configurable: true, writable: true,
    });
    render(<FamilyCommCenter />);
    fireEvent.click(screen.getByTitle('导出记录'));
    expect(anchorClick).toHaveBeenCalled();
  });

  it('分页：>30 条消息时出现加载更早按钮，点击后全部可见', () => {
    const many: FamilyMessage[] = Array.from({ length: 40 }, (_, i) => ({
      id: `m-${i}`,
      from: 'meta-oracle',
      to: 'all',
      content: `批量消息 ${i}`,
      timestamp: '2026-03-10T08:00:00',
      type: 'text',
      read: true,
    }));
    useFamilySettingsSlice.setState({ commMessages: many });
    const { container } = render(<FamilyCommCenter />);
    // 默认显示最近 30 条
    expect(container.textContent).toContain('加载更早的消息 (10 条)');
    expect(screen.getByText('批量消息 39')).toBeTruthy();
    expect(screen.queryByText('批量消息 0')).toBeNull();
    fireEvent.click(screen.getByText(/加载更早的消息/));
    expect(screen.getByText('批量消息 0')).toBeTruthy();
    expect(screen.queryByText(/加载更早的消息/)).toBeNull();
  });
});
