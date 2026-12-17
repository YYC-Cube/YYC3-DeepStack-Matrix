/**
 * YYC³ LeisureManage 销售端小程序(Taro4)· Vitest 配置(P5 冒烟接入,2026-12-17)
 * 环境 node:仅测 lib 层纯逻辑,不渲染 Taro 组件;Taro API 以 setup 桩替身。
 * define.API_BASE:镜像 Taro defineConstants 的编译期内联(config/index.ts 同缺省值),
 * 使 src/lib/api.ts 的 `declare const API_BASE` 在测试态可用。
 *
 * coverage: provider 与 vitest 同版钉 5.0.4(vitest 5 + provider 4 不兼容曾致覆盖率恒 0)。
 * ⚠️ desktop 教训:本阶段为冒烟期,刻意不设 thresholds——无 thresholds 的
 *    `vitest run --coverage` exit=0 只代表"能跑完",不代表覆盖率达标;
 *    排期覆盖率战役时须先测实况再注入 thresholds 棘轮(参照 P2-P4 各端口径)。
 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: {
    API_BASE: JSON.stringify('http://127.0.0.1:3001/api/v1'),
  },
  test: {
    environment: 'node',
    setupFiles: ['src/__tests__/setup.ts'],
    include: ['src/__tests__/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary'],
      reportsDirectory: './coverage',
      include: ['src/lib/**/*.ts'],
      exclude: ['src/__tests__/**'],
      // 冒烟阶段不设 thresholds(见文件头 desktop 教训说明)
    },
  },
})
