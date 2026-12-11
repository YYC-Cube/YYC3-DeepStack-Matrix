/**
 * @file: rtl.ts
 * @description: 测试专用依赖桥 — monitor 包 devDependencies 未声明 @testing-library/react（保持 package.json/lockfile 零改动），
 *   通过相对路径借用 workspace 内 app-ai-assistant 的同版本依赖（该包同时直接声明 RTL 与 @testing-library/dom，
 *   保证 RTL 类型内 `export * from '@testing-library/dom'`（screen/fireEvent/waitFor）可完整解析；
 *   vitest 与 RTL 版本 lockstep 均为 16.3.3）。
 *   组件测试统一 `import { ... } from './rtl'`；与 packages/ai 试点模板同构，额外导出 renderHook 供 hooks 深测使用。
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [monitor],[test],[testing-library],[bridge]
 */
export {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '../../../../apps/app-ai-assistant/node_modules/@testing-library/react';
