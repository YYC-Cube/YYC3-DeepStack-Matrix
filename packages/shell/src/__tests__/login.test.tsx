/**
 * @file: login.test.tsx
 * @description: Login 组件测试 — MockSupabaseClient 真实登录链路（stubEnv 密码/错误分支/成功会话）/Ghost 登录 600ms 延迟/fallback 展示
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[login],[auth],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';

// MockSupabaseClient 在模块加载时读取 VITE_MOCK_ADMIN_PASSWORD 构造预设用户，
// 必须先 stub 环境再加载模块（stubEnv 对后续求值的模块生效）
vi.stubEnv('VITE_MOCK_ADMIN_PASSWORD', 'pw-admin-test');
vi.stubEnv('VITE_MOCK_DEV_PASSWORD', 'pw-dev-test');

const { Login } = await import('../Login');

describe('Login', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('默认渲染：标题/副标题/邮箱与密码输入/提交按钮/页脚提示；未传 onGhostLogin 时无 Ghost 按钮', () => {
    const { container } = render(<Login onLoginSuccess={() => {}} />);
    expect(screen.getByTestId('login-title').textContent).toBe('YYC³ CP-IM');
    expect(screen.getByTestId('login-subtitle').textContent).toContain('Cloud Intelli-Matrix');
    expect(screen.getByTestId('login-email-input').getAttribute('placeholder')).toBe('admin@cloudpivot.local');
    expect(screen.getByTestId('login-password-input').getAttribute('type')).toBe('password');
    expect(screen.getByTestId('login-submit-button').textContent).toContain('登 录');
    expect(container.textContent).toContain('账号密码由环境变量配置');
    expect(screen.queryByText('GHOST MODE')).toBeNull();
    expect(screen.queryByTestId('login-error')).toBeNull();
  });

  it('密码可见性切换：password ↔ text', () => {
    render(<Login onLoginSuccess={() => {}} />);
    fireEvent.click(screen.getByTestId('login-toggle-password'));
    expect(screen.getByTestId('login-password-input').getAttribute('type')).toBe('text');
    fireEvent.click(screen.getByTestId('login-toggle-password'));
    expect(screen.getByTestId('login-password-input').getAttribute('type')).toBe('password');
  });

  it('错误密码：提交后展示「邮箱或密码不正确」，loading 复位', async () => {
    const onLoginSuccess = vi.fn();
    const { container } = render(<Login onLoginSuccess={onLoginSuccess} />);

    fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'admin@cloudpivot.local' } });
    fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'wrong-password' } });
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => {
      expect(container.textContent).toContain('邮箱或密码不正确');
    });
    expect(onLoginSuccess).not.toHaveBeenCalled();
    expect((screen.getByTestId('login-submit-button') as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByTestId('login-submit-button') as HTMLButtonElement).textContent).toContain('登 录');
  });

  it('正确密码：signInWithPassword 成功 → onLoginSuccess 回调 + 会话写入 localStorage', async () => {
    const onLoginSuccess = vi.fn();
    const { container } = render(<Login onLoginSuccess={onLoginSuccess} />);

    fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'admin@cloudpivot.local' } });
    fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'pw-admin-test' } });
    fireEvent.submit(container.querySelector('form')!);

    await waitFor(() => {
      expect(onLoginSuccess).toHaveBeenCalledTimes(1);
    });
    const session = JSON.parse(localStorage.getItem('yyc3_session') ?? 'null') as { user: { role: string } } | null;
    expect(session?.user.role).toBe('admin');
    // 提交瞬间可能闪现「验证中...」— 最终复位为登录文案
    expect((screen.getByTestId('login-submit-button') as HTMLButtonElement).textContent).toContain('登 录');
  });

  it('提交 loading 态：按钮禁用并显示「验证中...」（拦截 Promise 落定观察）', async () => {
    const { container } = render(<Login onLoginSuccess={() => {}} />);
    const submit = screen.getByTestId('login-submit-button') as HTMLButtonElement;

    fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'ghost@unknown.local' } });
    fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'x' } });
    fireEvent.submit(container.querySelector('form')!);
    // signInWithPassword 为 async — 提交后同步断言 loading 态
    expect(submit.disabled).toBe(true);
    expect(submit.textContent).toContain('验证中...');

    await waitFor(() => {
      expect(submit.disabled).toBe(false);
    });
    expect(container.textContent).toContain('邮箱或密码不正确');
  });

  it('Ghost 按钮 hover：扫描线样式态切换不崩溃', () => {
    const { container } = render(<Login onLoginSuccess={() => {}} onGhostLogin={() => {}} />);
    const ghostBtn = screen.getByText('GHOST MODE').closest('button') as HTMLButtonElement;
    fireEvent.mouseEnter(ghostBtn);
    expect(ghostBtn.getAttribute('style')).toContain('linear-gradient');
    expect(container.querySelectorAll('.pointer-events-none').length).toBeGreaterThanOrEqual(1);
    fireEvent.mouseLeave(ghostBtn);
    expect(ghostBtn.getAttribute('style')).toContain('rgba(0, 40, 80, 0.15)');
  });

  it('Ghost 登录：点击进入激活遮罩（按钮禁用）→ 600ms 后回调', async () => {
    vi.useFakeTimers();
    const onLoginSuccess = vi.fn();
    const onGhostLogin = vi.fn();
    render(<Login onLoginSuccess={onLoginSuccess} onGhostLogin={onGhostLogin} />);

    const ghostBtn = screen.getByText('GHOST MODE').closest('button') as HTMLButtonElement;
    expect(ghostBtn.disabled).toBe(false);

    fireEvent.click(ghostBtn);
    expect(ghostBtn.disabled).toBe(true);
    // 激活遮罩出现（含第二个 GHOST MODE 文案）
    expect(screen.getAllByText('GHOST MODE').length).toBeGreaterThanOrEqual(2);
    expect(onGhostLogin).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(onGhostLogin).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('Ghost 登录激活期间重复点击：不重复触发回调', async () => {
    vi.useFakeTimers();
    const onGhostLogin = vi.fn();
    render(<Login onLoginSuccess={() => {}} onGhostLogin={onGhostLogin} />);
    const ghostBtn = screen.getByText('GHOST MODE').closest('button') as HTMLButtonElement;

    fireEvent.click(ghostBtn);
    fireEvent.click(ghostBtn);
    fireEvent.click(ghostBtn);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(onGhostLogin).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe('MockSupabaseClient 安全分支（直接驱动，未配置密码）', () => {
  it('密码未配置（空串）：拒绝登录并提示设置环境变量', async () => {
    vi.stubEnv('VITE_MOCK_ADMIN_PASSWORD', '');
    vi.resetModules();
    const fresh = await import('@yyc3-deepstack/core/supabaseClient');
    const res = await fresh.supabase.auth.signInWithPassword({
      email: 'admin@cloudpivot.local',
      password: 'anything',
    });
    expect(res.data).toBeNull();
    expect(res.error?.message).toContain('该账号密码未配置');
    expect(localStorage.getItem('yyc3_session')).toBeNull();
    vi.unstubAllEnvs();
    // 恢复带密码模块，避免影响后续用例
    vi.stubEnv('VITE_MOCK_ADMIN_PASSWORD', 'pw-admin-test');
    vi.stubEnv('VITE_MOCK_DEV_PASSWORD', 'pw-dev-test');
    vi.resetModules();
    await import('@yyc3-deepstack/core/supabaseClient');
  });
});
