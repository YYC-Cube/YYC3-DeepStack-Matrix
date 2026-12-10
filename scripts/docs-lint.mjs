#!/usr/bin/env node
/**
 * @file: scripts/docs-lint.mjs
 * @description: G8 文档与纪律扫描 — 文档 front matter/品牌标语/相对链接 一致性 + id 生成禁式（Date.now 模板）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [gates],[docs],[lint],[discipline]
 *
 * 用法：node scripts/docs-lint.mjs
 * 退出码：0=全过；1=存在违规（写入 stdout 明细）
 *
 * 规则集（严格目标；归档目录仅统计不拦截）：
 *  R1 front matter 必填键：file/description/author/version/status
 *  R2 品牌标语：含「言启象限」或「Words Initiate Quadrants」
 *  R3 相对链接可解析（仅 .md，忽略 http/#/mailto）
 *  R4 纪律禁式：源码（packages/<pkg>/src、apps/<app>/src，排除 __tests__）禁止
 *     `id: ` 模板内使用 `${Date.now()}`（同毫秒重复 id → 批量按 id 操作翻转错乱，2026-12-10 CI flake 根因）
 */
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const errors = []

const STRICT_DOCS = [
  'README.md',
  'docs/README.md',
  'docs/CHANGELOG.md',
  'docs/YYC3-质量-测试覆盖率实况-20261204.md',
  'docs/YYC3-质量-依赖安全闭环-20261204.md',
  'docs/YYC3-徽章体系-简要说明.md',
  'docs/YYC3-风险移交-台账/DeepStack-Matrix-风险移交处置-20261107.md',
  ...fs.readdirSync(path.join(root, 'docs/YYC3-团队资产-标准规范'))
    .filter((f) => f.startsWith('YYC3-开发者-') && f.endsWith('.md'))
    .map((f) => `docs/YYC3-团队资产-标准规范/${f}`),
  ...fs.readdirSync(path.join(root, 'docs/logs'))
    .filter((f) => f.endsWith('.md'))
    .map((f) => `docs/logs/${f}`),
  ...fs.readdirSync(path.join(root, 'apps'))
    .filter((d) => fs.existsSync(path.join(root, 'apps', d, 'README.md')))
    .map((d) => `apps/${d}/README.md`),
]

const REQUIRED_KEYS = ['file', 'description', 'author', 'version', 'status']

function relLinkCheck(file) {
  const base = path.dirname(file)
  const text = fs.readFileSync(path.join(root, file), 'utf-8')
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const link = m[1]
    if (/^(https?:|#|mailto:)/.test(link)) continue
    if (link === '...' || link === '…' || link === '目标') continue // 标规范式文档中的占位示例
    const target = link.split('#')[0]
    if (!target) continue
    const abs = path.resolve(root, base, target)
    if (!fs.existsSync(abs)) errors.push(`R3 断链: ${file} → ${link}`)
  }
}

// 根 README 豁免 R1（GitHub 首屏渲染惯例：不置 YAML front matter）
const EXEMPT_FM = new Set(['README.md'])
for (const f of STRICT_DOCS) {
  const abs = path.join(root, f)
  if (!fs.existsSync(abs)) {
    errors.push(`R0 目标缺失: ${f}`)
    continue
  }
  const text = fs.readFileSync(abs, 'utf-8')
  // R1 front matter
  if (!EXEMPT_FM.has(f) && !text.startsWith('---\n')) {
    errors.push(`R1 缺 front matter: ${f}`)
  } else if (!EXEMPT_FM.has(f)) {
    const fm = text.slice(4, text.indexOf('\n---', 4))
    for (const k of REQUIRED_KEYS) {
      if (!new RegExp(`^${k}:`, 'm').test(fm)) errors.push(`R1 front matter 缺 ${k}: ${f}`)
    }
  }
  // R2 品牌标语
  if (!/言启象限|Words Initiate Quadrants/.test(text)) {
    errors.push(`R2 缺品牌标语: ${f}`)
  }
  // R3 链接
  relLinkCheck(f)
}

// R4 纪律禁式：源码 id 模板直接使用 Date.now（同毫秒重复 id 隐患）
const SRC_ROOTS = ['packages', 'apps']
function walk(dir) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name === 'coverage' || e.name === '__tests__') continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...walk(p))
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
  }
  return out
}
const ID_DATE_RE = /id:\s*`[^`]*\$\{Date\.now\(\)\}[^`]*`/
// 棘轮：身份集合（按 id 批量操作的实体）硬门禁；其余存量告警计入 ratchet 报表（P2 战役收敛）
const IDENTITY_HOTLIST = new Set(['packages/store/src/user-mgmt-slice.ts'])
const idWarnings = []
for (const r of SRC_ROOTS) {
  for (const f of walk(path.join(root, r))) {
    const rel = path.relative(root, f)
    const t = fs.readFileSync(f, 'utf-8')
    if (ID_DATE_RE.test(t)) {
      if (IDENTITY_HOTLIST.has(rel)) {
        errors.push(`R4 身份集合 id 模板直用 Date.now（同毫秒重复隐患）: ${rel}`)
      } else {
        idWarnings.push(rel)
      }
    }
  }
}
if (idWarnings.length > 0) {
  console.log(`ℹ️  R4 存量告警（非身份集合，棘轮收敛目标）: ${idWarnings.length} 文件（首 5: ${idWarnings.slice(0, 5).join(', ')}）`)
}

if (errors.length > 0) {
  console.log(`❌ docs-lint 违规 ${errors.length} 条：`)
  for (const e of errors) console.log('  ' + e)
  process.exit(1)
}
console.log(`✅ docs-lint 全过（严格目标 ${STRICT_DOCS.length} 文件：front matter/品牌/链接/纪律禁式）`)
