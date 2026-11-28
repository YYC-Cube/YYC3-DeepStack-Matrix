# 自包含红线(SELF-CONTAINED)

本目录**必须包含全部所用源码与资源,零中转拉取**(Owner 指令 2026-11-27;2026-11-29 移动/单独开发复核收口)。核查口径:

| 项 | 状态 | 说明 |
| ---- | ---- | ---- |
| 源码 | ✅ 全在 `src/`(90+ 文件) | 组件/hooks/lib/i18n/types/styles 全部实体拷贝,无 workspace 依赖、无跨目录 import、无 `../../..` 逃逸 |
| 依赖来源 | ✅ 全 registry | package.json 无 `file:`/`git:`/`workspace:` 链接;tsconfig 无 extends(独立编译单元),vite.config 无外部别名 |
| 字体 | ✅ `public/fonts/`(16 woff2 平铺) | Rajdhani+Orbitron 全权重本地化;`styles/fonts.css` → `fonts-local.css` 本地引用。**2026-11-29 修复**:@font-face src 原残留 gstatic 子目录路径(`/fonts/rajdhani/v17/…`、`/fonts/orbitron/v35/…`)而文件平铺于 `public/fonts/` —— 16 处全部 404、字体静默回退;已剥为平铺 basename |
| 媒体资产 | ✅ 代码引用 124 个全落位 | **2026-11-29 补齐 65 个缺失文件(237.3MB)**:dmusic-resources.ts 引用的 D-logo 15 png + Music-A/B/C/D 49 mp3 原引用从未入库(FAmily 快照 public 亦无),真源为 `YYC3-CloudPivot-Intelli-Matrix` 快照 public(65/65 全覆盖,无空格目录),已实体拷入 `public/D-Music/D-logo/` 与 `public/Music-Mp3/` |
| 运行时外链 | ✅ 零 | `grep -rn "https?://" src/` 仅剩模型供应商默认 baseURL(用户可配置项)与错误文案,无资源拉取 |
| 绝对路径 | ✅ 零 | src/配置无 `/Volumes/`、`/Users/` 残留 |
| favicon | ✅ `public/favicon.svg` | index.html 显式引用 |
| 溯源脚本 | ✅ 应用根 `extract-copy*.sh` / `vendor-fonts*.sh` | 抽取清单存档,**构建/运行零引用**;尝试移入 docs/provenance 被工具链钩子拦截,就地保留 |

**移动/单独开发验证口径(2026-11-29)**:本目录为独立编译单元(tsconfig 不 extends 仓库根、vite/test 配置全在应用内、依赖全 registry)——整目录移动或拷出仓外后 `pnpm install && pnpm build` 即可独立工作。

新增依赖/资源时同样落本目录;禁止引用卷上其它快照或仓外路径。
