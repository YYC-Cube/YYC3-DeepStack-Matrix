/**
 * @file: top-bar.test.tsx
 * @description: TopBar 组件测试 — 桌面三态（搜索/通知/用户菜单/终端）/移动端抽屉手风琴导航/ghost 徽标/模拟数据标识/连接状态集成
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[top-bar],[router],[i18n],[test]
 */
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { TopBar } from '../TopBar';
import type { ConnectionState } from '@yyc3-deepstack/core/types';

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc-probe">{loc.pathname}</div>;
}

interface TopBarTestProps {
  connectionState: ConnectionState;
  isSimulated?: boolean;
  reconnectCount: number;
  lastSyncTime: string;
  onReconnect: () => void;
  isMobile: boolean;
  isTablet: boolean;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onLogout: () => void;
  userEmail: string;
  userRole: string;
  onToggleTerminal?: () => void;
  onOpenCommandPalette?: () => void;
}

const baseProps: TopBarTestProps = {
  connectionState: 'connected',
  reconnectCount: 2,
  lastSyncTime: '10:00:00',
  onReconnect: vi.fn(),
  isMobile: false,
  isTablet: false,
  mobileMenuOpen: false,
  onToggleMobileMenu: vi.fn(),
  onLogout: vi.fn(),
  userEmail: 'admin@cloudpivot.local',
  userRole: 'admin',
};

function renderTopBar(overrides: Partial<TopBarTestProps> = {}, initialPath = '/') {
  const props = { ...baseProps, ...overrides };
  const utils = render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <TopBar {...props} />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { props, ...utils };
}

describe('TopBar 桌面端', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('桌面品牌 CP-IM + v3.2；移动端品牌 YYC³；ghost 徽标随 localStorage 出没', () => {
    const { unmount } = renderTopBar();
    expect(screen.getByTestId('brand-name').textContent).toBe('CP-IM');
    expect(screen.getByText('v3.2')).toBeTruthy();
    expect(screen.queryByText('GHOST')).toBeNull();
    unmount();

    localStorage.setItem('yyc3_ghost', '1');
    renderTopBar();
    expect(screen.getByText('GHOST')).toBeTruthy();
    expect(screen.getByTestId('brand-name').textContent).toBe('CP-IM');
  });

  it('isSimulated：桌面显示「模拟数据」徽标；移动端不显示', () => {
    const { unmount } = renderTopBar({ isSimulated: true });
    expect(screen.getByText('模拟数据')).toBeTruthy();
    unmount();
    renderTopBar({ isSimulated: true, isMobile: true });
    expect(screen.queryByText('模拟数据')).toBeNull();
  });

  it('搜索框 readOnly：聚焦触发 onOpenCommandPalette 并展开宽度', () => {
    const onOpenCommandPalette = vi.fn();
    renderTopBar({ onOpenCommandPalette });
    const input = screen.getByTestId('search-input') as HTMLInputElement;
    expect(input.getAttribute('placeholder')).toBe('搜索页面、功能、操作...');
    expect(input.readOnly).toBe(true);
    fireEvent.focus(input);
    expect(onOpenCommandPalette).toHaveBeenCalledTimes(1);
    expect(input.closest('div')?.className).toContain('w-64');
  });

  it('桌面终端按钮：仅桌面 + 传入回调时出现，点击触发', () => {
    const onToggleTerminal = vi.fn();
    const { unmount } = renderTopBar({ onToggleTerminal });
    fireEvent.click(screen.getByTitle('集成终端 (Ctrl+`)'));
    expect(onToggleTerminal).toHaveBeenCalledTimes(1);
    unmount();
    // 移动端无终端按钮
    renderTopBar({ onToggleTerminal, isMobile: true });
    expect(screen.queryByTitle('集成终端 (Ctrl+`)')).toBeNull();
  });

  it('连接状态集成：connected 显示「实时连接」；disconnected 透传重连回调', () => {
    const onReconnect = vi.fn();
    const { unmount } = renderTopBar({ connectionState: 'connected', onReconnect });
    expect(screen.getByText('实时连接')).toBeTruthy();
    unmount();
    renderTopBar({ connectionState: 'disconnected', onReconnect });
    // TopBar 内嵌 compact 态：整块 chip 即重连按钮
    fireEvent.click(screen.getByTitle('已断开 | 上次同步: 10:00:00'));
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('通知徽标数字 3；点铃铛开通知面板（3 条 + 相对时间插值）；点外部关闭', async () => {
    const { container } = renderTopBar();
    expect(screen.getByTestId('notification-badge').textContent).toBe('3');
    expect(screen.queryByText('通知')).toBeNull();

    // 铃铛按钮 = 徽标所在按钮
    fireEvent.click(screen.getByTestId('notification-badge').closest('button')!);
    await waitFor(() => {
      expect(screen.getByText('通知')).toBeTruthy();
    });
    expect(screen.getByText('GPU-A100-03 推理延迟异常')).toBeTruthy();
    expect(screen.getByText('2 分钟前')).toBeTruthy();
    expect(screen.getByText('LLaMA-70B 部署完成')).toBeTruthy();
    expect(screen.getByText('15 分钟前')).toBeTruthy();
    expect(screen.getByText('1 小时前')).toBeTruthy();
    void container;

    // 点击外部（document mousedown）关闭
    fireEvent(document, new MouseEvent('mousedown', { bubbles: true }));
    await waitFor(() => {
      expect(screen.queryByText('通知')).toBeNull();
    });
  });

  it('用户菜单：头像缩写/邮箱名/角色标签/菜单项导航/退出登录', async () => {
    const onLogout = vi.fn();
    const { props } = renderTopBar({ onLogout });

    expect(screen.getByTestId('user-initials').textContent).toBe('AD');
    fireEvent.click(screen.getByTestId('user-avatar-btn'));

    // 桌面菜单展开
    expect(await waitFor(() => screen.getByText('admin@cloudpivot.local'.split('@')[0]))).toBeTruthy();
    expect(screen.getByText('用户管理', { selector: 'button' })).toBeTruthy();
    // 菜单按钮：用户管理 → navigate /users 并收起菜单
    const menuBtns = screen.getAllByText('用户管理').map((el) => el.closest('button')!);
    fireEvent.click(menuBtns[menuBtns.length - 1]);
    expect(screen.getByTestId('loc-probe').textContent).toBe('/users');
    await waitFor(() => {
      // 菜单收起后「退出登录」（菜单内）消失
      expect(screen.queryByText('退出登录', { selector: 'button' })).toBeNull();
    });

    // 再开菜单点退出
    fireEvent.click(screen.getByTestId('user-avatar-btn'));
    const logoutBtn = screen.getAllByText('退出登录').map((el) => el.closest('button')!).pop()!;
    fireEvent.click(logoutBtn);
    expect(onLogout).toHaveBeenCalledTimes(1);
    void props;
  });

  it('developer 角色：菜单角色标签显示「开发指南」', async () => {
    renderTopBar({ userRole: 'developer' });
    fireEvent.click(screen.getByTestId('user-avatar-btn'));
    await waitFor(() => {
      expect(screen.getByText('开发指南')).toBeTruthy();
    });
  });

  it('桌面 userRole 标签兜底：空角色显示通用「用户」标签，不再与 admin 同标签', async () => {
    renderTopBar({ userRole: '' });
    fireEvent.click(screen.getByTestId('user-avatar-btn'));
    await waitFor(() => {
      // 修复前：空角色兜底 t("nav.userMgmt") → 与 admin 同显「用户管理」；
      // 修复后：通用兜底 t("userMgmt.colUser") → 角色标签为「用户」
      expect(screen.getByText('用户')).toBeTruthy();
    });
    // 「用户管理」仅剩菜单项 1 处（角色标签不再复用 admin 文案）
    expect(screen.getAllByText('用户管理')).toHaveLength(1);
  });

  it('点击外部关闭用户菜单（document mousedown）', async () => {
    renderTopBar();
    fireEvent.click(screen.getByTestId('user-avatar-btn'));
    await waitFor(() => {
      expect(screen.getByText('系统设置')).toBeTruthy();
    });
    fireEvent(document, new MouseEvent('mousedown', { bubbles: true }));
    await waitFor(() => {
      expect(screen.queryByText('系统设置')).toBeNull();
    });
  });

  it('品牌 Logo 点击返回首页', () => {
    renderTopBar({}, '/users');
    fireEvent.click(screen.getByTestId('brand-name'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/');
  });
});

describe('TopBar 移动端抽屉', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it('汉堡按钮切换抽屉；抽屉内用户卡/搜索/语言切换/退出登录；开启时锁定 body 滚动', async () => {
    const onToggleMobileMenu = vi.fn();
    const onLogout = vi.fn();
    const { container } = renderTopBar({
      isMobile: true,
      mobileMenuOpen: true,
      onToggleMobileMenu,
      onLogout,
    });

    // 品牌 = YYC³（移动端）
    expect(screen.getByTestId('brand-name').textContent).toBe('YYC³');
    // body 滚动锁定
    expect(document.body.style.overflow).toBe('hidden');
    // 抽屉用户卡 + 移动搜索 + 退出
    expect(await waitFor(() => screen.getByTestId('mobile-search-input'))).toBeTruthy();
    expect(container.textContent).toContain('admin');
    expect(container.textContent).toContain('在线');
    expect(container.textContent).toContain('简体中文');
    const logoutBtn = screen.getAllByText('退出登录').map((el) => el.closest('button')!).pop()!;
    fireEvent.click(logoutBtn);
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(onToggleMobileMenu).toHaveBeenCalledTimes(1);
  });

  it('初始路由所在分类自动展开；点击其他分类头切换手风琴；点击子项导航并收起抽屉', async () => {
    const onToggleMobileMenu = vi.fn();
    renderTopBar({ isMobile: true, mobileMenuOpen: true, onToggleMobileMenu }, '/data-monitoring');

    // monitor 分类默认展开（子项可见）
    expect(await waitFor(() => screen.getByText('数据监控'))).toBeTruthy();
    // ops 分类未展开
    expect(screen.queryByText('文件管理')).toBeNull();

    // 点击 ops 分类头 → 展开运维管理子项；monitor 子项经退出动画移除
    fireEvent.click(screen.getByText('运维管理'));
    await waitFor(() => {
      expect(screen.getByText('文件管理')).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.queryByText('数据监控')).toBeNull();
    });

    // 点击子项 → 导航 + onToggleMobileMenu（收起抽屉）
    fireEvent.click(screen.getByText('文件管理'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/files');
    expect(onToggleMobileMenu).toHaveBeenCalledTimes(1);
  });

  it('分类头激活态：当前路由所在分类高亮 + 活动点', async () => {
    const { container } = renderTopBar({ isMobile: true, mobileMenuOpen: true }, '/users');
    // 注：角色标签（userRole=admin → 用户管理）与手风琴子项同名，用唯一的「操作审计」探测 admin 分类展开
    await waitFor(() => {
      expect(screen.getByText('操作审计')).toBeTruthy();
    });
    // admin 分类标题带高亮色
    const adminHeader = screen.getByText('系统管理').closest('button')!;
    expect(adminHeader.className).toContain('text-[#00d4ff]');
    // 活动指示点（hasActive）
    expect(adminHeader.querySelector('.bg-\\[\\#00d4ff\\]')).toBeTruthy();
    void container;
  });

  it('移动端连接状态：微型色点 title = state；抽屉内显示「离线」', async () => {
    const { container } = renderTopBar({ isMobile: true, mobileMenuOpen: true, connectionState: 'disconnected' }, '/users');
    const dot = container.querySelector('div[title="disconnected"]');
    expect(dot).toBeTruthy();
    await waitFor(() => {
      expect(container.textContent).toContain('离线');
    });
  });
});
