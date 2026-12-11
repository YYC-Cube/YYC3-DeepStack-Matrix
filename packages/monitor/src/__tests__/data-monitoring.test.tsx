/**
 * @file: data-monitoring.test.tsx
 * @description: DataMonitoring 薄壳组件 — 渲染 Dashboard 转发（与 Dashboard 相同 provider 环境）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[data-monitoring],[component],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { cleanup, render } from './rtl';
import { DataMonitoring } from '../DataMonitoring';
import { useProviderSlice } from '@yyc3-deepstack/store/provider-slice';

if (typeof globalThis.ResizeObserver === 'undefined') {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
}

describe('DataMonitoring', () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ models: [] }), { status: 200 })));
    useProviderSlice.setState({
      configuredModels: [], testingIds: [], ollamaModels: [],
      ollamaLoading: false, ollamaError: null, activeModelId: null,
    });
    await new Promise((r) => setTimeout(r, 130));
    cleanup();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('渲染 Dashboard 全量内容（标题区/统计/节点矩阵/操作流）', () => {
    const { container } = render(
      <MemoryRouter>
        <DataMonitoring />
      </MemoryRouter>,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('等待连接...'); // 无 WS 上下文默认提示
    expect(text).toContain('推理节点矩阵');
    expect(text).toContain('实时操作流');
    expect(text).toContain('推理吞吐量趋势');
    expect(text).toContain('添加节点');
  });
});
