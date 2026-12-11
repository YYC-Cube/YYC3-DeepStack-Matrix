/**
 * @file: vitest.config.ts
 * @description: @yyc3/admin 测试配置 — jsdom + istanbul；覆盖率门槛棘轮(达标 85 后上调)
 * @author: YanYuCloudCube Team
 * @version: v0.1.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [admin],[test],[vitest]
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
      // 棘轮基线，达标 85+ 后随战役推进上调（2026-12-12 六包战役 admin 落地实测：
      // stmts 88.16 / branch 81.04 / func 82.45 / lines 92.08，
      // 向下取整到 0.5；两次全量运行数值完全一致，无随机分支抖动）
      thresholds: {
        statements: 88,
        branches: 81,
        functions: 82,
        lines: 92,
      },
    },
  },
});
