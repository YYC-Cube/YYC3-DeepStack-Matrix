import { defineConfig } from 'vitest/config'

/**
 * 测试配置(独立于应用 vite 8 配置;vitest 自带管线)
 * 覆盖率门禁:逻辑层(lib/hooks/config/i18n/stores)≥80% —— Owner 指令
 * UI 组件层(components/)不在门禁口径内,以渲染冒烟 + 视觉链路测试覆盖
 */
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['./vitest.setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/lib/**', 'src/hooks/**', 'src/config/**', 'src/i18n/**', 'src/stores/**'],
      exclude: ['src/**/index.ts'],
      thresholds: {
        lines: 80,
        statements: 80,
        functions: 80,
        branches: 70,
      },
    },
  },
})
