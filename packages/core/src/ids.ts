/**
 * @file: ids.ts
 * @description: 唯一 id 生成器单源（家族纪律：禁止 id 模板直用 Date.now()）
 * @author: YanYuCloudCube Team
 * @version: v1.0.1
 * @created: 2026-12-10
 * @updated: 2026-12-10
 * @status: active
 * @tags: [core],[ids],[id-generation],[discipline]
 *
 * WHY：`id: \`xxx-${Date.now()}\`` 在同毫秒批量生成时产生重复 id —— 按 id 批量操作
 *      （toggleLock/update/remove/React key）会一次命中多项，批量场景偶数次翻转回原值。
 *      2026-12-10 CI flake（user-mgmt 批量操作）与 G8 R4 禁式即由此而来。
 *
 * 形制：
 *   newId('msg')          → msg-<epochMs><seq3>            （纯数字尾段，兼容 /^msg-\d+$/ 类断言）
 *   newId('tab', true)    → tab-<epochMs><seq3>-<rand6>    （需要随机段的旧契约，如 /^tab-\d+-[a-z0-9]+$/）
 *   newId(`a-b`)          → a-b-<epochMs><seq3>            （前缀可含模板变量/连字符）
 *
 * 唯一性：进程内单调序号（同毫秒 ≤999 次唯一；跨毫秒靠时间戳）。
 *         random=true 追加随机段：优先 crypto.randomUUID/getRandomValues（供应链惯例），
 *         无 WebCrypto 环境退回时间戳数字段 —— **非加密材料**，仅用于 id 去重。
 */

let seq = 0

/** 随机段（非加密材料，仅 id 去重；优先 WebCrypto；无 WebCrypto 环境退回时间戳数字段） */
function randSeg(stamp: string): string {
  const c = (globalThis as { crypto?: Crypto }).crypto
  if (c?.randomUUID) return c.randomUUID().replace(/-/g, '').slice(0, 6)
  if (c?.getRandomValues) {
    const buf = new Uint8Array(3)
    c.getRandomValues(buf)
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('')
  }
  return stamp.slice(-6)
}

export function newId(prefix = 'id', random = false): string {
  seq = (seq % 1000) + 1
  const stamp = `${Date.now()}${String(seq).padStart(3, '0')}`
  if (!random) return `${prefix}-${stamp}`
  return `${prefix}-${stamp}-${randSeg(stamp)}`
}
