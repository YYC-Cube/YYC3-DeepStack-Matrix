/**
 * @file: components-FamilyUISettings.test.tsx
 * @description: FamilyUISettings 组件测试 — 生态链路（智能测通/告警/自动修复）/外观偏好（pills+toggle→store）
 *   /通知设置/数据管理（导出/导入/清除/恢复默认/存储概览）；链路导航走 react-router MemoryRouter
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[ui-settings],[component],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { MemoryRouter } from 'react-router';
import { FamilyUISettings } from '../components/FamilyUISettings';
import { useFamilySettingsSlice } from '../store/family-settings-slice';
import { BUILTIN_PROVIDERS, useProviderSlice } from '@yyc3-deepstack/store/provider-slice';

const renderWithRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

/** 恢复 slices 默认种子（模块级 zustand 单例 → setState 手动重置） */
function resetSlices() {
  const s = useFamilySettingsSlice.getState();
  useFamilySettingsSlice.setState({
    voiceProfiles: [], voiceConversations: [], commMessages: [],
    uiConfig: s.uiConfig, modelAssignments: s.modelAssignments,
    providerKeys: {}, musicWorks: [],
  });
  useProviderSlice.setState({
    providers: BUILTIN_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    configuredModels: [], ollamaModels: [], ollamaLoading: false, ollamaError: null,
    activeModelId: null, testingIds: [],
  });
}

/** 驱动 fake timers（测通/修复的延迟链） */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  localStorage.clear();
  resetSlices();
  cleanup();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('FamilyUISettings', () => {
  it('默认生态链路 tab：标题/13 个模块节点/一键测通/数据流向图', () => {
    renderWithRouter(<FamilyUISettings />);
    expect(screen.getByText('AI Family 生态控制中心')).toBeTruthy();
    expect(screen.getByText('UI 偏好 · 生态链路 · 智能测通 · 数据管理')).toBeTruthy();
    // Tab 按钮
    for (const t of ['生态链路', '外观偏好', '通知设置', '数据管理']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    // 13 个模块节点（名称）
    const nodes = [
      '家族首页', 'Family中心', '家人对话', '家人热线', '文娱中心', '全家活动',
      '学习成长', '音乐空间', '成长轨迹', '模型控制', '语音系统', '数据中心', '通信中心',
    ];
    nodes.forEach((n) => expect(screen.getByText(n)).toBeTruthy());
    // 操作按钮
    expect(screen.getByText('一键智能测通 (13 模块)')).toBeTruthy();
    expect(screen.getByText('AI Family 生态模块链路')).toBeTruthy();
    expect(screen.getByText('0/13 已检测')).toBeTruthy();
    // 数据流向
    expect(screen.getByText('生态数据流向')).toBeTruthy();
    expect(screen.getByText('用户输入')).toBeTruthy();
    expect(screen.getByText('数据存储')).toBeTruthy();
  });

  it('一键智能测通：全部链路 ok → 全链路健康 + 13/13 已检测（fake timers + random 桩）', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // 无 5% 随机故障，延迟固定 450ms
    renderWithRouter(<FamilyUISettings />);
    fireEvent.click(screen.getByText('一键智能测通 (13 模块)'));
    await advance(30000);
    expect(screen.getByText('13/13 已检测')).toBeTruthy();
    expect(screen.getByText('全链路健康')).toBeTruthy();
    // 计数徽标：13 ok
    expect(screen.getByText('13')).toBeTruthy();
    // 单链路状态信息（带延迟）
    expect(screen.getAllByText(/链路正常/).length).toBeGreaterThanOrEqual(1);
    // 无 warn/error → 无自动修复按钮
    expect(screen.queryByText(/自动修复/)).toBeNull();
  });

  it('链路测试 warn（存储 >500KB）→ 自动修复恢复 ok', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    // 通信中心 storageKey 写入 600KB 数据
    localStorage.setItem('yyc3-family-comm-messages', 'x'.repeat(600 * 1024));
    renderWithRouter(<FamilyUISettings />);
    // 单链路测试（通信中心卡片的「测试链路」按钮）
    const commNode = screen.getByText('通信中心').closest('div.group') as HTMLElement;
    fireEvent.click(commNode.querySelector('button[title="测试链路"]') as HTMLButtonElement);
    expect(screen.getByText('测试中...')).toBeTruthy();
    await advance(3000);
    expect(screen.getByText(/存储占用较高/)).toBeTruthy();
    expect(screen.getByText(/600\.0KB/)).toBeTruthy();
    // 自动修复按钮出现
    fireEvent.click(screen.getByText(/自动修复 \(1\)/));
    await advance(2000);
    // 修复后 status ok、message 已修复（保留 latency/storageSize 附注）
    expect(screen.getByText(/已修复/)).toBeTruthy();
  });

  it('外观偏好：动画速度/信息密度/语言 pills 与开关写入 store', () => {
    renderWithRouter(<FamilyUISettings />);
    fireEvent.click(screen.getByText('外观偏好'));
    expect(screen.getByText('动画与交互')).toBeTruthy();
    // 动画速度 → 快速
    fireEvent.click(screen.getByText('快速'));
    expect(useFamilySettingsSlice.getState().uiConfig.animationSpeed).toBe('fast');
    // 信息密度 → 展开
    fireEvent.click(screen.getByText('展开'));
    expect(useFamilySettingsSlice.getState().uiConfig.infoDensity).toBe('expanded');
    // 默认展开卡片 toggle
    fireEvent.click(screen.getByText('默认展开卡片').closest('.flex')!.querySelector('button') as HTMLButtonElement);
    expect(useFamilySettingsSlice.getState().uiConfig.defaultExpandCards).toBe(true);
    // 显示离线家人 toggle 关
    fireEvent.click(screen.getByText('显示离线家人').closest('.flex')!.querySelector('button') as HTMLButtonElement);
    expect(useFamilySettingsSlice.getState().uiConfig.showOfflineMembers).toBe(false);
    // 语言 → English
    fireEvent.click(screen.getByText('English'));
    expect(useFamilySettingsSlice.getState().uiConfig.locale).toBe('en-US');
    // 家人排序 chips（8 位）
    expect(screen.getByText('拖拽排序功能开发中')).toBeTruthy();
    expect(screen.getAllByText('千行').length).toBeGreaterThan(0);
  });

  it('通知设置：整点关爱/每日播报/声音/自动已读 toggles + 消息保留天数 pill', () => {
    renderWithRouter(<FamilyUISettings />);
    fireEvent.click(screen.getByText('通知设置'));
    expect(screen.getByText('通知偏好')).toBeTruthy();
    fireEvent.click(screen.getByText('启用通知').closest('.flex')!.querySelector('button') as HTMLButtonElement);
    expect(useFamilySettingsSlice.getState().uiConfig.notificationsEnabled).toBe(false);
    fireEvent.click(screen.getByText('整点关爱播报').closest('.flex')!.querySelector('button') as HTMLButtonElement);
    expect(useFamilySettingsSlice.getState().uiConfig.hourlyCareEnabled).toBe(false);
    fireEvent.click(screen.getByText('声音效果').closest('.flex')!.querySelector('button') as HTMLButtonElement);
    expect(useFamilySettingsSlice.getState().uiConfig.soundEnabled).toBe(false);
    fireEvent.click(screen.getByText('自动标记已读').closest('.flex')!.querySelector('button') as HTMLButtonElement);
    expect(useFamilySettingsSlice.getState().uiConfig.autoMarkRead).toBe(true);
    // 消息保留 → 90天
    fireEvent.click(screen.getByText('90天'));
    expect(useFamilySettingsSlice.getState().uiConfig.messageRetentionDays).toBe(90);
  });

  it('数据管理：存储概览空态；持久化后解析 persist 信封展示 7 个数据域条目', async () => {
    // resetSlices 的 setState 会经 persist 中间件立即落盘 → 再清一次键以获得空态
    localStorage.clear();
    const view = renderWithRouter(<FamilyUISettings />);
    fireEvent.click(screen.getByText('数据管理'));
    expect(screen.getByText('存储概览')).toBeTruthy();
    expect(screen.getByText('暂无存储数据')).toBeTruthy();
    expect(screen.getByText(/总计/).textContent).toMatch(/总计 0\.0KB/);
    view.unmount();
    // 写入 persist 键（模拟一次 store set 后的落盘，落盘格式为 {state:{...}} 信封）→ 重挂载
    useFamilySettingsSlice.getState().setUIConfig({ soundEnabled: false });
    expect(localStorage.getItem('yyc3-family-settings')).toBeTruthy();
    const view2 = renderWithRouter(<FamilyUISettings />);
    fireEvent.click(screen.getByText('数据管理'));
    // 修复后：getStorageStats 解析 persist 信封取 state 字段（兼容平铺格式）→
    // 7 个数据域条目非空，空态消失，总计为信封整体大小
    expect(screen.queryByText('暂无存储数据')).toBeNull();
    for (const label of [
      'ui-config', 'model-assignments', 'provider-keys', 'comm-messages',
      'voice-profiles', 'voice-conversations', 'd-music-works',
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText(/总计/).textContent).toMatch(/总计 \d+\.\dKB/);
    view2.unmount();
    void view;
  });

  it('数据管理：全量导出（Blob→a.download）与清除全部/恢复默认设置', async () => {
    const { container } = renderWithRouter(<FamilyUISettings />);
    fireEvent.click(screen.getByText('数据管理'));
    // 导出
    fireEvent.click(screen.getByText('全量导出'));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    // 清除全部 → 状态提示 + store 清空（modelAssignments → []）
    fireEvent.click(screen.getByText('清除全部'));
    expect(screen.getByText('已清除所有 AI Family 数据')).toBeTruthy();
    expect(useFamilySettingsSlice.getState().modelAssignments).toEqual([]);
    // 恢复默认设置 → uiConfig 回默认
    useFamilySettingsSlice.getState().setUIConfig({ animationSpeed: 'slow' });
    fireEvent.click(screen.getByText('恢复默认设置'));
    expect(screen.getByText('UI 偏好已恢复默认')).toBeTruthy();
    expect(useFamilySettingsSlice.getState().uiConfig.animationSpeed).toBe('normal');
    void container;
  });

  it('数据管理：全量导入（v2.0 envelope）→ 成功导入数据 + uiConfig 生效', async () => {
    const created: HTMLInputElement[] = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === 'input') { created.push(el as HTMLInputElement); }
      return el;
    });
    renderWithRouter(<FamilyUISettings />);
    fireEvent.click(screen.getByText('数据管理'));
    fireEvent.click(screen.getByText('全量导入'));
    expect(created.length).toBe(1);
    expect(created[0].accept).toBe('.json');
    const envelope = JSON.stringify({
      version: '2.0',
      data: { 'yyc3-family-ui-config': { animationSpeed: 'fast', locale: 'en-US' } },
    });
    const file = new File([envelope], 'backup.json', { type: 'application/json' });
    await act(async () => {
      created[0].onchange?.({ target: { files: [file] } } as unknown as Event);
    });
    await waitFor(() => {
      expect(screen.getByText('成功导入数据')).toBeTruthy();
    });
    expect(useFamilySettingsSlice.getState().uiConfig.animationSpeed).toBe('fast');
    expect(useFamilySettingsSlice.getState().uiConfig.locale).toBe('en-US');
  });
});
