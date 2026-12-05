---
file: docs/CHANGELOG.md
description: YYC³ CloudPivot Intelli-Matrix 变更日志 — 发版线 / 治理战役 / 文档批次时间线
author: YanYuCloudCube <admin@0379.email>
version: v1.0.0
created: 2026-12-05
updated: 2026-12-05
status: active
tags: [changelog],[release],[timeline]
category: changelog
language: zh-CN
---

# YYC³ CloudPivot Intelli-Matrix · 变更日志

> 口径：本文件收录**面向使用者可感知**的发版线、治理战役与文档批次；逐 commit 明细以 git log 为准，拆分期全程实录见 [YYC3-组件拆分-指导文档/](YYC3-组件拆分-指导文档/) 各 Phase 台账。遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 精神，倒序排列。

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
