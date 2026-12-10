/**
 * usePageConfig.ts
 * =================
 * 页面配置钩子 - 获取和修改当前页面配置
 *
 * @version v1.0.0
 * @created 2026-04-06
 */

import { useState, useEffect, useCallback, useMemo } from "react";
// 与 main.tsx 的 RouterProvider 同源（react-router v7）；避免 react-router-dom 双实例导致 context 断裂
import { useLocation } from "react-router";
import {
  getPageConfigByPath,
  getMergedPageConfig,
  updatePageConfig as updateConfig,
  resetPageConfig as resetConfig,
  type PageConfig,
} from "../config";

export interface UsePageConfigResult {
  config: PageConfig | null;
  isLoading: boolean;
  updateConfig: (overrides: Partial<PageConfig>) => void;
  resetConfig: () => void;
  isEditable: boolean;
  storageKeys: string[];
}

export function usePageConfig(): UsePageConfigResult {
  const location = useLocation();
  const [isLoading, setIsLoading] = useState(true);

  const config = useMemo(() => {
    // 注册表 path 均以 "/" 开头，必须用原始 pathname 匹配
    // （2026-12-10 修复：此前误去前导斜杠，导致除 "/" 外全部页面配置取不到）
    const page = getPageConfigByPath(location.pathname);
    return page ? getMergedPageConfig(page.id) : undefined;
  }, [location.pathname]);

  useEffect(() => {
    setIsLoading(false);
  }, [config]);

  const handleUpdateConfig = useCallback((overrides: Partial<PageConfig>) => {
    if (config?.id) {
      updateConfig(config.id, overrides);
    }
  }, [config?.id]);

  const handleResetConfig = useCallback(() => {
    if (config?.id) {
      resetConfig(config.id);
    }
  }, [config?.id]);

  return {
    config: config ?? null,
    isLoading,
    updateConfig: handleUpdateConfig,
    resetConfig: handleResetConfig,
    isEditable: config?.editable ?? false,
    storageKeys: config?.storageKeys ?? [],
  };
}

export function usePageConfigById(pageId: string): UsePageConfigResult {
  const [isLoading, setIsLoading] = useState(true);

  const config = useMemo(() => {
    return getMergedPageConfig(pageId);
  }, [pageId]);

  useEffect(() => {
    setIsLoading(false);
  }, [config]);

  const handleUpdateConfig = useCallback((overrides: Partial<PageConfig>) => {
    updateConfig(pageId, overrides);
  }, [pageId]);

  const handleResetConfig = useCallback(() => {
    resetConfig(pageId);
  }, [pageId]);

  return {
    config: config ?? null,
    isLoading,
    updateConfig: handleUpdateConfig,
    resetConfig: handleResetConfig,
    isEditable: config?.editable ?? false,
    storageKeys: config?.storageKeys ?? [],
  };
}

export default usePageConfig;
