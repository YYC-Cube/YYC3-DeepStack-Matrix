#!/usr/bin/env node
/**
 * 供应链守卫：禁止 git/tarball 型「异域」依赖进入 lockfile
 * 背景：pnpm 12 的 blockExoticSubdeps 会拒绝 git/codeload tarball 子依赖，
 *       表现为 CI 报 [ERR_PNPM_EXOTIC_SUBDEP]。历史事故：@electron/node-gyp
 *       被 override 成 codeload tarball（应改用 registry 别名或升级 @electron/rebuild ≥4）。
 * 用法：node scripts/check-exotic-deps.mjs [--json]
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = process.cwd()
const PATTERNS = [
  /codeload\.github\.com/,
  /git\+https?:\/\//,
  /github:[^\s"]+\.tar\.gz/,
  /resolution: \{[^}]*tarball: https?:\/\/github\.com/,
]

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'dist') continue
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (name === 'pnpm-lock.yaml' || name === 'pnpm-workspace.yaml') out.push(p)
  }
  return out
}

const bad = []
for (const file of walk(ROOT)) {
  const lines = readFileSync(file, 'utf8').split('\n')
  lines.forEach((line, i) => {
    if (PATTERNS.some((re) => re.test(line))) {
      bad.push({ file: relative(ROOT, file), line: i + 1, text: line.trim().slice(0, 160) })
    }
  })
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ ok: bad.length === 0, violations: bad }, null, 2))
} else if (bad.length === 0) {
  console.log('✅ 供应链守卫通过：未发现 git/tarball 型异域依赖')
} else {
  console.error(`❌ 发现 ${bad.length} 处异域依赖（pnpm 12 blockExoticSubdeps 会拒绝）：`)
  for (const b of bad) console.error(`   ${b.file}:${b.line}  ${b.text}`)
  console.error('修法：改用 registry 别名（如 "@electron/node-gyp": "npm:@electron/node-gyp@10.2.0-electron.2"）')
  console.error('      或升级上游（如 @electron/rebuild ≥4，依赖 registry node-gyp）')
}
process.exit(bad.length === 0 ? 0 : 1)
