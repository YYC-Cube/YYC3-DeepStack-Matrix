/**
 * R5 回归(Mimosa 候选甄别报告 2026-12-12):PluginSandbox `new Function` 伪沙箱收紧
 * - 数据表达式优先 JSON 安全解析(零代码执行)
 * - 原型链逃逸向量(constructor.constructor / __proto__ / getPrototypeOf → Function → globalThis)静态黑名单拒绝
 * - 入参受限:非空 string + 长度上限
 * - 良性表达式(白名单全局 + context 注入)不受影响
 * 残留风险:伪沙箱本质未变(黑名单不可穷尽),真隔离按报告 R5 处置项 (a) 另行落地,见 PluginLoader.ts 注释
 */
import { describe, expect, it } from 'vitest'
import { PluginSandbox } from '../../../ide/llm/PluginLoader'

const sandbox = new PluginSandbox({ enabled: true })

describe('PluginSandbox R5 收紧(2026-12-12)', () => {
  it('数据表达式走 JSON 安全解析,零代码执行返回原始数据', async () => {
    await expect(sandbox.execute<object>('{"a":1,"b":[1,2]}', {})).resolves.toEqual({ a: 1, b: [1, 2] })
    await expect(sandbox.execute<number>('42', {})).resolves.toBe(42)
    await expect(sandbox.execute<string>('"hello"', {})).resolves.toBe('hello')
    await expect(sandbox.execute<boolean>('true', {})).resolves.toBe(true)
  })

  it('良性表达式求值(白名单全局 + context 注入)不受影响', async () => {
    await expect(sandbox.execute<number>('a + b', { a: 1, b: 2 })).resolves.toBe(3)
    await expect(sandbox.execute<number>('Math.max(x, 10)', { x: 7 })).resolves.toBe(10)
    await expect(sandbox.execute<string>('JSON.stringify(v)', { v: { k: 1 } })).resolves.toBe('{"k":1}')
  })

  it('原型链逃逸 PoC(constructor.constructor → Function → globalThis)被拒', async () => {
    // 修复前:new Function 沙箱沿原型链拿到全局 Function 构造器 → 泄漏 globalThis
    await expect(
      sandbox.execute('({}).constructor.constructor("return globalThis")()', {}),
    ).rejects.toThrow(/forbidden token "constructor"/i)
  })

  it('__proto__ / getPrototypeOf / Function 直呼等逃逸向量被拒', async () => {
    await expect(
      sandbox.execute('({}).__proto__.constructor("return 1")()', {}),
    ).rejects.toThrow(/forbidden token/i)
    await expect(
      sandbox.execute('Object.getPrototypeOf(Object)', {}),
    ).rejects.toThrow(/forbidden token "getPrototypeOf"/i)
    await expect(
      sandbox.execute('Function("return 1")()', {}),
    ).rejects.toThrow(/forbidden token "Function"/i)
    await expect(
      sandbox.execute('eval("1+1")', {}),
    ).rejects.toThrow(/forbidden token "eval"/i)
  })

  it('入参受限:空串与超长表达式直接拒绝', async () => {
    await expect(sandbox.execute('', {})).rejects.toThrow(/non-empty string/i)
    const long = '1+'.repeat(3000) + '1' // 6001 chars > 4000 上限
    await expect(sandbox.execute(long, {})).rejects.toThrow(/exceeds/i)
  })
})
