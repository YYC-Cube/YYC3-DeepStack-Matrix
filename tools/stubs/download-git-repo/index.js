/**
 * download-git-repo 安全 stub（替代上游 3.0.2）
 * =================================================
 * 上游自 2021 停维护，其依赖链含无补丁的高危漏洞：
 *   - decompress@4 → GHSA-mp2f-45pm-3cg9 / GHSA-hrh2-vp3x-79xf（critical，解压路径穿越）
 *                    GHSA-h39j-r5qq-r9mm / GHSA-jwp9-9v96-94mx（moderate，Zip Slip / hardlink）
 *   - git-clone@0.1 → GHSA-8jmw-wjr8-2x66（high，命令注入，上游 2017 停更）
 *   - got@8 → 老链（socket 重定向等）
 *
 * 本项目策略（docs/YYC3-质量-依赖安全闭环-20261204.md）：
 *   禁用 `taro init` 模板下载，脚手架模板一律本地化；此 stub 把上述漏洞链
 *   物理移出依赖树（lockfile 不再包含 decompress/git-clone/got@8/file-type@4）。
 *   若有流程误用该 API，显式抛错并指向替代做法（不静默成功）。
 */
'use strict'

function download() {
  throw new Error(
    '[security-stub] download-git-repo 已按安全策略禁用（GHSA-mp2f-45pm-3cg9 等无补丁链）。' +
      '请勿使用 `taro init` 拉取远程模板——本项目模板本地化；' +
      '如需初始化请使用本地模板目录。详见 docs/YYC3-质量-依赖安全闭环-20261204.md',
  )
}

module.exports = download
module.exports.default = download
