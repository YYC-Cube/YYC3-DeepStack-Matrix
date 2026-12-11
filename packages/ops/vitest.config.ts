/**
 * @file: vitest.config.ts
 * @description: @yyc3/ops 测试配置 — jsdom + istanbul；覆盖率门槛棘轮(达标 85 后上调)
 * @author: YanYuCloudCube Team
 * @version: v0.1.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [ops],[test],[vitest]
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
      // 棘轮基线，达标 90 后上调（2026-12-12 六包战役 ops 批次组件/hook 深测落地实测：
      // stmts 86.11 / branch 76.09 / func 85.01 / lines 89.08，向下取整到 0.5 锁定防回退）
      thresholds: {
        statements: 86,
        branches: 76,
        functions: 85,
        lines: 89,
      },
    },
  },
});
