/**
 * @file: lib-family-music-themes.test.ts
 * @description: FamilyThemeManager 单元测试 — 主题注册/切换/订阅/CSS 变量/类名生成
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[theme]
 */
import { describe, expect, it, vi } from 'vitest';
import familyThemeManager, { default as defaultManager, FAMILY_THEMES } from '../lib/FamilyMusicThemes';

describe('FamilyMusicThemes / FamilyThemeManager', () => {
  it('FAMILY_THEMES 注册 8 位家人主题', () => {
    expect(FAMILY_THEMES).toHaveLength(8);
    expect(FAMILY_THEMES.map((t) => t.memberId).sort()).toEqual(
      ['bolero', 'creative', 'master', 'meta-oracle', 'navigator', 'prophet', 'sentinel', 'thinker'].sort(),
    );
  });

  it('getTheme / getAllThemes', () => {
    const theme = familyThemeManager.getTheme('navigator');
    expect(theme!.id).toBe('theme-navigator');
    expect(theme!.name).toBe('千行·晨曦');
    expect(familyThemeManager.getTheme('ghost')).toBeUndefined();
    expect(familyThemeManager.getAllThemes()).toHaveLength(8);
  });

  it('setTheme：切换当前主题并通知订阅者；未知成员返回 null', () => {
    const listener = vi.fn();
    const unsub = familyThemeManager.subscribe(listener);

    const theme = familyThemeManager.setTheme('thinker');
    expect(theme!.memberId).toBe('thinker');
    expect(familyThemeManager.getCurrentTheme()!.memberId).toBe('thinker');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]![0].memberId).toBe('thinker');

    expect(familyThemeManager.setTheme('ghost')).toBeNull();

    unsub();
    familyThemeManager.setTheme('prophet');
    expect(listener).toHaveBeenCalledTimes(1); // 已退订
    familyThemeManager.setTheme('navigator');
  });

  it('订阅监听器异常被捕获', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unsub = familyThemeManager.subscribe(() => { throw new Error('x'); });
    familyThemeManager.setTheme('master');
    expect(errSpy).toHaveBeenCalled();
    unsub();
    errSpy.mockRestore();
    familyThemeManager.setTheme('navigator');
  });

  it('getThemeStyles：CSS 变量与背景映射', () => {
    const styles = familyThemeManager.getThemeStyles('prophet') as Record<string, string>;
    expect(styles['--theme-primary']).toBe('#00BFFF');
    expect(styles['--theme-border-radius']).toBe('20px');
    expect(styles.background).toContain('linear-gradient');
    expect(familyThemeManager.getThemeStyles('ghost')).toEqual({});
  });

  it('getThemeClassName：按动画特性拼接类名', () => {
    // navigator: glow + pulse, 无 particles
    expect(familyThemeManager.getThemeClassName('navigator')).toBe('theme-navigator theme-glow theme-pulse');
    // prophet: 全特性
    expect(familyThemeManager.getThemeClassName('prophet')).toContain('theme-particles');
    // bolero: 无任何动画特性
    expect(familyThemeManager.getThemeClassName('bolero')).toBe('theme-bolero');
    expect(familyThemeManager.getThemeClassName('ghost')).toBe('');
  });

  it('getMemberForTheme：主题 ID 反查成员', () => {
    const member = familyThemeManager.getMemberForTheme('theme-creative');
    expect(member!.id).toBe('creative');
    expect(familyThemeManager.getMemberForTheme('theme-ghost')).toBeUndefined();
  });

  it('默认导出与具名导出同一实例', () => {
    expect(defaultManager).toBe(familyThemeManager);
  });
});
