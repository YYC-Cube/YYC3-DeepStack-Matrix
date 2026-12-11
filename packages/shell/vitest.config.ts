/**
 * @file: vitest.config.ts
 * @description: @yyc3/shell 测试配置 — jsdom + istanbul；覆盖率门槛棘轮(达标 85 后上调)
 * @author: YanYuCloudCube Team
 * @version: v0.1.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [shell],[test],[vitest]
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/__tests__/**/*.test.{ts,tsx}'],
    testTimeout: 15000,
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'text-summary', 'lcov', 'json-summary'],
      reportsDirectory: './coverage',
      include: ['src/**'],
      exclude: ['src/__tests__/**', 'src/**/*.d.ts'],
      // 棘轮基线（2026-12-12 首轮六包战役 shell 专项，实测向下取整到 0.5）：
      // 覆盖率只升不降 — 后续改动低于该门槛即 CI 失败；提升后同步上调。
      thresholds: {
        statements: 97.0,
        branches: 85.5,
        functions: 96.0,
        lines: 98.0,
      },
    },
  },
});
