/**
 * @file: integrated-terminal.test.tsx
 * @description: IntegratedTerminal 组件测试 — 真实 useTerminal 命令链路/多 Tab 管理/拖拽调高/最小化最大化/ghost 提示符/关闭链路
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[integrated-terminal],[use-terminal],[zustand],[test]
 */
import React from 'react';
import { AuthContext } from '@yyc3-deepstack/core/authContext';
import { useUIPrefsSlice } from '@yyc3-deepstack/store/ui-prefs-slice';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { IntegratedTerminal } from '../IntegratedTerminal';

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc-probe">{loc.pathname}</div>;
}

function renderTerminal(props: { open?: boolean; onClose?: () => void } = {}, wrapAuth = true) {
  const onClose = props.onClose ?? vi.fn();
  const utils = render(
    <MemoryRouter initialEntries={['/']}>
      {wrapAuth ? (
        <AuthContext.Provider value={{ logout: () => {}, userEmail: 'admin@cloudpivot.local', userRole: 'admin', isGhost: false }}>
          <Routes>
            <Route path="*" element={<><IntegratedTerminal open={props.open ?? true} onClose={onClose} /><LocationProbe /></>} />
          </Routes>
        </AuthContext.Provider>
      ) : (
        <Routes>
          <Route path="*" element={<><IntegratedTerminal open={props.open ?? true} onClose={onClose} /><LocationProbe /></>} />
        </Routes>
      )}
    </MemoryRouter>,
  );
  return { onClose, ...utils };
}

/** 终端输入行（滚动区内唯一 input） */
function termInput(): HTMLInputElement {
  return document.querySelector('.cursor-text input') as HTMLInputElement;
}

/** 在终端输入行键入并回车执行 */
function typeAndEnter(input: string) {
  fireEvent.change(termInput(), { target: { value: input } });
  fireEvent.keyDown(termInput(), { key: 'Enter' });
}

function bodyText(): string {
  return document.body.textContent ?? '';
}

describe('IntegratedTerminal', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    useUIPrefsSlice.setState({ aiFloatPosition: { x: 100, y: 100 }, terminalHeight: 300 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('open=false：不渲染面板', () => {
    renderTerminal({ open: false });
    expect(document.querySelector('.cursor-text')).toBeNull();
    expect(screen.queryByText('cpim-cli v3.2.0')).toBeNull();
  });

  it('默认初始状态：初始横幅/单 tab cpim/状态栏 Tab 1/1/LOCAL 指示/提示符', () => {
    renderTerminal();
    // useTerminal 初始 history（CLI 版本横幅）
    expect(bodyText()).toContain('CLI v');
    expect(bodyText()).toContain('输入 help 查看可用命令');
    // tab 标签与状态栏活动 tab 两处 cpim
    expect(screen.getAllByText('cpim').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('cpim-cli v3.2.0')).toBeTruthy();
    expect(screen.getByText((_, el) => el?.children.length === 0 && el?.textContent === 'Tab 1/1')).toBeTruthy();
    expect(screen.getByText('LOCAL')).toBeTruthy();
    // ghost 未开启 → 无 GHOST 标识
    expect(screen.queryByText('GHOST')).toBeNull();
    // 提示符 = 邮箱前缀（当前输入行 1 处）
    expect(screen.getAllByText('admin@cpim')).toHaveLength(1);
  });

  it('命令执行 cpim status：输出追加历史 + 清空输入', () => {
    renderTerminal();
    typeAndEnter('cpim status');
    expect(bodyText()).toContain('活跃节点:');
    expect(bodyText()).toContain('GPU 利用率:');
    expect(bodyText()).toContain('cpim status');
    expect(termInput().value).toBe('');
  });

  it('帮助命令与未知命令分支', () => {
    renderTerminal();
    typeAndEnter('help');
    expect(bodyText()).toContain('CPIM 命令:');
    typeAndEnter('totally-unknown-cmd');
    expect(bodyText()).toContain('命令未找到: totally-unknown-cmd');
  });

  it('goto 路由跳转：成功导航 + LocationProbe 同步；未知路由报错不导航', () => {
    renderTerminal();
    typeAndEnter('goto /patrol');
    expect(bodyText()).toContain('导航至: 巡查模式 (/patrol)');
    expect(screen.getByTestId('loc-probe').textContent).toBe('/patrol');

    typeAndEnter('goto /no-such-route');
    expect(bodyText()).toContain('未知路由: /no-such-route');
    expect(screen.getByTestId('loc-probe').textContent).toBe('/patrol');
  });

  it('env 命令真实读写：list/set/get/reset --confirm 全链路', () => {
    renderTerminal();
    typeAndEnter('env list');
    expect(bodyText()).toContain('环境变量配置 (');
    expect(bodyText()).toContain('优先级: import.meta.env > localStorage > 默认值');

    typeAndEnter('env set SYSTEM_NAME "TestShell"');
    expect(bodyText()).toContain('SYSTEM_NAME = "TestShell"');
    expect(JSON.parse(localStorage.getItem('yyc3_env_config') ?? '{}')).toMatchObject({ SYSTEM_NAME: 'TestShell' });

    typeAndEnter('env get SYSTEM_NAME');
    expect(bodyText()).toContain('SYSTEM_NAME = "TestShell"');

    typeAndEnter('env get NOT_EXIST_KEY');
    expect(bodyText()).toContain('未找到环境变量: NOT_EXIST_KEY');

    typeAndEnter('env reset --confirm');
    expect(bodyText()).toContain('环境变量已重置');
    // 清屏后验证默认值恢复（否则历史行仍含旧输出）
    typeAndEnter('clear');
    typeAndEnter('env get SYSTEM_NAME');
    expect(bodyText()).not.toContain('"TestShell"');
  });

  it('AI Text-to-CLI：意图识别 → 400ms 后自动执行建议命令', async () => {
    renderTerminal();
    typeAndEnter('ai 查看所有节点状态');
    expect(bodyText()).toContain('AI Text-to-CLI');
    expect(bodyText()).toContain('建议: cpim node');

    // 400ms 后自动执行 → 节点列表输出
    await waitFor(() => {
      expect(bodyText()).toContain('节点列表:');
    }, { timeout: 3000 });
  });

  it('Tab 补全：cpim no → node 补全 chips；Tab 应用后无下一级补全；三级前缀补全 restart', () => {
    renderTerminal();
    fireEvent.change(termInput(), { target: { value: 'cpim no' } });
    expect(screen.getByText('node')).toBeTruthy();
    fireEvent.keyDown(termInput(), { key: 'Tab' });
    expect(termInput().value).toBe('cpim node ');
    // 'cpim node ' 无下一级补全（node 不在 cpim 子命令中）→ chips 消失
    expect(screen.queryByText('node')).toBeNull();

    // 三级前缀补全：node re → restart chip → 点击应用
    fireEvent.change(termInput(), { target: { value: 'cpim node re' } });
    const chip = screen.getByText('restart');
    fireEvent.click(chip);
    expect(termInput().value).toBe('cpim node restart ');
  });

  it('历史导航：ArrowUp 回填上一条命令、ArrowDown 逐条返回清空', () => {
    renderTerminal();
    typeAndEnter('pwd');
    typeAndEnter('whoami');

    fireEvent.keyDown(termInput(), { key: 'ArrowUp' });
    expect(termInput().value).toBe('whoami');
    fireEvent.keyDown(termInput(), { key: 'ArrowUp' });
    expect(termInput().value).toBe('pwd');
    fireEvent.keyDown(termInput(), { key: 'ArrowDown' });
    expect(termInput().value).toBe('whoami');
    fireEvent.keyDown(termInput(), { key: 'ArrowDown' });
    expect(termInput().value).toBe('');
  });

  it('多 Tab 管理：新增到 6 上限（新增按钮消失）/切换/关闭回退；关最后一个 tab = 关整个终端', () => {
    const { onClose } = renderTerminal();
    expect(screen.getByText((_, el) => el?.children.length === 0 && el?.textContent === 'Tab 1/1')).toBeTruthy();

    // 新增到 6 个（初始 1 + 5 次）
    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByTitle('新建终端 Tab'));
    }
    expect(screen.getByText('cpim-5')).toBeTruthy();
    expect(screen.getByText((_, el) => el?.children.length === 0 && el?.textContent === 'Tab 6/6')).toBeTruthy();
    // MAX_TABS=6 → 新增按钮隐藏
    expect(screen.queryByTitle('新建终端 Tab')).toBeNull();

    // tab X 按钮 6 个 + 窗口关闭 X 1 个 = 7 个 lucide-x
    const xIcons = screen.getAllByText((_, el) => el?.tagName === 'svg' && el.classList.contains('lucide-x'));
    expect(xIcons).toHaveLength(7);

    // 切回第一个 tab
    fireEvent.click(screen.getAllByText('cpim')[0]);
    expect(screen.getByText((_, el) => el?.children.length === 0 && el?.textContent === 'Tab 1/6')).toBeTruthy();

    // 关闭非激活的首个 tab → 总数减一
    fireEvent.click(xIcons[0].closest('button')!);
    expect(screen.getByText((_, el) => el?.children.length === 0 && /Tab \d\/5/.test(el?.textContent ?? ''))).toBeTruthy();

    // 逐个关闭到剩 1 个 → 该 tab 仍有 X（X 恒渲染，原 tabs>1 条件已移除）
    for (let i = 0; i < 4; i++) {
      const xs = screen.getAllByText((_, el) => el?.tagName === 'svg' && el.classList.contains('lucide-x'));
      fireEvent.click(xs[0].closest('button')!);
    }
    expect(screen.getByText((_, el) => el?.children.length === 0 && el?.textContent === 'Tab 1/1')).toBeTruthy();
    // 最后 tab 的 X + 窗口关闭 X = 2 个 lucide-x
    const lastXs = screen.getAllByText((_, el) => el?.tagName === 'svg' && el.classList.contains('lucide-x'));
    expect(lastXs).toHaveLength(2);

    // 修复回归：关最后一个 tab 触发 onClose（空分支原为不可达死代码）
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(lastXs[0].closest('button')!);
    expect(onClose).toHaveBeenCalledTimes(1);
    // tabs 重置为全新 tab-1，状态栏仍 Tab 1/1
    expect(screen.getByText((_, el) => el?.children.length === 0 && el?.textContent === 'Tab 1/1')).toBeTruthy();
  });

  it('窗口控制：关闭终端按钮触发 onClose；最小化写 terminalHeight=180；最大化切换', () => {
    const onClose = vi.fn();
    renderTerminal({ onClose });
    fireEvent.click(screen.getByTitle('关闭终端'));
    expect(onClose).toHaveBeenCalledTimes(1);

    // 最小化 → store 高度钳到 MIN_HEIGHT
    fireEvent.click(screen.getByTitle('最小化'));
    expect(useUIPrefsSlice.getState().terminalHeight).toBe(180);

    // 最大化 → 标题变还原
    expect(screen.getByTitle('最大化')).toBeTruthy();
    fireEvent.click(screen.getByTitle('最大化'));
    expect(screen.getByTitle('还原')).toBeTruthy();
    fireEvent.click(screen.getByTitle('还原'));
    expect(screen.getByTitle('最大化')).toBeTruthy();
  });

  it('拖拽调高：mouse 链路三段（向上/钳下限/钳上限）写回 store', () => {
    renderTerminal();
    const dragHandle = document.querySelector('.cursor-ns-resize')!;

    // 向上拖 100px：startY 400 → 300；300 + 100 = 400
    fireEvent.mouseDown(dragHandle, { clientY: 400 });
    fireEvent.mouseMove(document, { clientY: 300 });
    fireEvent.mouseUp(document);
    expect(useUIPrefsSlice.getState().terminalHeight).toBe(400);

    // 向下拖 250px：400 - 250 = 150 → 钳到 MIN_HEIGHT 180
    fireEvent.mouseDown(dragHandle, { clientY: 400 });
    fireEvent.mouseMove(document, { clientY: 650 });
    fireEvent.mouseUp(document);
    expect(useUIPrefsSlice.getState().terminalHeight).toBe(180);

    // 超上限：startY 500 → -9000 → delta 9500 → 钳到 innerHeight*0.75 = 576
    fireEvent.mouseDown(dragHandle, { clientY: 500 });
    fireEvent.mouseMove(document, { clientY: -9000 });
    fireEvent.mouseUp(document);
    expect(useUIPrefsSlice.getState().terminalHeight).toBe(576);
  });

  it('拖拽中途卸载：document 监听器随 useEffect 清理（C18 修复回归）', () => {
    const { unmount } = renderTerminal();
    const dragHandle = document.querySelector('.cursor-ns-resize')!;
    fireEvent.mouseDown(dragHandle, { clientY: 0 });
    unmount();
    // 卸载后 mousemove 不应抛错（监听器已移除），高度不变
    expect(() => fireEvent.mouseMove(document, { clientY: 0 })).not.toThrow();
    expect(useUIPrefsSlice.getState().terminalHeight).toBe(300);
  });

  it('touch 拖拽链路：touchstart + touchmove 调整高度', () => {
    renderTerminal();
    const dragHandle = document.querySelector('.cursor-ns-resize')!;
    fireEvent.touchStart(dragHandle, { touches: [{ clientY: 300 }] });
    fireEvent.touchMove(document, { touches: [{ clientY: 200 }] });
    fireEvent.touchEnd(document);
    expect(useUIPrefsSlice.getState().terminalHeight).toBe(400);
  });

  it('ghost 模式：localStorage yyc3_ghost=1 → 提示符变 ghost + 状态栏 GHOST 徽标', () => {
    localStorage.setItem('yyc3_ghost', '1');
    renderTerminal({}, false);
    expect(screen.getAllByText('ghost@cpim').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('GHOST')).toBeTruthy();
  });

  it('AuthContext 裸上下文（空邮箱）：提示符空串兜底 admin（|| 修复回归）', () => {
    renderTerminal({}, false);
    // userEmail="" → promptUser = "".split("@")[0] || "admin" = "admin"（原 `??` 不兜底空串）
    expect(screen.getAllByText('admin@cpim').length).toBeGreaterThanOrEqual(1);
    // 无空前缀残留（修复前当前输入行 span 文本恰为 "@cpim"）
    expect(screen.queryByText('@cpim')).toBeNull();
  });

  it('清屏命令：clear 清空历史', () => {
    renderTerminal();
    typeAndEnter('pwd');
    expect(bodyText()).toContain('~/.cpim-cloudpivot');
    typeAndEnter('clear');
    expect(bodyText()).not.toContain('~/.cpim-cloudpivot');
    expect(bodyText()).not.toContain('pwd');
  });

  it('回车空输入：不追加历史', () => {
    renderTerminal();
    const before = bodyText();
    fireEvent.keyDown(termInput(), { key: 'Enter' });
    expect(bodyText()).toBe(before);
  });
});
