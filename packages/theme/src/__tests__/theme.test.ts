/**
 * @file: theme.test.ts
 * @description: @yyc3/theme 全覆盖测试 — token 目录完整性、色彩工具、CSS 变量读写、设计系统覆盖持久化
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [theme],[token],[design-system],[unit]
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  COLOR_TOKENS,
  TYPOGRAPHY_TOKENS,
  SPACING_TOKENS,
  SHADOW_TOKENS,
  ANIMATION_TOKENS,
  FONT_FAMILIES,
  FONT_SIZES,
  FONT_WEIGHTS,
  SPACING,
  BORDER_RADIUS,
  ANIMATION,
  BREAKPOINTS,
  Z_INDEX,
  COMPONENT_SIZES,
  hexToRgb,
  rgba,
  getCSSVar,
  setCSSVar,
  loadDesignSystemOverrides,
  saveDesignSystemOverrides,
  applyDesignSystemOverrides,
  resetDesignSystemOverrides,
} from '../design-system';
import { C } from '../colors';
import { C as TOKENS, CHART_COLORS, FAMILY_COLORS } from '../colors.generated';
import * as barrel from '../index';

describe('token 目录完整性', () => {
  it('COLOR_TOKENS 非空且每项含 name/value/cssVar', () => {
    expect(COLOR_TOKENS.length).toBeGreaterThan(10);
    for (const t of COLOR_TOKENS) {
      expect(typeof t.name).toBe('string');
      expect(typeof t.value).toBe('string');
      expect(t.value.length).toBeGreaterThan(0);
      expect(typeof t.cssVar).toBe('string');
    }
  });

  it('排版/间距/阴影/动效 token 均为非空数组', () => {
    expect(TYPOGRAPHY_TOKENS.length).toBeGreaterThan(0);
    expect(SPACING_TOKENS.length).toBeGreaterThan(0);
    expect(SHADOW_TOKENS.length).toBeGreaterThan(0);
    expect(ANIMATION_TOKENS.length).toBeGreaterThan(0);
  });

  it('字体族/字号/字重常量齐全', () => {
    expect(Object.keys(FONT_FAMILIES).length).toBeGreaterThan(1);
    expect(Object.keys(FONT_SIZES).length).toBeGreaterThan(5);
    expect(Object.keys(FONT_WEIGHTS).length).toBeGreaterThan(1);
  });

  it('间距/圆角/动效/断点/Z 轴/组件尺寸表齐全', () => {
    expect(Object.keys(SPACING).length).toBeGreaterThan(0);
    expect(Object.keys(BORDER_RADIUS).length).toBeGreaterThan(0);
    expect(Object.keys(ANIMATION).length).toBeGreaterThan(0);
    expect(Object.keys(BREAKPOINTS).length).toBeGreaterThan(0);
    expect(Object.keys(Z_INDEX).length).toBeGreaterThan(0);
    expect(Object.keys(COMPONENT_SIZES).length).toBeGreaterThan(0);
  });
});

describe('色彩工具函数', () => {
  it('hexToRgb 解析 6 位十六进制（带/不带 #）', () => {
    expect(hexToRgb('#00d4ff')).toBe('0, 212, 255');
    expect(hexToRgb('ff8800')).toBe('255, 136, 0');
  });

  it('hexToRgb 非法输入回落 0, 0, 0', () => {
    expect(hexToRgb('not-a-color')).toBe('0, 0, 0');
    expect(hexToRgb('#fff')).toBe('0, 0, 0');
  });

  it('rgba 组合 alpha', () => {
    expect(rgba('#00d4ff', 0.5)).toBe('rgba(0, 212, 255, 0.5)');
    expect(rgba('#ff0000', 1)).toBe('rgba(255, 0, 0, 1)');
  });

  it('C.alpha 生成紧凑 rgba（无空格）', () => {
    expect(C.alpha('#00d4ff', 0.3)).toBe('rgba(0,212,255,0.3)');
  });

  it('C 展开自单源 TOKENS（值一致）', () => {
    expect(C.primary).toBe(TOKENS.primary);
    expect(C.success).toBe(TOKENS.success);
  });

  it('CHART_COLORS / FAMILY_COLORS 单源导出非空', () => {
    expect(Object.keys(CHART_COLORS).length).toBeGreaterThan(0);
    expect(Object.keys(FAMILY_COLORS).length).toBeGreaterThan(0);
  });
});

describe('CSS 变量读写', () => {
  it('setCSSVar → getCSSVar 往返', () => {
    setCSSVar('--yyc3-test-var', '#123456');
    expect(getCSSVar('--yyc3-test-var')).toBe('#123456');
  });

  it('getCSSVar 未定义变量返回空串', () => {
    expect(getCSSVar('--yyc3-nonexistent-var')).toBe('');
  });
});

describe('设计系统覆盖持久化', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.style.cssText = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('无存储时 load 返回 null', () => {
    expect(loadDesignSystemOverrides()).toBeNull();
  });

  it('save → load 往返并附 updatedAt', () => {
    saveDesignSystemOverrides({ colors: { primary: '#abcdef' }, updatedAt: Date.now() });
    const loaded = loadDesignSystemOverrides();
    expect(loaded?.colors?.primary).toBe('#abcdef');
    expect(typeof loaded?.updatedAt).toBe('number');
  });

  it('存储损坏 JSON → load 返回 null 不抛', () => {
    localStorage.setItem('yyc3-design-system-overrides', '{broken');
    expect(loadDesignSystemOverrides()).toBeNull();
  });

  it('apply 覆盖已知色彩 token（PascalCase 名）→ 写入 CSS 变量', () => {
    const primaryToken = COLOR_TOKENS.find((t) => t.name === 'Primary');
    expect(primaryToken).toBeTruthy();
    applyDesignSystemOverrides({ colors: { Primary: '#010203' }, updatedAt: Date.now() });
    expect(document.documentElement.style.getPropertyValue(primaryToken!.cssVar)).toBe('#010203');
  });

  it('apply 未知 token 名 → 忽略不写', () => {
    applyDesignSystemOverrides({ colors: { 'no-such-token': '#ffffff' }, updatedAt: Date.now() });
    expect(document.documentElement.style.cssText).toBe('');
  });

  it('apply 字体覆盖 → --font-<name> 变量', () => {
    applyDesignSystemOverrides({ fonts: { display: 'Orbitron' }, updatedAt: Date.now() });
    expect(document.documentElement.style.getPropertyValue('--font-display')).toBe('Orbitron');
  });

  it('reset 清存储并触发 reload', () => {
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', {
      value: { ...original, reload },
      writable: true,
      configurable: true,
    });
    try {
      saveDesignSystemOverrides({ colors: { primary: '#111111' }, updatedAt: Date.now() });
      resetDesignSystemOverrides();
      expect(localStorage.getItem('yyc3-design-system-overrides')).toBeNull();
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', { value: original, writable: true, configurable: true });
    }
  });
});

describe('barrel 出口', () => {
  it('index 聚合导出 design-system/colors/tokens', () => {
    expect(typeof barrel.hexToRgb).toBe('function');
    expect(barrel.C).toBeTruthy();
    expect(barrel.CHART_COLORS).toBeTruthy();
    expect(barrel.FAMILY_COLORS).toBeTruthy();
    expect(barrel.COLOR_TOKENS).toBe(COLOR_TOKENS);
  });
});
