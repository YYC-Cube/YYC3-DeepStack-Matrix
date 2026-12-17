/**
 * YYC³ LeisureManage Web 管理端 · Vitest 配置(P5 冒烟接入,2026-12-17)
 * 环境 jsdom(auth store 的 localStorage 持久化 / api 层 window.location);
 * 测试目录 src/__tests__(G4 失效 vi.mock 扫描的既定发现路径之一)。
 *
 * coverage: provider 与 vitest 同版钉 5.0.4(vitest 5 + provider 4 不兼容曾致覆盖率恒 0)。
 * ⚠️ desktop 教训:本阶段为冒烟期,刻意不设 thresholds——无 thresholds 的
 *    `vitest run --coverage` exit=0 只代表"能跑完",不代表覆盖率达标;
 *    排期覆盖率战役时须先测实况再注入 thresholds 棘轮(参照 P2-P4 各端口径)。
 */
import path from 'path'
import { fileURLToPath } from 'url'
import { defineConfig } from 'vitest/config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/__tests__/**/*.test.{ts,tsx}'],
    exclude: ['node_modules', 'dist'],
    css: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary'],
      reportsDirectory: './coverage',
      include: ['src/lib/**/*.ts', 'src/stores/**/*.ts'],
      exclude: ['src/__tests__/**'],
      // 冒烟阶段不设 thresholds(见文件头 desktop 教训说明)
    },
  },
})
