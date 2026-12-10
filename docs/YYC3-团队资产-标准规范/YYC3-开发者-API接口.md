---
file: YYC3-开发者-API接口.md
description: YYC³ LeisureAPI 接口规范 — 统一信封 / 鉴权 / 幂等 / 限流 / 29 控制器路由矩阵 / 错误码全表 / Swagger 入口
author: YanYuCloudCube Team <admin@0379.email>
version: v1.0.0
created: 2026-12-10
updated: 2026-12-10
status: stable
tags: [api],[leisure-api],[nestjs],[rest],[envelope],[idempotency]
category: developer
language: zh-CN
audience: developers,integrators
complexity: intermediate
---

<div align="center">

# YYC³（YanYuCloudCube）LeisureAPI 接口规范

> **_YanYuCloudCube_**
> _言启象限 | 语枢未来_
> **_Words Initiate Quadrants, Language Serves as Core for Future_**
> _万象归元于云枢 | 深栈智启新纪元_
> **_All things converge in cloud pivot; Deep stacks ignite a new era of intelligence_**

---

| 属性         | 值                                   |
| ------------ | ------------------------------------ |
| **文档版本** | v1.0.0                               |
| **发布日期** | 2026-12-10                           |
| **文档性质** | 服务端接口契约（单源实现对应）       |
| **适用范围** | `services/leisure-api` 全部消费端     |

</div>

---

## 📋 目录

- [总览](#总览)
- [统一信封](#统一信封)
- [鉴权与会话](#鉴权与会话)
- [幂等与限流](#幂等与限流)
- [路由矩阵（29 控制器）](#路由矩阵29-控制器)
- [错误码全表](#错误码全表)
- [Swagger 与调试](#swagger-与调试)
- [消费端 SDK](#消费端-sdk)

---

## 总览

- **技术栈**：NestJS 11 + Express 5 + Prisma（Postgres）+ Redis + JWT
- **全局前缀**：`/api/v1`（`app.setGlobalPrefix('api/v1')`，源码 `services/leisure-api/src/main.ts` 单点声明）
- **规模实测**：29 个 `@Controller`，约 180 个端点（72 GET / 82 POST / 15 PUT / 11 DELETE / 少量 PATCH）
- **契约单源**：TypeScript 类型与 API Client 在 `@yyc3/leisure-core`（Web/PWA/Taro/后端共用，禁止各端自行复制）

## 统一信封

全部响应（成功与失败）经全局 `TransformInterceptor` 输出统一信封：

```jsonc
// 成功
{ "code": 0, "msg": "ok", "data": { /* 业务体 */ } }

// 失败（业务错误 / 校验错误 / 鉴权错误一致）
{ "code": 40001, "msg": "missing bearer token", "data": null }
```

- `code = 0` 视为成功；非 0 一律按 [错误码全表](#错误码全表) 解释
- HTTP 状态码与业务码解耦：业务失败常以 200/4xx 返回相同信封体（消费端**只信信封 code**）
- 幂等回放以**快照值**重放（`of(snapshot)` 短路），切忌在拦截器内直接写 `res.json`（会触发 `ERR_HTTP_HEADERS_SENT`）

## 鉴权与会话

| 项 | 约定 |
| ---- | ---- |
| 传输 | `Authorization: Bearer <accessToken>` |
| 登录 | `POST /auth/admin/login`（body：`account` 或 `phone` + `password`；`@Public()` 旁路） |
| 刷新 | `POST /auth/refresh`（body：`refreshToken`；双 token：ACCESS 2h 默认 / REFRESH 7d 默认） |
| 首登改密闸 | `mustChangePassword=true` 时除改密/me 白名单外一律 `40302` |
| 预置口令时限 | 建号/重置后 24h（`PRESET_PASSWORD_TTL_HOURS`）未改密 → `40301` 冻结，须管理员重置 |
| 防爆破 | 同账号连续 5 次密码错误 → 锁定 15 分钟（`42901`） |
| RBAC | `@RequirePerm` 声明式功能码；非 ADMIN 超范围一律 `40301` |
| 门店上下文 | 多店预留：JWT 携带 `storeId`，服务端强制校验归属 |

## 幂等与限流

- **写接口幂等**：`POST` 建议携带 `Idempotency-Key` 头；服务端以 `(storeId, idemKey, path)` 唯一索引落快照，重放返回首次结果
- **幂等键生成**：`newIdempotencyKey()`（`@yyc3/leisure-core`）——优先 `crypto.randomUUID()`，回退 `getRandomValues`，最终回退时间戳+序号
- **限流**：登录等敏感端点按账号/IP 维度限流，超限 `42901`
- **CORS**：生产白名单（`CORS_ORIGINS` 逗号分隔完整 origin）；dev 放行任意源

## 路由矩阵（29 控制器）

> 完整 OpenAPI 以 Swagger 为准（见下节）；下表为控制器级域矩阵，路径均省略前缀 `/api/v1`。

| 域 | 控制器路径 | 说明 |
| ---- | ---- | ---- |
| 认证 | `auth` | 登录/刷新/改密/me（`@Public` 仅登录与刷新） |
| 人员 | `artists` · `artist-groups` · `artist-levels` · `staff` | 艺人档案/分组/等级/员工 |
| 考勤 | `attendance` | 签到/签退/报备/实时看板/汇总 |
| 场次 | `sessions` | 上钟/下钟/串台/转包厢/列表 |
| 台费 | `stage-fee-rules` · `stage-fee` | 规则 CRUD / 流水（充值·扣费·冲正） |
| 台票 | `ticket-rules` · `tickets` | 规则/购买/核销/余额 |
| 订单 | `orders`（room 模块内） · `goods` · `reports` | 房单/商品/经营报表 |
| 房态 | `store/room-types` · `store/rooms` · `room` | 房型/房间/开台关台 |
| 预约 | `bookings` | 预约流转（BOOKED→ARRIVED/CANCELLED，终态锁定） |
| 派单 | `dispatch` | 轮台队列（ROTATION/MIXED，越序规则） |
| 分账/交接 | `split` · `handover` | 分账结算 / 交接班（接班码 TTL） |
| 审批 | `approvals` | 挂起单审批流 |
| 对账 | `recon`（reports 模块） · `reviews` | 对账列表/历史 / 评价 |
| 展示 | `showcase` | 秀场投屏 |
| 通知 | `notices` · `chat` · `tasks` · `customers` · `feedback` | 公告/聊天(WS)/任务/客户/反馈 |
| 门店配置 | `store-config/artist-settings` | 门店级艺人设置 |
| 语音盒子 | `voice-box`（scene 签名） | 叫钟联动（HMAC-SHA256，私网限定） |
| 观测 | `metrics` | Prometheus 指标（`lm_unhandled_total` 等） |

## 错误码全表

> 单源：`packages/leisure-core/src/errors.ts`（`ERR` 常量，四端共用判断逻辑）。

| 码 | 常量 | 含义 |
| ---- | ---- | ---- |
| 40001 | `UNAUTHENTICATED` | 未认证/令牌缺失或失效 |
| 40301 | `FORBIDDEN` | 越权（含预置口令超时冻结） |
| 40302 | `PASSWORD_CHANGE_REQUIRED` | 首登必改密，接口被闸 |
| 40401 | `NOT_FOUND` | 资源不存在 |
| 40901 | `BADGE_DUPLICATED` | 工牌号重复 |
| 40902 | `WECHAT_BOUND_ELSEWHERE` | 微信已绑定其他账号 |
| 40903 | `RULE_LOCKED_BY_SESSION` | 规则被进行中场次锁定 |
| 40904 | `SHOW_LIMIT_REACHED` | 超出上台/串台限制 |
| 40905 | `CHECKOUT_TOO_EARLY` | 未达最早签退时间 |
| 40906 | `ARTIST_HAS_TXN_NO_DELETE` | 有流水不可删艺人 |
| 40907 | `ROOM_NO_DUPLICATED` | 房号店内唯一冲突 |
| 40908 | `ROOM_NOT_OPEN` | 房间未开台 |
| 40909 | `NOT_IN_ROOM` | 不在该房间 |
| 40910 | `ORDER_LIMIT_EXCEEDED` | 自点单超限（笔/日） |
| 40911 | `TICKET_NO_BALANCE` | 台票余额不足 |
| 40912 | `TICKET_EXPIRED` | 台票已过期 |
| 40913 | `BOOKING_STATE_INVALID` | 预约状态流转非法 |
| 40914 | `DISPATCH_ORDER_VIOLATION` | 派单越序 |
| 40915 | `BOOKING_ROOM_HELD` | 包厢被预约锁钟 |
| 41201 | `APPROVAL_PENDING` | 审批挂起中 |
| 42901 | `RATE_LIMITED` | 限流（含登录锁定） |
| 50001 | `PAY_CHANNEL_ERROR` | 支付渠道错误 |

## Swagger 与调试

- dev 环境启动后访问 `/api/v1/docs`（Swagger UI 自动生成）
- 本地冒烟：`scripts/smoke-all-domains.sh`（38 域，部署后必跑）
- 生产探针基线：`GET /api/v1/attendance/realtime` 未带 token 应返回 `401 {"code":40001,...}`

## 消费端 SDK

```ts
// 所有端统一从领域单源导入（禁止自行实现请求层）
import { LeisureApiClient, FetchTransport, newIdempotencyKey, ERR } from '@yyc3/leisure-core'

const client = new LeisureApiClient(new FetchTransport({ baseUrl }), {
  baseUrl,
  getToken: () => localStorage.getItem('token') ?? undefined,
})

const reports = await client.attendance.reports({ businessDate: '2026-12-10' })
```

- Web/PWA 用内置 `FetchTransport`；Taro 端注入 `Taro.request` 同接口适配器
- 业务判断统一用 `ERR.*` 常量与 `LeisureError.code`，禁止硬编码数字

---

<div align="center">

**© 2025-2026 YanYuCloudCube™. All Rights Reserved.**

「***YanYuCloudCube***」 · 「***<admin@0379.email>***」

*All things converge in cloud pivot; Deep stacks ignite a new era of intelligence*

</div>
