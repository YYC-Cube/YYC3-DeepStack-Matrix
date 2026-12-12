/**
 * @file: layout.test.tsx
 * @description: Layout 集成测试 — 桌面/移动视口装配/快捷键全链路（⌘K/Ctrl+`/Esc）/命令面板与终端开合/Outlet 路由内容
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[layout],[integration],[keyboard-shortcuts],[test]
 */
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { Layout } from '../Layout';
import { useUIPrefsSlice } from '@yyc3-deepstack/store/ui-prefs-slice';

/* ── WebSocket 数据打桩（Layout 自身 + TopBar + AIAssistant 速览共用）── */
vi.mock('@yyc3-deepstack/store/use-websocket-data', () => ({
  useWebSocketData: () => ({
    connectionState: 'connected',
    isSimulated: false,
    reconnectCount: 0,
    lastSyncTime: '10:00:00',
    liveQPS: 4200,
    liveLatency: 95.3,
    manualReconnect: () => {},
  }),
}));

/** fetch 桩：provider-slice 模块加载定时器（经 AIAssistant 引入） */
const fetchMock = vi.fn(async () => new Response(JSON.stringify({ models: [] }), { status: 200 }));

beforeAll(async () => {
  vi.stubGlobal('fetch', fetchMock);
  Element.prototype.scrollIntoView = vi.fn();
  // jsdom 未实现 matchMedia（admin/useInstallPrompt + PWA 判断）
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: () => false,
    })),
  });
  await new Promise((r) => setTimeout(r, 300));
});

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc-probe">{loc.pathname}</div>;
}

function PageProbe() {
  return <div>probe-page-content</div>;
}

function renderLayout(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="*" element={<><PageProbe /><LocationProbe /></>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('Layout 桌面端', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    useUIPrefsSlice.setState({ aiFloatPosition: { x: 100, y: 100 }, terminalHeight: 300 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('桌面装配：CP-IM 品牌/折叠侧栏/AI 浮球/页面内容/无 BottomNav', () => {
    const { container } = renderLayout('/');

    expect(screen.getByTestId('brand-name').textContent).toBe('CP-IM');
    expect(screen.getByTestId('ai-assistant-float-btn')).toBeTruthy();
    expect(screen.getByText('probe-page-content')).toBeTruthy();
    expect(screen.getByTestId('loc-probe').textContent).toBe('/');
    // 侧栏存在（collapsed 默认 true → 无子项直出）
    expect(screen.getByTestId('nav-cat-monitor')).toBeTruthy();
    expect(screen.queryByTestId('nav-item-nav.dataMonitor')).toBeNull();
    // 桌面无底部导航
    expect(screen.queryByTestId('bottom-nav-more-btn')).toBeNull();
    // 容器高度铺满
    expect(container.querySelector('.h-screen')).toBeTruthy();
  });

  it('侧栏折叠开关（Layout 内 onToggle 链路）', async () => {
    renderLayout('/');
    expect(screen.queryByTestId('nav-item-nav.dataMonitor')).toBeNull();
    fireEvent.click(screen.getByTestId('sidebar-toggle-btn'));
    // 展开 → 子项直出
    await waitFor(() => {
      expect(screen.getByTestId('nav-item-nav.dataMonitor')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('sidebar-toggle-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('nav-item-nav.dataMonitor')).toBeNull();
    });
  });

  it('聚焦搜索框打开命令面板；Esc 关闭；⌘/Ctrl+K 亦可打开', async () => {
    renderLayout('/');

    fireEvent.focus(screen.getByTestId('search-input'));
    expect(screen.getByTestId('command-palette')).toBeTruthy();

    // Esc（全局快捷键链路）
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('command-palette')).toBeNull();
    });

    // Ctrl+K（jsdom platform 非 Mac → Ctrl 修饰）
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(screen.getByTestId('command-palette')).toBeTruthy();

    // 面板内查询 + Enter 导航（Outlet 路由联动）
    fireEvent.change(screen.getByTestId('palette-input'), { target: { value: '一键跟进' } });
    fireEvent.keyDown(screen.getByTestId('palette-input'), { key: 'Enter' });
    expect(screen.getByTestId('loc-probe').textContent).toBe('/follow-up');
    await waitFor(() => {
      expect(screen.queryByTestId('command-palette')).toBeNull();
    });
  });

  it('Ctrl+` 切换集成终端开合（全局快捷键）', async () => {
    renderLayout('/');
    expect(screen.queryByText('cpim-cli v3.2.0')).toBeNull();

    fireEvent.keyDown(document, { key: '`', ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByText('cpim-cli v3.2.0')).toBeTruthy();
    });

    // 再次 Ctrl+` 关闭
    fireEvent.keyDown(document, { key: '`', ctrlKey: true });
    await waitFor(() => {
      expect(screen.queryByText('cpim-cli v3.2.0')).toBeNull();
    });
  });

  it('Esc 一键关闭全部浮层（终端 + 面板同时打开）', async () => {
    renderLayout('/');
    fireEvent.focus(screen.getByTestId('search-input'));
    fireEvent.keyDown(document, { key: '`', ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByText('cpim-cli v3.2.0')).toBeTruthy();
    });
    expect(screen.getByTestId('command-palette')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByText('cpim-cli v3.2.0')).toBeNull();
      expect(screen.queryByTestId('command-palette')).toBeNull();
    });
  });

  it('终端按钮（TopBar 桌面）与快捷键操作同一终端状态', async () => {
    renderLayout('/');
    fireEvent.click(screen.getByTitle('集成终端 (Ctrl+`)'));
    await waitFor(() => {
      expect(screen.getByText('cpim-cli v3.2.0')).toBeTruthy();
    });
    fireEvent.click(screen.getByTitle('关闭终端'));
    await waitFor(() => {
      expect(screen.queryByText('cpim-cli v3.2.0')).toBeNull();
    });
  });

  it('路由跳转到 /users：页面内容与激活分类联动（admin 手风琴）', () => {
    const { container } = renderLayout('/users');
    expect(screen.getByTestId('loc-probe').textContent).toBe('/users');
    // 侧栏 admin 分类激活指示
    expect(screen.getByTestId('nav-cat-admin').querySelector('.bg-\\[\\#00d4ff\\]')).toBeTruthy();
    // TopBar 用户头像缩写
    expect(screen.getByTestId('user-initials').textContent).toBe('AD');
    void container;
  });
});

describe('Layout 移动端', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    useUIPrefsSlice.setState({ aiFloatPosition: { x: 100, y: 100 }, terminalHeight: 300 });
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('移动装配：YYC³ 品牌/汉堡按钮/BottomNav 出现/侧栏隐藏/AI 浮球贴底', () => {
    renderLayout('/');
    expect(screen.getByTestId('brand-name').textContent).toBe('YYC³');
    expect(screen.getByTestId('bottom-nav-more-btn')).toBeTruthy();
    expect(screen.queryByTestId('nav-cat-monitor')).toBeNull();
    // 搜索框（桌面版）不存在，但 AI 浮球存在
    expect(screen.queryByTestId('search-input')).toBeNull();
    expect(screen.getByTestId('ai-assistant-float-btn')).toBeTruthy();
  });

  it('移动端 BottomNav 抽屉与更多面板联运可用（挂载即开不被误关 — 路由 effect 首挂修复回归）', async () => {
    const { container } = renderLayout('/');
    // 修复前：BottomNav 路由 effect 挂载即调度 setTimeout(0) 关闭 — 需先等其落定避免竞态；
    // 修复后跳过首次执行，挂载后立即点开应保持打开
    fireEvent.click(screen.getByTestId('bottom-nav-more-btn'));
    await waitFor(() => {
      expect(screen.getByText('运维管理')).toBeTruthy();
    });
    // 等过宏任务边界，确认无挂载期遗留定时器误关抽屉
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByText('运维管理')).toBeTruthy();

    fireEvent.click(screen.getByText('文件管理'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/files');
    await waitFor(() => {
      expect(screen.queryByText('运维管理')).toBeNull();
    });
    void container;
  });
});
