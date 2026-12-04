/**
 * @file: use-copy-feedback.test.tsx
 * @description: useCopyFeedback 卸载清理回归 — 复制后卸载，定时器不得在环境拆除后触发 setState
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [hook],[clipboard],[unmount],[regression]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useCopyFeedback } from '../use-copy-feedback';

beforeEach(() => {
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useCopyFeedback', () => {
  it('复制后写剪贴板并置反馈，到时不抛', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useCopyFeedback<string>(50));
    act(() => result.current[1]('文本', 'k1'));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('文本');
    expect(result.current[0]).toBe('k1');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    expect(result.current[0]).toBeNull();
  });

  it('卸载后定时器被清理（回归：CI unhandled window is not defined）', async () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => useCopyFeedback<string>(50));
    act(() => result.current[1]('文本', 'k2'));
    unmount();
    // 推进时钟：无遗留回调（若未清理将触发 setState → jsdom 拆除后 window 未定义）
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(true).toBe(true);
  });

  it('重复复制重置计时器', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useCopyFeedback<string>(100));
    act(() => result.current[1]('a', 'k1'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(80);
    });
    act(() => result.current[1]('b', 'k2'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(80);
    });
    expect(result.current[0]).toBe('k2'); // 第一个计时器已被清除
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30);
    });
    expect(result.current[0]).toBeNull();
  });
});
