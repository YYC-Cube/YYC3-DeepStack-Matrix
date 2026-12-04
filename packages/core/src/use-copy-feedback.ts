/**
 * @file: use-copy-feedback.ts
 * @description: 复制到剪贴板 + 临时反馈状态 Hook（M4-4 自 hooks/useCopyFeedback.ts 上收，五域通用）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-04-20
 * @updated: 2026-10-10
 * @status: active
 * @tags: [hook],[clipboard]
 */

import { useState, useCallback, useRef, useEffect } from "react";

/**
 * 复制到剪贴板 + 临时反馈
 *
 * @param resetMs 反馈重置延迟 (默认 2000ms)
 * @returns [copiedId, copy] — copiedId 为 null 时未复制，非 null 时为当前反馈 key
 *
 * @example
 * // 简单布尔模式
 * const [copied, copy] = useCopyFeedback<boolean>();
 * // 跟踪多消息模式
 * const [copiedId, copy] = useCopyFeedback<string>();
 */
export function useCopyFeedback<T extends string | number | boolean = boolean>(
  resetMs = 2000,
): [T | null, (text: string, id: T) => void] {
  const [copiedId, setCopiedId] = useState<T | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const copy = useCallback(
    (text: string, id: T) => {
      navigator.clipboard?.writeText(text).catch(() => {});
      setCopiedId(id);
      clearTimeout(timerRef.current);
      // 环境拆除守卫:jsdom/SSR 下组件卸载后定时器仍可能触发,
      // react-dom 更新路径要读 window → ReferenceError(CI unhandled error 根因)
      timerRef.current = setTimeout(() => {
        if (typeof window === "undefined") {
          return;
        }
        setCopiedId(null);
      }, resetMs);
    },
    [resetMs],
  );

  // 卸载清理:反馈定时器随之取消(avoid setState-after-unmount / 环境拆除后回调)
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
    },
    [],
  );

  return [copiedId, copy];
}
