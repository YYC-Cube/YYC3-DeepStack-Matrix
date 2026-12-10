/**
 * @file: ids.ts
 * @description: 唯一 id 生成器（app 内本地单源 — 自包含红线：本应用禁止 workspace 依赖）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[ids],[self-contained]
 *
 * 与 @yyc3-deepstack/core/ids 同形制（应用自包含，故本地副本；形制变更须两处同步）：
 *   newId('msg')       → msg-<epochMs><seq3>
 *   newId('msg', true) → msg-<epochMs><seq3>-<rand6>
 * 非加密材料；随机段优先 WebCrypto，无 WebCrypto 环境退回时间戳数字段。
 */

let seq = 0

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
