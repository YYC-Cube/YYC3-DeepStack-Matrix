/**
 * @file: vitest.config.ts
 * @description: @yyc3/leisure-core 测试配置 — node 环境 + v8 覆盖率 + 团队标准 85% 四项门禁
 * @author: YanYuCloudCube Team
 * @version: v0.1.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [leisure-core],[test],[vitest]
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['test/**/*.test.ts'],
    testTimeout: 15000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'lcov', 'json-summary'],
      reportsDirectory: './coverage',
      include: ['src/**/*.ts'],
      exclude: ['src/types.ts', 'src/index.ts', 'src/**/*.d.ts'],
      thresholds: {
        statements: 85,
        branches: 85,
        functions: 85,
        lines: 85,
      },
    },
  },
});
