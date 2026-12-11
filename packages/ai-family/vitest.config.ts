/**
 * @file: vitest.config.ts
 * @description: @yyc3/ai-family 测试配置 — jsdom + istanbul；覆盖率门槛棘轮(达标 85 后上调)
 * @author: YanYuCloudCube Team
 * @version: v0.1.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [ai-family],[test],[vitest]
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
      // 覆盖率棘轮（2026-12-12 lib+hooks 波建立基线，实测值向下取整到 0.5；
      // 后续只允许上调不允许下调）：
      //   Statements 66.32→66.0 / Branches 53.96→53.5 / Functions 62.12→62.0 / Lines 68.45→68.0
      thresholds: {
        statements: 66,
        branches: 53.5,
        functions: 62,
        lines: 68,
      },
    },
  },
});
