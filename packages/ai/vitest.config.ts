/**
 * @file: vitest.config.ts
 * @description: @yyc3/ai 测试配置 — jsdom + istanbul；覆盖率门槛为棘轮策略(基线锁定防回退,达标 85 后上调)
 * @author: YanYuCloudCube Team
 * @version: v0.1.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [ai],[test],[vitest]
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
      // 棘轮基线，达标 85 后上调（2026-12-12 组件测试落地实测：
      // stmts 97.46 / branch 90.74~91.04（随机数据分支有 ±1 抖动）/ func 98.94 / lines 99.58，
      // 向下取整到 0.5，branches 额外留抖动余量）
      thresholds: {
        statements: 97,
        branches: 90.5,
        functions: 98.5,
        lines: 99.5,
      },
    },
  },
});
