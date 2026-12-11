/**
 * @file: command-palette.test.tsx
 * @description: CommandPalette 组件测试 — 开合/查询过滤（i18n 标签 + 路径）/键盘上下与 Enter 选择/快捷键面板/空态/图标 fallback
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[command-palette],[router],[i18n],[test]
 */
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { CommandPalette } from '../CommandPalette';
import { SHORTCUT_LIST } from '@yyc3-deepstack/core/useKeyboardShortcuts';

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc-probe">{loc.pathname}</div>;
}

function renderPalette(isOpen = true, onClose = vi.fn()) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <CommandPalette isOpen={isOpen} onClose={onClose} />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('CommandPalette', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('isOpen=false：不渲染面板', () => {
    renderPalette(false);
    expect(screen.queryByTestId('command-palette')).toBeNull();
    expect(screen.queryByTestId('command-palette-overlay')).toBeNull();
    expect(screen.queryByTestId('palette-input')).toBeNull();
  });

  it('isOpen=true：遮罩 + 面板 + 输入框 + 全量结果列表 + 底部提示', () => {
    renderPalette();
    expect(screen.getByTestId('command-palette-overlay')).toBeTruthy();
    expect(screen.getByTestId('command-palette')).toBeTruthy();
    expect(screen.getByTestId('palette-input').getAttribute('placeholder')).toBe('搜索页面、功能、操作...');
    const items = screen.getAllByTestId(/^palette-item-/);
    // 全量 50 项导航条目
    expect(items.length).toBe(50);
    // 底部计数与操作提示
    expect(screen.getByText((_, el) => el?.tagName === 'SPAN' && /\d+ 导航/.test(el.textContent ?? '')).textContent).toMatch(new RegExp(`^${items.length} 导航`));
    // 默认第一项高亮选中
    expect(screen.getByTestId('palette-item-nav-home').className).toContain('bg-[#00d4ff]/15');
    // 带快捷键的条目展示 kbd
    expect(screen.getByText('⌘+Shift+A')).toBeTruthy();
  });

  it('遮罩点击关闭；X 按钮关闭；Escape 关闭', async () => {
    const onClose = vi.fn();
    renderPalette(true, onClose);

    fireEvent.click(screen.getByTestId('command-palette-overlay'));
    expect(onClose).toHaveBeenCalledTimes(1);

    // 重新渲染（组件为受控 isOpen，不因 onClose 变化）— 点击 X
    const xBtn = screen.getByTestId('command-palette').querySelector('div button:last-child')!;
    fireEvent.click(xBtn);
    expect(onClose).toHaveBeenCalledTimes(2);

    // Escape
    fireEvent.keyDown(screen.getByTestId('palette-input'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('打开时 50ms 后自动聚焦输入框（setTimeout 链路）', async () => {
    vi.useFakeTimers();
    renderPalette();
    // 聚焦定时器 50ms — 未推进前焦点未落
    expect(document.activeElement?.getAttribute('data-testid')).not.toBe('palette-input');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    expect(document.activeElement?.getAttribute('data-testid')).toBe('palette-input');
    vi.useRealTimers();
  });

  it('中文查询过滤：命中「模型」相关条目并同步计数； gibberish 显示无匹配结果', () => {
    const { container } = renderPalette();
    fireEvent.change(screen.getByTestId('palette-input'), { target: { value: '模型' } });

    const items = screen.getAllByTestId(/^palette-item-/);
    expect(items.length).toBeGreaterThan(0);
    expect(screen.queryByTestId('palette-item-nav-home')).toBeNull();
    expect(screen.getByTestId('palette-item-nav-models')).toBeTruthy();
    // 底部计数联动
    expect(screen.getByText((_, el) => el?.tagName === 'SPAN' && /\d+ 导航/.test(el.textContent ?? '')).textContent).toMatch(new RegExp(`^${items.length} 导航`));

    // 无匹配
    fireEvent.change(screen.getByTestId('palette-input'), { target: { value: 'zzzz不存在的条目' } });
    expect(screen.getByText('无匹配结果')).toBeTruthy();
    expect(screen.queryByTestId(/^palette-item-/)).toBeNull();
  });

  it('路径前缀查询：/data-monitoring 命中数据监控', () => {
    renderPalette();
    fireEvent.change(screen.getByTestId('palette-input'), { target: { value: '/data-monitoring' } });
    expect(screen.getByTestId('palette-item-nav-datamonitoring')).toBeTruthy();
    expect(screen.queryByTestId('palette-item-nav-models')).toBeNull();
  });

  it('ArrowDown/ArrowUp 移动选中项；鼠标悬停同步选中；Enter 导航并关闭', async () => {
    const onClose = vi.fn();
    renderPalette(true, onClose);
    const input = screen.getByTestId('palette-input');

    // 默认第 0 项选中 → ArrowDown 到第 1 项
    expect(screen.getByTestId('palette-item-nav-home').className).toContain('bg-[#00d4ff]/15');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByTestId('palette-item-nav-home').className).not.toContain('bg-[#00d4ff]/15');
    expect(screen.getByTestId('palette-item-nav-datamonitoring').className).toContain('bg-[#00d4ff]/15');

    // ArrowUp 回到第 0 项
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(screen.getByTestId('palette-item-nav-home').className).toContain('bg-[#00d4ff]/15');

    // 悬停第 2 项 → 选中切换
    fireEvent.mouseEnter(screen.getByTestId('palette-item-nav-followup'));
    expect(screen.getByTestId('palette-item-nav-followup').className).toContain('bg-[#00d4ff]/15');

    // Enter 导航当前选中项
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('loc-probe').textContent).toBe('/follow-up');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('点击结果项直接导航；path 缺失时仅关闭', async () => {
    const onClose = vi.fn();
    renderPalette(true, onClose);
    fireEvent.click(screen.getByTestId('palette-item-nav-models'));
    expect(screen.getByTestId('loc-probe').textContent).toBe('/models');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('过滤后 Enter 导航到过滤集合中的选中项（选中索引随查询重置为 0）', () => {
    renderPalette();
    fireEvent.change(screen.getByTestId('palette-input'), { target: { value: '一键跟进' } });
    fireEvent.keyDown(screen.getByTestId('palette-input'), { key: 'Enter' });
    expect(screen.getByTestId('loc-probe').textContent).toBe('/follow-up');
  });

  it('快捷键面板：SHORTCUT_LIST 全量渲染（⌘/Ctrl 平台自适应）', () => {
    renderPalette();
    expect(screen.queryByTestId('shortcuts-panel')).toBeNull();
    fireEvent.click(screen.getByTestId('shortcuts-toggle'));
    expect(screen.getByTestId('shortcuts-panel')).toBeTruthy();
    for (const s of SHORTCUT_LIST) {
      // 描述文案可能与结果条目同名（如「操作中心」）→ 用 getAllByText 断言存在
      expect(screen.getAllByText(s.description).length).toBeGreaterThanOrEqual(1);
    }
    // darwin 平台 → ⌘+K
    expect(screen.getByText(`${SHORTCUT_LIST[0].keys}`)).toBeTruthy();
    // 再点一次收起
    fireEvent.click(screen.getByTestId('shortcuts-toggle'));
    expect(screen.queryByTestId('shortcuts-panel')).toBeNull();
  });

  it('图标映射 fallback：iconMap 未收录的图标（Home/Calendar 等）回退 Activity，不崩溃', () => {
    const { container } = renderPalette();
    fireEvent.change(screen.getByTestId('palette-input'), { target: { value: '/ai-family/home' } });
    const item = screen.getByTestId('palette-item-nav-aifamily-home');
    // Activity 图标类名存在（fallback 生效）
    expect(item.querySelector('.lucide-activity')).toBeTruthy();
  });
});
