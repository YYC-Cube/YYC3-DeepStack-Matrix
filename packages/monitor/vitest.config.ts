/**
 * @file: vitest.config.ts
 * @description: @yyc3/monitor 测试配置 — jsdom + istanbul；覆盖率门槛棘轮(达标 85 后上调)
 * @author: YanYuCloudCube Team
 * @version: v0.1.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [monitor],[test],[vitest]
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
      // 六包战役棘轮（2026-12-12 基线：组件/hook 深测落地，覆盖率 0% → 93.52/89.19/89.53/94.2）
      // 取实测值向下取整到 0.5；后续只允许上调（棘轮单向）
      thresholds: {
        statements: 93.5,
        branches: 89,
        functions: 89.5,
        lines: 94,
      },
    },
  },
});
