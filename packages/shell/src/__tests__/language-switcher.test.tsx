/**
 * @file: language-switcher.test.tsx
 * @description: LanguageSwitcher 组件测试 — I18nContext 默认上下文裸渲染 + 自定义 Provider 真实切换链路
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[language-switcher],[i18n],[component],[test]
 */
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from './rtl';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { I18nContext, SUPPORTED_LOCALES, useI18n, zhCN, enUS } from '@yyc3-deepstack/core/i18n';

/** 真实可切换的 I18n Provider（useState 驱动，不走 localStorage 持久化的 useI18nProvider） */
function TestI18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const dict = locale === 'zh-CN' ? zhCN : enUS;
  return (
    <I18nContext.Provider
      value={{
        locale,
        setLocale: (l) => setLocale(l),
        locales: SUPPORTED_LOCALES,
        t: (key, vars) => {
          const keys = key.split('.');
          let result: unknown = dict as Record<string, unknown>;
          for (const k of keys) {
            result = (result as Record<string, unknown>)?.[k];
          }
          const raw = typeof result === 'string' ? result : key;
          return vars ? raw.replace(/\{(\w+)\}/g, (_, k) => String(vars[k])) : raw;
        },
      }}
    >
      {/* 消费方：验证切换后 t() 同步生效 */}
      <LocaleProbe />
      {children}
    </I18nContext.Provider>
  );
}

function LocaleProbe() {
  const { locale, t } = useI18n();
  return <div data-testid="locale-probe">{`${locale}:${t('common.more')}`}</div>;
}

describe('LanguageSwitcher', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
  });

  afterEach(() => cleanup());

  it('I18n 默认上下文裸渲染：trigger 显示当前语言 nativeLabel，展开列出全部 locale 且当前项带 ✓', () => {
    render(<LanguageSwitcher />);
    expect(screen.getByTestId('language-switcher')).toBeTruthy();
    expect(screen.getByTestId('lang-trigger').textContent).toContain('简体中文');
    // 未展开时无下拉
    expect(screen.queryByTestId('lang-dropdown')).toBeNull();

    fireEvent.click(screen.getByTestId('lang-trigger'));
    expect(screen.getByTestId('lang-dropdown')).toBeTruthy();
    expect(screen.getByTestId('lang-zh-CN').textContent).toContain('简体中文');
    expect(screen.getByTestId('lang-zh-CN').textContent).toContain('✓');
    expect(screen.getByTestId('lang-en-US').textContent).toContain('English');
    expect(screen.getByTestId('lang-en-US').textContent).not.toContain('✓');
  });

  it('默认上下文 setLocale 为 noop：选择 en-US 仅关闭下拉，locale 保持 zh-CN', () => {
    render(<LanguageSwitcher />);
    fireEvent.click(screen.getByTestId('lang-trigger'));
    fireEvent.click(screen.getByTestId('lang-en-US'));
    expect(screen.queryByTestId('lang-dropdown')).toBeNull();
    expect(screen.getByTestId('lang-trigger').textContent).toContain('简体中文');
  });

  it('compact 模式：trigger 不显示语言文字', () => {
    render(<LanguageSwitcher compact />);
    expect(screen.getByTestId('lang-trigger').textContent).not.toContain('简体中文');
  });

  it('自定义 Provider：点击 en-US → setLocale 生效，trigger 与消费方 t() 同步切换', () => {
    render(
      <TestI18nProvider>
        <LanguageSwitcher />
      </TestI18nProvider>,
    );
    expect(screen.getByTestId('locale-probe').textContent).toBe('zh-CN:更多');

    fireEvent.click(screen.getByTestId('lang-trigger'));
    fireEvent.click(screen.getByTestId('lang-en-US'));

    // 选择后下拉关闭、trigger 切换为 English
    expect(screen.queryByTestId('lang-dropdown')).toBeNull();
    expect(screen.getByTestId('lang-trigger').textContent).toContain('English');

    // 重新展开下拉：✓ 标记移至 en-US
    fireEvent.click(screen.getByTestId('lang-trigger'));
    expect(screen.getByTestId('lang-zh-CN').textContent).not.toContain('✓');
    expect(screen.getByTestId('lang-en-US').textContent).toContain('✓');
    expect(screen.getByTestId('locale-probe').textContent).toBe('en-US:More');
  });

  it('下拉展开时点击外部（document mousedown）关闭；关闭后监听器移除', () => {
    render(<LanguageSwitcher />);
    fireEvent.click(screen.getByTestId('lang-trigger'));
    expect(screen.getByTestId('lang-dropdown')).toBeTruthy();
    fireEvent(document, new MouseEvent('mousedown', { bubbles: true }));
    expect(screen.queryByTestId('lang-dropdown')).toBeNull();
    // 重新展开 → 再次外部点击仍可关闭（监听器随 isOpen 重建）
    fireEvent.click(screen.getByTestId('lang-trigger'));
    expect(screen.getByTestId('lang-dropdown')).toBeTruthy();
    fireEvent(document, new MouseEvent('mousedown', { bubbles: true }));
    expect(screen.queryByTestId('lang-dropdown')).toBeNull();
  });
});
