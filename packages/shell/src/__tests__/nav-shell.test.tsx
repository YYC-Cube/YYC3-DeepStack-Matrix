/**
 * @file: nav-shell.test.tsx
 * @description: Sidebar（展开/折叠/Flyout/激活分类）+ BottomNav（4 主 Tab/更多抽屉/路由联动）+ NotFound（404/导航回退）+ NavRegistry 契约
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[sidebar],[bottom-nav],[not-found],[router],[test]
 */
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { BottomNav } from '../BottomNav';
import { NAV_CATEGORIES, SIDEBAR_COLLAPSED_W, SIDEBAR_EXPANDED_W, Sidebar, navItems } from '../Sidebar';
import { NotFound } from '../NotFound';

/** 当前路由探针（断言 navigate 生效） */
function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc-probe">{loc.pathname}</div>;
}

function renderAt(ui: React.ReactElement, initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="*" element={<>{ui}<LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

/* ══════════════ NavRegistry 契约 ══════════════ */
describe('NavRegistry（NAV_CATEGORIES / navItems）', () => {
  it('7 大分类，全部 path 以 / 开头且唯一', () => {
    expect(NAV_CATEGORIES).toHaveLength(7);
    const paths = NAV_CATEGORIES.flatMap((c) => c.children.map((ch) => ch.path));
    expect(paths.every((p) => p.startsWith('/'))).toBe(true);
    expect(new Set(paths).size).toBe(paths.length);
    // 每个分类均有 labelKey 与子项
    for (const cat of NAV_CATEGORIES) {
      expect(cat.labelKey).toBeTruthy();
      expect(cat.children.length).toBeGreaterThan(0);
    }
  });

  it('navItems 扁平化与分类子项一一对应', () => {
    const total = NAV_CATEGORIES.reduce((s, c) => s + c.children.length, 0);
    expect(navItems).toHaveLength(total);
    expect(navItems[0]).toEqual({ label: 'nav.dataMonitor', path: '/data-monitoring' });
  });

  it('常量宽度：折叠 52 / 展开 208', () => {
    expect(SIDEBAR_COLLAPSED_W).toBe(52);
    expect(SIDEBAR_EXPANDED_W).toBe(208);
  });
});

/* ══════════════ Sidebar ══════════════ */
describe('Sidebar', () => {
  afterEach(() => cleanup());

  it('展开模式：分类与全部子项直接可见；当前路由所在分类带高亮指示', () => {
    const { container } = renderAt(<Sidebar collapsed={false} onToggle={() => {}} />, '/data-monitoring');

    // 分类标题（"AI Family" 同时命中分类标签与子项标签 → 至少 2 处）
    expect(screen.getByText('监控中心')).toBeTruthy();
    expect(screen.getByText('运维管理')).toBeTruthy();
    expect(screen.getAllByText('AI Family').length).toBeGreaterThanOrEqual(2);
    // 子项直接展开渲染
    expect(screen.getByTestId('nav-item-nav.dataMonitor')).toBeTruthy();
    expect(screen.getByTestId('nav-item-nav.fileManager')).toBeTruthy();
    expect(screen.getByTestId('nav-item-nav.configCenter')).toBeTruthy();
    // monitor 分类激活（左侧指示条 + /data-monitoring 子项激活态）
    expect(screen.getByTestId('nav-cat-monitor').querySelector('.bg-\\[\\#00d4ff\\]')).toBeTruthy();
    const activeItem = screen.getByTestId('nav-item-nav.dataMonitor');
    expect(activeItem.className).toContain('bg-[rgba(0,212,255,0.08)]');
    // 宽度 = 展开
    expect(container.firstElementChild?.getAttribute('style')).toContain(`${SIDEBAR_EXPANDED_W}`);
    // 品牌区
    expect(screen.getByText('YYC³')).toBeTruthy();
    // 折叠按钮：展开态显示「收起」
    expect(screen.getByText('收起')).toBeTruthy();
    expect(screen.getByTestId('sidebar-toggle-btn').getAttribute('title')).toBe('折叠侧边栏');
  });

  it('展开模式点击子项：navigate 到目标路由', () => {
    renderAt(<Sidebar collapsed={false} onToggle={() => {}} />, '/data-monitoring');
    fireEvent.click(screen.getByTestId('nav-item-nav.fileManager'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/files');
  });

  it('展开模式点击分类头：导航到该分类第一个子项', () => {
    renderAt(<Sidebar collapsed={false} onToggle={() => {}} />, '/data-monitoring');
    fireEvent.click(screen.getByTestId('nav-cat-dev'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/design-system');
  });

  it('首页 "/" 归属 ai-family 分类高亮；未匹配路由回落 monitor 分类', () => {
    const { unmount } = renderAt(<Sidebar collapsed={false} onToggle={() => {}} />, '/');
    expect(screen.getByTestId('nav-cat-ai-family').querySelector('.bg-\\[\\#00d4ff\\]')).toBeTruthy();
    unmount();
    renderAt(<Sidebar collapsed={false} onToggle={() => {}} />, '/unknown-path');
    expect(screen.getByTestId('nav-cat-monitor').querySelector('.bg-\\[\\#00d4ff\\]')).toBeTruthy();
  });

  it('折叠模式：子项隐藏、hover 出 Flyout、180ms 防抖后关闭、点击 Flyout 子项导航', async () => {
    vi.useFakeTimers();
    const { container } = renderAt(<Sidebar collapsed onToggle={() => {}} />, '/data-monitoring');

    // 子项不可见
    expect(screen.queryByTestId('nav-item-nav.fileManager')).toBeNull();
    expect(screen.queryByText('监控中心')).toBeNull();
    // 宽度 = 折叠
    expect(container.firstElementChild?.getAttribute('style')).toContain(`${SIDEBAR_COLLAPSED_W}`);
    expect(screen.getByTestId('sidebar-toggle-btn').getAttribute('title')).toBe('展开侧边栏');

    // hover monitor 分类 → Flyout 立即出现
    fireEvent.mouseEnter(screen.getByTestId('nav-cat-monitor'));
    expect(screen.getByTestId('flyout-nav-item-nav.dataMonitor')).toBeTruthy();
    expect(screen.getByTestId('flyout-nav-item-nav.alertRules')).toBeTruthy();

    // hover Flyout 本体 → 取消关闭定时器
    fireEvent.mouseLeave(screen.getByTestId('nav-cat-monitor'));
    const flyout = screen.getByTestId('flyout-nav-item-nav.dataMonitor').closest('div.relative');
    fireEvent.mouseEnter(flyout!);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByTestId('flyout-nav-item-nav.dataMonitor')).toBeTruthy();

    // 点击 Flyout 子项导航 + 路由变化关闭 Flyout
    fireEvent.click(screen.getByTestId('flyout-nav-item-nav.alertRules'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/alerts');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByTestId('flyout-nav-item-nav.alertRules')).toBeNull();
    vi.useRealTimers();
  });

  it('折叠模式 mouseLeave：180ms 后 Flyout 关闭（防抖）', async () => {
    vi.useFakeTimers();
    renderAt(<Sidebar collapsed onToggle={() => {}} />, '/data-monitoring');
    fireEvent.mouseEnter(screen.getByTestId('nav-cat-monitor'));
    expect(screen.getByTestId('flyout-nav-item-nav.dataMonitor')).toBeTruthy();

    fireEvent.mouseLeave(screen.getByTestId('nav-cat-monitor'));
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByTestId('flyout-nav-item-nav.dataMonitor')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180);
    });
    expect(screen.queryByTestId('flyout-nav-item-nav.dataMonitor')).toBeNull();
    vi.useRealTimers();
  });

  it('折叠按钮：onToggle 回调触发', () => {
    const onToggle = vi.fn();
    renderAt(<Sidebar collapsed onToggle={onToggle} />, '/');
    fireEvent.click(screen.getByTestId('sidebar-toggle-btn'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('品牌区点击返回首页', () => {
    renderAt(<Sidebar collapsed={false} onToggle={() => {}} />, '/files');
    fireEvent.click(screen.getByText('YYC³'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/');
  });
});

/* ══════════════ BottomNav ══════════════ */
describe('BottomNav', () => {
  afterEach(() => cleanup());

  it('4 主 Tab + 更多：首页 Tab 激活态（顶部光条），其余灰态', () => {
    const { container } = renderAt(<BottomNav />, '/');

    expect(screen.getByTestId('primary-tab-nav.aiFamily')).toBeTruthy();
    expect(screen.getByTestId('primary-tab-bottomNav.followUp')).toBeTruthy();
    expect(screen.getByTestId('primary-tab-bottomNav.operations')).toBeTruthy();
    expect(screen.getByTestId('primary-tab-bottomNav.patrol')).toBeTruthy();
    expect(screen.getByTestId('bottom-nav-more-btn')).toBeTruthy();
    // 激活光条
    const active = screen.getByTestId('primary-tab-nav.aiFamily');
    expect(active.querySelector('.bg-\\[\\#00d4ff\\]')).toBeTruthy();
    // 更多按钮未激活时带「小点」提示
    expect(screen.getByTestId('bottom-nav-more-btn').querySelector('.w-1\\.5')).toBeTruthy();
    expect(container.textContent).toContain('更多');
  });

  it('点击主 Tab 导航', () => {
    renderAt(<BottomNav />, '/');
    fireEvent.click(screen.getByTestId('primary-tab-bottomNav.patrol'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/patrol');
  });

  it('「更多」抽屉：挂载后立即打开不被误关（路由 effect 首挂修复回归）；显示 7 分类网格；点击子项导航并自动关闭抽屉', async () => {
    renderAt(<BottomNav />, '/');
    // 修复前：挂载即调度 setTimeout(0) 关闭 — 与挂载后立即点开抽屉竞态误关；
    // 修复后挂载不调度关闭，立即点开应保持打开
    fireEvent.click(screen.getByTestId('bottom-nav-more-btn'));
    expect(await waitFor(() => screen.getByText('运维管理'))).toBeTruthy();

    // 等过宏任务边界，确认无挂载期遗留定时器误关抽屉
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByText('运维管理')).toBeTruthy();

    expect(screen.getByText('监控中心')).toBeTruthy();
    expect(screen.getByText('AI 智能')).toBeTruthy();
    expect(screen.getByText('业务空间')).toBeTruthy();
    expect(screen.getByText('开发工具')).toBeTruthy();
    expect(screen.getByText('系统管理')).toBeTruthy();
    // 子项网格
    expect(screen.getByText('文件管理')).toBeTruthy();
    expect(screen.getByText('数据监控')).toBeTruthy();

    // 点击子项 → 导航 + 抽屉关闭（路由变化 effect setTimeout(0)，仅路由变化后触发）
    fireEvent.click(screen.getByText('文件管理'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/files');
    await waitFor(() => {
      expect(screen.queryByText('运维管理')).toBeNull();
    });
  });

  it('抽屉遮罩点击与 X 按钮均可关闭', async () => {
    const { container } = renderAt(<BottomNav />, '/');
    // 挂载不再调度关闭 → 立即打开
    fireEvent.click(screen.getByTestId('bottom-nav-more-btn'));
    await waitFor(() => {
      expect(screen.getByText('运维管理')).toBeTruthy();
    });
    // X 按钮
    const closeBtn = container.querySelector('.fixed.bottom-0 button')!;
    fireEvent.click(closeBtn);
    await waitFor(() => {
      expect(screen.queryByText('运维管理')).toBeNull();
    });

    // 遮罩
    fireEvent.click(screen.getByTestId('bottom-nav-more-btn'));
    await waitFor(() => {
      expect(screen.getByText('运维管理')).toBeTruthy();
    });
    fireEvent.click(container.querySelector('div.fixed.inset-0')!);
    await waitFor(() => {
      expect(screen.queryByText('运维管理')).toBeNull();
    });
  });

  it('位于「更多」板块路由时：更多按钮显示激活光条、小点消失', async () => {
    renderAt(<BottomNav />, '/files');
    const moreBtn = screen.getByTestId('bottom-nav-more-btn');
    await waitFor(() => {
      expect(moreBtn.querySelector('.bg-\\[\\#00d4ff\\]')).toBeTruthy();
    });
    expect(moreBtn.querySelector('.w-1\\.5')).toBeNull();
  });
});

/* ══════════════ NotFound ══════════════ */
describe('NotFound', () => {
  afterEach(() => cleanup());

  it('渲染 404 大字/标题/描述/当前路径/页脚', () => {
    const { container } = renderAt(<NotFound />, '/definitely-missing');

    expect(container.querySelector('h1')?.textContent).toBe('404');
    expect(screen.getByText('页面未找到')).toBeTruthy();
    expect(screen.getByText('请求的路径在 YYC³ Matrix Dashboard 中不存在。')).toBeTruthy();
    expect(container.querySelector('code')?.textContent).toBe('/definitely-missing');
    expect(screen.getByText('YYC³ Cloud Intelli-Matrix · 404 NOT_FOUND')).toBeTruthy();
    expect(screen.getByText('返回上页')).toBeTruthy();
    expect(screen.getByText('返回首页')).toBeTruthy();
  });

  it('返回首页按钮 navigate("/")；两按钮 hover 态样式切换不崩溃', () => {
    renderAt(<NotFound />, '/missing');
    const back = screen.getByText('返回上页');
    const home = screen.getByText('返回首页');
    // mouseEnter/mouseLeave 直接改写 style（分支覆盖）
    fireEvent.mouseEnter(back);
    fireEvent.mouseLeave(back);
    fireEvent.mouseEnter(home);
    fireEvent.mouseLeave(home);
    fireEvent.click(home);
    expect(screen.getByTestId('loc-probe').textContent).toBe('/');
  });

  it('返回上页按钮 navigate(-1) 回到历史上一条', () => {
    render(
      <MemoryRouter initialEntries={['/first', '/second', '/missing']} initialIndex={2}>
        <Routes>
          <Route path="*" element={<><NotFound /><LocationProbe /></>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText('返回上页'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/second');
  });
});
