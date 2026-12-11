---
file: docs/CHANGELOG.md
description: YYC³ CloudPivot Intelli-Matrix 变更日志 — 发版线 / 治理战役 / 文档批次时间线
author: YanYuCloudCube <admin@0379.email>
version: v1.2.0
created: 2026-12-05
updated: 2026-12-12
status: active
tags: [changelog],[release],[timeline]
category: changelog
language: zh-CN
---

# YYC³ CloudPivot Intelli-Matrix · 变更日志

> 口径：本文件收录**面向使用者可感知**的发版线、治理战役与文档批次；逐 commit 明细以 git log 为准，拆分期全程实录见 [YYC3-组件拆分-指导文档/](YYC3-组件拆分-指导文档/) 各 Phase 台账。遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 精神，倒序排列。

## [测试批次 v1.4.0] - 2026-12-12

### 测试与修复（本批次 · classic/desktop 覆盖率冲刺 — 三端全绿）

- **三端四项门禁全部通过**：web-full 90.64/90.14/90.32/80.29、**classic 89.70/88.65/85.85/80.13**、**desktop 89.68/88.63/85.85/80.13**（行/语句/函数/分支）——classic/desktop `vitest run --coverage` 双双 exit=0（285 文件/5052 用例），desktop 补 thresholds 80/70/80/80（原仅 reportOnFailure）
- **新增 8 个端特有测试文件 / 182 用例**（字节级回植 desktop，md5 一致）：SDK 全链路/音乐播放器全命令面/语音档案+设置+情绪/智能路由+导航+音频/九库矩阵/组件渲染/SystemSettings(分支 41.5%→97.5%)/UnifiedSettingsPanel(0%→98.5%)
- **测试驱动修复 8 处真实缺陷**（两端源同步，含回归断言）：空 playlist 渲染崩溃；`volume_down` 增量不保号（「小声点」反向放大音量）；`intelligentRoute` 按索引取错 MCP 工具必崩；意图置信度分母错（两策略死分支）；心跳超时定时器泄漏；`conversationHistory` 无守卫；`latencyMs !== null` 漏判 undefined（空 "ms" 尾巴）；`SkillComposer` 注入面（前批）
- **登记待 Owner 决策**：SystemSettings "危险区"按钮未绑定 onClick 等五项（详见 `docs/logs/2026-12-12-CD覆盖率冲刺-会话日志.md` §4）

## [测试批次 v1.3.0] - 2026-12-10

### 测试与修复（本批次 · P1-1/P1-2/P2 冒烟 + R4 收尾）

- **app-ai-assistant 覆盖率收口**：函数 60.45 → **90.00**、行 62.40 → **85.75**、语句 84.85、分支 70.31，`vitest run --coverage` **exit=0**（50 文件/572 用例；旧记录 81.38/70.68 经 087e44c 同条件复测确认不可复现，已更正）
- **测试驱动修复 3 处真实缺陷**：①`VoiceCommandParser` 参数正则不容忍空格（ASR 文本汉字与数字间常插空格 → 音量/跳转/快进快退/曲目序号恒 `undefined`）；②`usePageConfig` 去前导斜杠后与注册表（path 均以 `/` 开头）比较 → 除 `/` 外页面配置全丢；③`usePageConfig` 的 `useLocation` 与 `main.tsx` 的 `RouterProvider` 分属 `react-router-dom`/`react-router` 双实例 → context 断裂，统一 `react-router`
- **三同源端首批补测**：`yyc3-core` 零覆盖模块 `SkillRecommender` + `AgentLayers` 落三端（各 +23 用例），web-full 行 64.37→67.14、classic 52.05→54.07、desktop 51.99→54.01；缺口清单与批次路线入 `docs/YYC3-质量-测试覆盖率实况-20261204.md`
- **Nest11 冒烟演练**：临时 PG(5439)+Redis(6390)+API(3999) 迁移→seed→**38/38 域 PASS**；登记「全新 seed 无 chat 群」为首次冒烟前置条件；生产 3002 未触碰
- **R4 纪律收尾**：`packages/core/src/ids.ts` 单源（时间戳+单调序号，可选随机段）+ 128 文件 codemod + 5 处空前缀手修；`docs-lint` R4 由棘轮转**全量硬门禁**
- **依赖安全**：`css-what` 6.2.2/7.0.0 → **8.1.0**（GHSA-4x64-245j-54h4 / GHSA-2xp8-p559-r942 / GHSA-9j36-46c5-8qff 三条 moderate 闭环）；`pnpm audit` 零告警、Dependabot open 3 → 0，Taro weapp/h5 构建实证

## [文档批次 v1.2.0] - 2026-12-10

### 文档与结构（本批次 · apps 规范化 + 遗留执行）

- **apps/ 七端根目录架构规范化**：7/7 端 `README.md` 统一标规范式（front matter + 四行家族标语 + 「规范速览」表 + 品牌页脚）；`app-leisure-web` / `app-mp-artist` 新建 README（原仅 README-DEV）；5 端 README 修复旧仓名星链（`YYC3-Cloud-Intelli-Matrix` → `YYC3-DeepStack-Matrix`）与失效翻译链接（`README.zh-CN.md`）；3 端补 `"private": true`（desktop/web-classic/web-full，防误发布）
- **全局文档统一**：`docs/YYC3-质量-*`（2 份）与风险移交台账补 YAML front matter + 品牌标语行；`docs/logs/*`（3 份）补品牌标语；`docs/README.md` / 附录 G0-G7 → **G0-G8** 口径同步
- **G8 新门禁**（`scripts/docs-lint.mjs`）：文档 front matter 必填键 / 品牌标语 / 相对链接可解析 / id 模板 `Date.now` 禁式（身份集合硬门禁 + 133 文件存量棘轮告警）——接入 `verify-gates.sh`，gates 由八阶段升为**九阶段 G0-G8**
- **P1 执行**：分支保护 required checks 由 `gates/sast/lighthouse` 扩为 **+coverage**（gh api 实测回读四检查）
- **README 徽章**：门禁徽章文案同步 G0-G8

## [文档批次 v1.1.0] - 2026-12-05

### 文档（本批次 · docs/readme-badges-20261205）

- **README 徽章体系五组制重构**：修复视觉基线徽章断链（v1.0.0 误粘多行文本进链接目标）；顶图对齐家族标规（`public/yyc3-family.png` 原尺寸 1800×450，`yyc3-matrix.png` 移中图位）；补版本（monorepo v1.0.0）/ 文档总导航 / npm 血统三枚徽章；Electron 41→42 与 tsc「6 apps」→ 七端两处数值校真；四行家族标语；新增 Mermaid 包依赖拓扑（十三包 package.json 实测）；双 scope 血统注记；FAQ 八问；变更历史表；家族署名标尾
- **docs/README.md v3.0.0 → v4.0.0**：v3.0.0 指向已删除的 `00-YYC³-CP-IM-*` 编号目录（幽灵链接全死），按实况目录树重建为十类目导航（总览/架构/开发/测试/部署/安全/质量/贡献/变更日志/归档）
- **docs/YYC3-徽章体系-简要说明.md v1.0.0 → v1.1.0**：五组制 29 枚明细；新增 §3.1 静态真链纪律（与家族 apps 线范式对齐：不伪造状态、零运行 workflow 不挂动态徽章、license 静态文本实测）
- **docs/CHANGELOG.md 新建**（本文件）

## [四件套 0.2.x] - 2026-11-28

### 发布（npm · DeepStack 血统线）

- `@yyc3-deepstack/core` **0.2.0** · `@yyc3-deepstack/store` **0.2.0** · `@yyc3-deepstack/ui` **0.2.0**（[#28](https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/pull/28) 分支缺口冲刺 batch 5，四项覆盖 85.93/89.39/89.03 过 85% 门禁后随发版线定版）
- `@yyc3-deepstack/ide` **0.2.1**（[#29](https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/pull/29) xterm addon peer 冲突修复后定版）
- 四包均已上 [npm org yyc3-deepstack](https://www.npmjs.com/org/yyc3-deepstack)，版本锚定登记于 [YYC3-Package-Ops](https://github.com/YYC-Cube/YYC3-Package-Ops)

## [质量战役] - 2026-12-04

### 测试与安全

- **覆盖率实况成文**（[YYC3-质量-测试覆盖率实况-20261204](YYC3-质量-测试覆盖率实况-20261204.md)）：7 包四项 ≥85 强门禁 + 端侧达标路线 P1-P5
- **依赖安全闭环成文**（[YYC3-质量-依赖安全闭环-20261204](YYC3-质量-依赖安全闭环-20261204.md)）：`pnpm audit` 176 漏洞 → **0 告警**（7 crit/66 high 全清）、Nest 11 迁移、豁免台账清零、`tools/stubs/` 无补丁链物理移除
- useCopyFeedback 卸载清理修复（CI coverage job `window is not defined` 根因）+ 3 条回归用例
- leisure-core 分支缺口收口：v8 计数口径 83.08 → 87.96

## [移交收口] - 2026-11-07

### 治理

- 工作区更名定型 **YYC3-DeepStack-Matrix**（移交清单 #7 处置：slug 与品牌叙事并存）
- `@yyc3/ide` → `@yyc3-deepstack/ide` 名字归 DeepStack 拍板执行（#15）
- G7 元门禁上线：apps/* packages/* 目录全覆盖断言（移交清单 #2）
- 风险移交处置台账 v1.6.0 成文（[YYC3-风险移交-台账/](YYC3-风险移交-台账/)）

## [统一拆分期] - 2026-10 ~ 2026-11

### 架构

- 四个同源历史项目（P1 结构范式 / P2 沙箱韧性 / P3 工程门禁 / P4 功能纵深）统一拆分收敛为 pnpm Monorepo：七端 + 十三包 + 服务一栈
- 全程实录：主文档 v1.22 + phase0-6 ledger（视觉基线 61 张 / a11y / 包化 / 偏差登记），见 [YYC3-组件拆分-指导文档/](YYC3-组件拆分-指导文档/)

---

**维护方**: YanYuCloudCube
**反馈渠道**: <admin@0379.email>

> **_YYC³_**（YanYuCloudCube™ · 注册商标）｜ 言启象限 | 语枢未来
> ***Words Initiate Quadrants, Language Serves as Core for the Future***
> 万象归元于云枢 ｜ 深栈智启新纪元
> ***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***
