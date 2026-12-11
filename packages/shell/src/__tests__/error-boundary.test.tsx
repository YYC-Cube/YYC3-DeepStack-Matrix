/**
 * @file: error-boundary.test.tsx
 * @description: ErrorBoundary 组件测试 — page/module/widget 三级降级 UI/fallback 两种形态/Figma 平台错误静默/重置与复制链路
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [shell],[error-boundary],[component],[test]
 */
import type { ErrorInfo } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { ErrorBoundary } from '../ErrorBoundary';

/* ── 测试用炸弹组件 ──
 * 注意：React 19 对渲染期错误会先静默重试一次渲染 —— 若重试不再抛错则直接渲染成功输出、
 * 不落降级 UI。因此炸弹必须持续抛错（armed），由测试显式解除武装来验证 reset 链路。 */
let armed = false;
function Bomb({ message = 'boom' }: { message?: string }) {
  if (armed) {
    throw new Error(message);
  }
  return <div>children-ok</div>;
}

const FIGMA_ERROR = () => {
  const err = new Error('The message port was destroyed');
  err.name = 'AbortError';
  return err;
};

const noopInfo = (stack = '\n    in Bomb') => ({ componentStack: stack }) as ErrorInfo;

describe('ErrorBoundary 纯逻辑（getDerivedStateFromError / componentDidCatch）', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('普通错误：getDerivedStateFromError 置 hasError + error', () => {
    const err = new Error('normal-crash');
    const state = ErrorBoundary.getDerivedStateFromError(err);
    expect(state).toEqual({ hasError: true, error: err });
  });

  it('Figma 平台错误（AbortError + message port 语义）：返回 null 不触发边界 UI', () => {
    expect(ErrorBoundary.getDerivedStateFromError(FIGMA_ERROR())).toBeNull();
    // 纯消息匹配分支
    expect(ErrorBoundary.getDerivedStateFromError(new Error('IframeMessage timeout'))).toBeNull();
  });

  it('componentDidCatch：普通错误走 captureError + setState + onError 回调', () => {
    const onError = vi.fn();
    const boundary = new ErrorBoundary({ source: 'TestSource', onError });
    const setStateSpy = vi.spyOn(boundary, 'setState');

    const err = new Error('caught-crash');
    boundary.componentDidCatch(err, noopInfo());

    expect(setStateSpy).toHaveBeenCalledTimes(1);
    const payload = setStateSpy.mock.calls[0][0] as { errorInfo: ErrorInfo; appError: { source?: string; category: string; severity: string } };
    expect(payload.errorInfo.componentStack).toContain('in Bomb');
    expect(payload.appError.category).toBe('RUNTIME');
    expect(payload.appError.severity).toBe('critical');
    expect(payload.appError.source).toBe('TestSource');
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBe(err);
  });

  it('componentDidCatch：Figma 平台错误早退 — 不 captureError、不 setState、不回调', () => {
    const onError = vi.fn();
    const boundary = new ErrorBoundary({ onError });
    const setStateSpy = vi.spyOn(boundary, 'setState');

    boundary.componentDidCatch(FIGMA_ERROR(), noopInfo());
    expect(setStateSpy).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });
});

describe('ErrorBoundary 渲染降级', () => {
  beforeEach(() => {
    cleanup();
    armed = false;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // jsdom 未实现 clipboard
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it('无错误时透传 children；page 级降级：标题/错误消息/三个动作按钮', () => {
    render(
      <ErrorBoundary>
        <Bomb />
        <span>extra-child</span>
      </ErrorBoundary>,
    );
    expect(screen.getByText('children-ok')).toBeTruthy();

    // 注入错误
    armed = true;
    render(
      <ErrorBoundary source="PageTest">
        <Bomb message="page-crash" />
      </ErrorBoundary>,
    );
    expect(screen.getByText('系统异常')).toBeTruthy();
    expect(screen.getByText('CP-IM 捕获到一个运行时错误')).toBeTruthy();
    expect(screen.getByText('page-crash')).toBeTruthy();
    expect(screen.getByText('重新加载')).toBeTruthy();
    expect(screen.getByText('返回首页')).toBeTruthy();
    expect(screen.getByText('复制报告')).toBeTruthy();
    expect(screen.getByText('CP-IM ErrorBoundary v1.0')).toBeTruthy();
  });

  it('展开/收起错误详情：堆栈跟踪 + 组件堆栈', () => {
    armed = true;
    render(
      <ErrorBoundary>
        <Bomb message="detail-crash" />
      </ErrorBoundary>,
    );
    expect(screen.queryByText('堆栈跟踪:')).toBeNull();

    fireEvent.click(screen.getByText('展开错误详情'));
    expect(screen.getByText('堆栈跟踪:')).toBeTruthy();
    expect(screen.getByText('组件堆栈:')).toBeTruthy();
    // React 19 组件堆栈格式与旧版不同（at <Bomb>），仅断言包含 Bomb 标识的 PRE 块存在
    const stacks = screen.getAllByText((_, el) => (el?.textContent ?? '').includes('Bomb') && el?.tagName === 'PRE');
    expect(stacks.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByText('收起错误详情'));
    expect(screen.queryByText('堆栈跟踪:')).toBeNull();
  });

  it('重新加载：重置状态后 children 恢复渲染', () => {
    armed = true;
    render(
      <ErrorBoundary>
        <Bomb message="reset-crash" />
      </ErrorBoundary>,
    );
    expect(screen.getByText('系统异常')).toBeTruthy();

    // 解除武装后重置 → children 恢复渲染
    armed = false;
    fireEvent.click(screen.getByText('重新加载'));
    expect(screen.getByText('children-ok')).toBeTruthy();
    expect(screen.queryByText('系统异常')).toBeNull();
  });

  it('复制报告：写入剪贴板 + 按钮转「已复制」+ 2s 后复原（fake timers）', async () => {
    vi.useFakeTimers();
    armed = true;
    render(
      <ErrorBoundary>
        <Bomb message="copy-crash" />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByText('复制报告'));

    // Promise resolve 后置 copied
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
    const report = vi.mocked(navigator.clipboard.writeText).mock.calls[0][0] as string;
    expect(report).toContain('=== CP-IM 错误报告 ===');
    expect(report).toContain('消息: copy-crash');
    expect(report).toContain('=== 组件堆栈 ===');
    expect(screen.getByText('已复制')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText('复制报告')).toBeTruthy();
    vi.useRealTimers();
  });

  it('返回首页：handleGoHome 写 window.location.href（jsdom 导航仅告警不抛错）', () => {
    armed = true;
    const { container } = render(
      <ErrorBoundary>
        <Bomb message="home-crash" />
      </ErrorBoundary>,
    );
    const homeBtn = screen.getByText('返回首页');
    expect(() => fireEvent.click(homeBtn)).not.toThrow();
    void container;
  });

  it('widget 级：最小化展示「组件加载失败」+ 重试按钮', () => {
    armed = true;
    render(
      <ErrorBoundary level="widget">
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText('组件加载失败')).toBeTruthy();
    expect(screen.queryByText('系统异常')).toBeNull();
    // 解除武装后重试 → children 恢复
    armed = false;
    fireEvent.click(screen.getByRole('button'));
    expect(screen.queryByText('组件加载失败')).toBeNull();
  });

  it('module 级：中等展示「模块加载异常」+ 错误消息 + 复制/重载', () => {
    armed = true;
    render(
      <ErrorBoundary level="module" source="PageContent">
        <Bomb message="module-crash" />
      </ErrorBoundary>,
    );
    expect(screen.getByText('模块加载异常')).toBeTruthy();
    expect(screen.getByText('module-crash')).toBeTruthy();
    expect(screen.getByText('复制错误')).toBeTruthy();
    expect(screen.getByText('重新加载')).toBeTruthy();
  });

  it('自定义 fallback 元素：直接替换降级 UI', () => {
    armed = true;
    render(
      <ErrorBoundary fallback={<div>custom-fallback-ui</div>}>
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText('custom-fallback-ui')).toBeTruthy();
    expect(screen.queryByText('系统异常')).toBeNull();
  });

  it('自定义 fallback 函数：接收 error 与 reset — reset 后 children 恢复', () => {
    armed = true;
    render(
      <ErrorBoundary
        fallback={(error, reset) => (
          <div>
            <span>fn-fallback: {error.message}</span>
            <button onClick={reset}>fn-reset</button>
          </div>
        )}
      >
        <Bomb message="fn-crash" />
      </ErrorBoundary>,
    );
    expect(screen.getByText('fn-fallback: fn-crash')).toBeTruthy();
    armed = false;
    fireEvent.click(screen.getByText('fn-reset'));
    expect(screen.getByText('children-ok')).toBeTruthy();
  });

  it('onError 回调：携带 error 与含组件堆栈的 errorInfo', () => {
    const onError = vi.fn();
    armed = true;
    render(
      <ErrorBoundary onError={onError}>
        <Bomb message="cb-crash" />
      </ErrorBoundary>,
    );
    expect(onError).toHaveBeenCalledTimes(1);
    expect((onError.mock.calls[0][0] as Error).message).toBe('cb-crash');
    expect((onError.mock.calls[0][1] as ErrorInfo).componentStack).toContain('Bomb');
  });

  it('children 为空且无错误：渲染 null', () => {
    const { container } = render(<ErrorBoundary />);
    expect(container.textContent).toBe('');
  });
});
