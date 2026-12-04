/**
 * extract-zip 安全 stub（替代上游 2.0.1）
 * ============================================
 * 上游 registry latest 仍 2.0.1，两条 HIGH symlink 路径穿越公告无补丁：
 *   - GHSA-jmr9-qjv8-65gv（CVE-2026-56876）
 *   - GHSA-7pqw-9j4j-h8q3（CVE-2026-19693）
 * 3.x 为 ESM-only，@puppeteer/browsers 2.x（CJS require）无法升级。
 *
 * 本项目：CI 与本地 Lighthouse 均使用系统 Chrome（lhci chromePath），
 * 浏览器下载/解压路径不触达。此 stub 将漏洞包物理移出依赖树；
 * 若未来需要下载 Chrome，须先更换 @puppeteer/browsers 3.x 线并移除本 stub。
 * 详见 docs/YYC3-质量-依赖安全闭环-20261204.md。
 */
'use strict'

async function extract() {
  throw new Error(
    '[security-stub] extract-zip 已按安全策略禁用（GHSA-jmr9-qjv8-65gv / GHSA-7pqw-9j4j-h8q3 无补丁）。' +
      '本项目使用系统 Chrome（lhci chromePath），不自动下载浏览器；' +
      '如需下载请升级 @puppeteer/browsers 至 3.x 并移除 stub。详见 docs/YYC3-质量-依赖安全闭环-20261204.md',
  )
}

module.exports = extract
module.exports.default = extract
