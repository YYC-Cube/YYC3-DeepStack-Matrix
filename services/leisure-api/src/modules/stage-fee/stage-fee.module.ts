/**
 * 台费模块:规则 CRUD / 充值 / 手动扣费(阈值审批)/ 流水三查 / 余额 / 冲正
 * 红线(铁律 2):
 * - 台费流水只增不改不删;更正走 REVERSE 反向流水(DB 层 REVOKE 见 docker/mysql-init/02-accounts.sql)
 * - 手动扣费备注必填;金额 ≥ 阈值(默认 500)生成审批单(PENDING 不落流水,审批通过才落账)
 * - 余额 = Σ流水(leisure-core sumFeeBalance);允许负数=对齐实测「未收款」(ALLOW_NEGATIVE_BALANCE)
 * 依据:04-API §4 + 08-测试 C-01~C-15 + 需求全集 §8.3(流水冗余销售经理/组别/包厢字段)
 */
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common'
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNumber,
  IsString,
  Length,
  Matches,
  Min,
} from 'class-validator'
import type { Request } from 'express'
import { UnauthorizedException } from '@nestjs/common'
import {
  ERR,
  LeisureError,
  resolveBusinessDate,
  resolveStageFeeRule,
  sumFeeBalance,
} from '@yyc3/leisure-core'
import { PrismaService } from '../../prisma/prisma.service.js'
import { env } from '../../config/env.js'
import { JwtGuard, RequirePerm, type ReqWithUser } from '../../common/guards/jwt.guard.js'
import { StoreConfigService } from '../store-config/store-config.module.js'

/* ── DTO ── */

class FeeRuleDto {
  @IsInt()
  levelId!: number
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  roomTypeIds!: number[]
  /** 禁 0 元(2026-11-03 裁决):0 元规则命中后静默覆盖档案时薪(§6.5 规则优先),历史实测致时薪 100 销售经理按 0 计费 */
  @IsNumber()
  @Min(0.01)
  amount!: number
}

class RechargeDto {
  @IsInt()
  artistId!: number
  @IsNumber()
  @Min(0.01)
  amount!: number
  /** 收费通道 code(现金/转账/自定义1-3;须在门店通道清单内,服务层二次校验) */
  @IsString()
  @Matches(/^[A-Za-z0-9_]{1,20}$/)
  payChannel!: string
}

class ManualDeductDto {
  @IsInt()
  artistId!: number
  @IsNumber()
  @Min(0.01)
  amount!: number
  @IsString()
  @Length(1, 255)
  remark!: string
}

class ReverseDto {
  @IsString()
  @Length(1, 255)
  remark!: string
}

/* ── Service ── */

@Injectable()
export class StageFeeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeConfig: StoreConfigService,
  ) {}

  /* ── 规则(等级×房型矩阵,A5) ── */

  async listRules(storeId: number, levelId?: number): Promise<unknown> {
    return this.prisma.stageFeeRule.findMany({
      where: { storeId, levelId, deletedAt: null },
      orderBy: [{ levelId: 'asc' }, { id: 'asc' }],
    })
  }

  async createRule(storeId: number, body: FeeRuleDto, operatorId: number): Promise<{ id: number }> {
    await this.assertLevelExists(storeId, body.levelId)
    await this.assertRoomTypesExist(storeId, body.roomTypeIds)
    const created = await this.prisma.stageFeeRule.create({
      data: {
        storeId,
        levelId: body.levelId,
        roomTypeIds: body.roomTypeIds,
        amount: body.amount,
      },
    })
    await this.audit(storeId, operatorId, 'FEE_RULE_CREATE', 'stage_fee_rule', String(created.id), null, created)
    return { id: created.id }
  }

  async updateRule(id: number, storeId: number, body: FeeRuleDto, operatorId: number): Promise<void> {
    const before = await this.prisma.stageFeeRule.findFirst({ where: { id, storeId, deletedAt: null } })
    if (before === null) throw new NotFoundException('台费规则不存在')
    await this.assertRuleEditable(storeId, body.roomTypeIds)
    await this.assertLevelExists(storeId, body.levelId)
    await this.assertRoomTypesExist(storeId, body.roomTypeIds)
    const after = await this.prisma.stageFeeRule.update({
      where: { id },
      data: { levelId: body.levelId, roomTypeIds: body.roomTypeIds, amount: body.amount },
    })
    await this.audit(storeId, operatorId, 'FEE_RULE_UPDATE', 'stage_fee_rule', String(id), before, after)
  }

  async deleteRule(id: number, storeId: number, operatorId: number): Promise<void> {
    const before = await this.prisma.stageFeeRule.findFirst({ where: { id, storeId, deletedAt: null } })
    if (before === null) throw new NotFoundException('台费规则不存在')
    const roomTypeIds = Array.isArray(before.roomTypeIds) ? (before.roomTypeIds as number[]) : []
    await this.assertRuleEditable(storeId, roomTypeIds)
    await this.prisma.stageFeeRule.update({ where: { id }, data: { deletedAt: new Date() } })
    await this.audit(storeId, operatorId, 'FEE_RULE_DELETE', 'stage_fee_rule', String(id), before, null)
  }

  /** C-03:该房型当日已有上钟 → 规则禁改(40903) */
  private async assertRuleEditable(storeId: number, roomTypeIds: number[]): Promise<void> {
    if (roomTypeIds.length === 0) return
    const store = await this.prisma.store.findUnique({ where: { id: storeId } })
    const cut = store?.businessDayCutTime ?? env().BUSINESS_DAY_CUT
    const today = new Date(resolveBusinessDate(new Date(), { cutTime: cut }))
    const count = await this.prisma.showSession.count({
      where: { storeId, businessDate: today, roomTypeId: { in: roomTypeIds } },
    })
    if (count > 0) {
      throw new LeisureError(ERR.RULE_LOCKED_BY_SESSION, '该包厢类型当日已有上钟,规则禁改')
    }
  }

  private async assertLevelExists(storeId: number, levelId: number): Promise<void> {
    const level = await this.prisma.artistLevel.findFirst({
      where: { id: levelId, storeId, deletedAt: null },
    })
    if (level === null) throw new NotFoundException('销售经理等级不存在')
  }

  private async assertRoomTypesExist(storeId: number, roomTypeIds: number[]): Promise<void> {
    const found = await this.prisma.roomType.count({
      where: { storeId, id: { in: roomTypeIds }, status: 1 },
    })
    if (found !== roomTypeIds.length) {
      throw new NotFoundException('包厢类型不存在或已停用')
    }
  }

  /* ── 充值(C-10 幂等由 Idempotency-Key 拦截器承担) ── */

  async recharge(
    p: { artistId: number; amount: number; payChannel: string },
    operator: { sub: number; storeId?: number },
  ): Promise<{ txnId: number; balance: number }> {
    const artist = await this.prisma.artist.findFirst({
      where: { id: p.artistId, deletedAt: null },
    })
    if (artist === null) throw new NotFoundException('销售经理不存在')
    // 收费通道:现金/转账/自定义1-3(门店清单内,后台可编辑);在线支付(抖音预下单+回调)II 期
    const payChannel = await this.storeConfig.assertPayChannel(artist.storeId, p.payChannel)
    const store = await this.prisma.store.findUnique({ where: { id: artist.storeId } })
    const cut = store?.businessDayCutTime ?? env().BUSINESS_DAY_CUT
    const businessDate = new Date(resolveBusinessDate(new Date(), { cutTime: cut }))
    const txn = await this.prisma.stageFeeTxn.create({
      data: {
        storeId: artist.storeId,
        businessDate,
        artistId: artist.id,
        stageName: artist.stageName,
        badgeNo: artist.badgeNo,
        groupId: artist.groupId,
        type: 'RECHARGE',
        amount: p.amount,
        payChannel,
        operatorId: operator.sub,
      },
    })
    await this.audit(artist.storeId, operator.sub, 'FEE_RECHARGE', 'stage_fee_txn', String(txn.id), null, txn)
    const balance = await this.balanceOf(artist.id)
    return { txnId: txn.id, balance }
  }

  /* ── 手动扣费(备注必填;≥阈值走审批) ── */

  async manualDeduct(
    p: { artistId: number; amount: number; remark: string },
    operator: { sub: number; storeId?: number },
  ): Promise<{ txnId?: number; balance?: number; approvalId?: number }> {
    const artist = await this.prisma.artist.findFirst({
      where: { id: p.artistId, deletedAt: null },
    })
    if (artist === null) throw new NotFoundException('销售经理不存在')
    const store = await this.prisma.store.findUnique({ where: { id: artist.storeId } })
    const cut = store?.businessDayCutTime ?? env().BUSINESS_DAY_CUT
    const businessDate = new Date(resolveBusinessDate(new Date(), { cutTime: cut }))

    const threshold = env().MANUAL_DEDUCT_THRESHOLD
    if (p.amount >= threshold) {
      // 高额 → 审批单(PENDING 不落流水;审批通过由 approval 模块落账,C-08)
      const approval = await this.prisma.approval.create({
        data: {
          storeId: artist.storeId,
          bizType: 'MANUAL_DEDUCT',
          bizPayload: {
            artistId: artist.id,
            artistStoreId: artist.storeId,
            businessDate: resolveBusinessDate(new Date(), { cutTime: cut }),
            stageName: artist.stageName,
            badgeNo: artist.badgeNo,
            groupId: artist.groupId,
            amount: p.amount,
            remark: p.remark,
          },
          amount: p.amount,
          applicantId: operator.sub,
          remark: p.remark,
        },
      })
      await this.audit(artist.storeId, operator.sub, 'FEE_MANUAL_APPLY', 'approval', String(approval.id), null, approval)
      // 41201 → HTTP 202(10 号文档 §五 异常映射:审批挂起)
      throw new LeisureError(ERR.APPROVAL_PENDING, '金额达到审批阈值,已生成审批单,审批通过后落账', {
        approvalId: approval.id,
      })
    }

    const txn = await this.prisma.stageFeeTxn.create({
      data: {
        storeId: artist.storeId,
        businessDate,
        artistId: artist.id,
        stageName: artist.stageName,
        badgeNo: artist.badgeNo,
        groupId: artist.groupId,
        type: 'MANUAL_DEDUCT',
        amount: -p.amount,
        refType: 'manual',
        remark: p.remark,
        operatorId: operator.sub,
      },
    })
    await this.audit(artist.storeId, operator.sub, 'FEE_MANUAL_DEDUCT', 'stage_fee_txn', String(txn.id), null, txn)
    const balance = await this.balanceOf(artist.id)
    return { txnId: txn.id, balance }
  }

  /* ── 流水三查(充值/扣费/汇总共用;A9/A10/A11) ── */

  async txns(q: {
    storeId: number
    businessDateFrom: string
    businessDateTo: string
    type?: string
    groupId?: number
    keyword?: string
    page?: number
    pageSize?: number
  }): Promise<{ rows: unknown[]; total: number; totalAmount: number }> {
    const page = Math.max(q.page ?? 1, 1)
    const pageSize = Math.min(q.pageSize ?? 20, 200)
    const where = {
      storeId: q.storeId,
      businessDate: { gte: new Date(q.businessDateFrom), lte: new Date(q.businessDateTo) },
      type: q.type,
      groupId: q.groupId,
      OR:
        q.keyword !== undefined && q.keyword !== ''
          ? [
              { stageName: { contains: q.keyword } },
              { badgeNo: { contains: q.keyword } },
            ]
          : undefined,
    }
    const [rows, total, agg] = await Promise.all([
      this.prisma.stageFeeTxn.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.stageFeeTxn.count({ where }),
      this.prisma.stageFeeTxn.aggregate({ where, _sum: { amount: true } }),
    ])
    return { rows, total, totalAmount: Number(agg._sum.amount ?? 0) }
  }

  /** 余额 = Σ流水(审批挂起单不计入;C-13) */
  async balanceOf(artistId: number): Promise<number> {
    const txns = await this.prisma.stageFeeTxn.findMany({
      where: { artistId },
      select: { amount: true },
    })
    return sumFeeBalance(txns.map((t) => ({ amount: Number(t.amount) })))
  }

  /** 销售端:本人余额+流水(B4 我的流水;scope=ARTIST,强制本人,防水平越权) */
  async my(artistId: number, q: { businessDateFrom: string; businessDateTo: string }): Promise<{
    balance: number
    rows: Array<{ id: number; type: string; amount: string; remark: string | null; refType: string | null; createdAt: Date }>
  }> {
    const where = {
      artistId,
      businessDate: { gte: new Date(q.businessDateFrom), lte: new Date(q.businessDateTo) },
    }
    const [rows, balance] = await Promise.all([
      this.prisma.stageFeeTxn.findMany({
        where,
        orderBy: { id: 'desc' },
        take: 100,
        select: { id: true, type: true, amount: true, remark: true, refType: true, createdAt: true },
      }),
      this.balanceOf(artistId),
    ])
    // Decimal 序列化为字符串(与全局 Decimal→string 口径一致)
    return {
      balance,
      rows: rows.map((r) => ({ ...r, amount: String(r.amount) })),
    }
  }

  /* ── P0-2 时段差异化定价 CRUD(等级×房型基础价的时段覆盖层) ── */
  async listPricingSlots(storeId: number, roomTypeId?: number) {
    const rows = await this.prisma.pricingSlot.findMany({
      where: {
        storeId,
        deletedAt: null,
        ...(roomTypeId !== undefined ? { roomTypeId } : {}),
      },
      orderBy: [{ priority: 'desc' }, { id: 'asc' }],
    })
    return { rows }
  }

  async upsertPricingSlot(p: {
    storeId: number
    id?: number
    roomTypeId: number
    name: string
    daysOfWeek?: number[] | null
    dateFrom?: string | null
    dateTo?: string | null
    startClock: string
    endClock: string
    unitPrice: number
    priority?: number
    status?: number
  }) {
    const toDate = (v?: string | null): Date | null =>
      v === undefined || v === null || v === '' ? null : new Date(v)
    // storeId 不入 data:update 路径禁止改写归属(R1);create 路径单独注入 p.storeId
    const data = {
      roomTypeId: p.roomTypeId,
      name: p.name,
      daysOfWeek: (p.daysOfWeek ?? null) as object,
      dateFrom: toDate(p.dateFrom),
      dateTo: toDate(p.dateTo),
      startClock: p.startClock,
      endClock: p.endClock,
      unitPrice: p.unitPrice,
      priority: p.priority ?? 0,
      status: p.status ?? 1,
    }
    if (p.id !== undefined && p.id > 0) {
      // 租户绑定(R1 修复 2026-12-12):更新前核归属(模式同 updateRule);storeId 不随 data 改写,防行被改挂他店
      const before = await this.prisma.pricingSlot.findFirst({
        where: { id: p.id, storeId: p.storeId, deletedAt: null },
      })
      if (before === null) throw new NotFoundException('计费时段不存在')
      await this.prisma.pricingSlot.update({ where: { id: p.id }, data })
      return { id: p.id }
    }
    const created = await this.prisma.pricingSlot.create({ data: { ...data, storeId: p.storeId } })
    return { id: created.id }
  }

  async deletePricingSlot(id: number, storeId: number) {
    // 租户绑定(R1 修复 2026-12-12):他店时段槽一律视为不存在(模式同 deleteRule)
    const before = await this.prisma.pricingSlot.findFirst({
      where: { id, storeId, deletedAt: null },
    })
    if (before === null) throw new NotFoundException('计费时段不存在')
    await this.prisma.pricingSlot.update({ where: { id }, data: { deletedAt: new Date(), status: 0 } })
    return { ok: true }
  }

  async balance(artistId: number): Promise<{ balance: number }> {
    return { balance: await this.balanceOf(artistId) }
  }

  /* ── 冲正(C-12):REVERSE 反向流水 + 关联原单;原单不动 ── */

  async reverse(
    txnId: number,
    remark: string,
    operator: { sub: number; storeId?: number },
  ): Promise<{ txnId: number; balance: number }> {
    const original = await this.prisma.stageFeeTxn.findUnique({ where: { id: txnId } })
    if (original === null) throw new NotFoundException('原流水不存在')
    if (original.type === 'REVERSE') {
      throw new BadRequestException('冲正流水不可再次冲正')
    }
    const txn = await this.prisma.stageFeeTxn.create({
      data: {
        storeId: original.storeId,
        businessDate: original.businessDate,
        artistId: original.artistId,
        stageName: original.stageName,
        badgeNo: original.badgeNo,
        groupId: original.groupId,
        type: 'REVERSE',
        amount: -Number(original.amount),
        refType: 'reverse',
        refId: original.id,
        remark,
        operatorId: operator.sub,
      },
    })
    await this.audit(original.storeId, operator.sub, 'FEE_REVERSE', 'stage_fee_txn', String(txn.id), original, txn)
    const balance = await this.balanceOf(original.artistId)
    return { txnId: txn.id, balance }
  }

  /** 规则解析暴露给联调(带出单价预览) */
  async resolveRule(storeId: number, levelId: number, roomTypeId: number): Promise<{ unitPrice: number; ruleId?: number }> {
    const rows = await this.prisma.stageFeeRule.findMany({
      where: { storeId, deletedAt: null },
    })
    const rules = rows.map((r) => ({
      id: r.id,
      storeId: r.storeId,
      levelId: r.levelId,
      roomTypeIds: Array.isArray(r.roomTypeIds) ? (r.roomTypeIds as number[]) : [],
      amount: Number(r.amount),
    }))
    const rule = resolveStageFeeRule(rules, levelId, roomTypeId)
    return { unitPrice: rule !== undefined ? Number(rule.amount) : 0, ruleId: rule?.id }
  }

  private async audit(
    storeId: number,
    operatorId: number,
    action: string,
    targetType: string,
    targetId: string,
    before: unknown,
    after: unknown,
  ): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        storeId,
        actorId: operatorId,
        action,
        targetType,
        targetId,
        beforeJson: (before ?? null) as object,
        afterJson: (after ?? null) as object,
      },
    })
  }
}

/* ── Controller ── */

@Controller('stage-fee-rules')
export class FeeRuleController {
  constructor(private readonly svc: StageFeeService) {}

  @RequirePerm('feerule:manage')
  @Get()
  async list(@Req() req: Request, @Query('levelId') levelId?: string): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.listRules(user?.storeId ?? 1, levelId !== undefined ? Number(levelId) : undefined)
  }

  @RequirePerm('feerule:manage')
  @Post()
  async create(@Req() req: Request, @Body() body: FeeRuleDto): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.createRule(user?.storeId ?? 1, body, user?.sub ?? 0)
  }

  @RequirePerm('feerule:manage')
  @Put(':id')
  async update(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: FeeRuleDto,
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    await this.svc.updateRule(id, user?.storeId ?? 1, body, user?.sub ?? 0)
    return { updated: true }
  }

  @RequirePerm('feerule:manage')
  @Delete(':id')
  async remove(@Req() req: Request, @Param('id', ParseIntPipe) id: number): Promise<unknown> {
    const user = (req as ReqWithUser).user
    await this.svc.deleteRule(id, user?.storeId ?? 1, user?.sub ?? 0)
    return { deleted: true }
  }
}

@Controller('stage-fee')
export class StageFeeController {
  constructor(private readonly svc: StageFeeService) {}

  @RequirePerm('fee:recharge')
  @Post('recharge')
  async recharge(@Req() req: Request, @Body() body: RechargeDto): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.recharge(body, { sub: user?.sub ?? 0, storeId: user?.storeId })
  }

  @RequirePerm('fee:manual')
  @Post('manual-deduct')
  async manualDeduct(@Req() req: Request, @Body() body: ManualDeductDto): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.manualDeduct(body, { sub: user?.sub ?? 0, storeId: user?.storeId })
  }

  @RequirePerm('fee:ledger:view')
  @Get('txns')
  async txns(
    @Req() req: Request,
    @Query('businessDateFrom') businessDateFrom: string,
    @Query('businessDateTo') businessDateTo: string,
    @Query('type') type?: string,
    @Query('groupId') groupId?: string,
    @Query('keyword') keyword?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ): Promise<unknown> {
    if (!businessDateFrom || !businessDateTo ||
        Number.isNaN(new Date(businessDateFrom).getTime()) ||
        Number.isNaN(new Date(businessDateTo).getTime())) {
      throw new BadRequestException('businessDateFrom/businessDateTo 必填(YYYY-MM-DD)')
    }
    const user = (req as ReqWithUser).user
    return this.svc.txns({
      storeId: user?.storeId ?? 1,
      businessDateFrom,
      businessDateTo,
      type,
      groupId: groupId !== undefined ? Number(groupId) : undefined,
      keyword,
      page: page !== undefined ? Number(page) : undefined,
      pageSize: pageSize !== undefined ? Number(pageSize) : undefined,
    })
  }

  @RequirePerm('fee:ledger:view')
  /* ── P0-2 时段差异化定价 ── */
  @Get('pricing-slots')
  async pricingSlots(
    @Req() req: Request,
    @Query('roomTypeId') roomTypeId?: string,
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.listPricingSlots(user?.storeId ?? 1, roomTypeId !== undefined ? Number(roomTypeId) : undefined)
  }

  /** R1 修复(2026-12-12):补 @RequirePerm(与规则系对齐)+ svc 租户绑定 */
  @RequirePerm('feerule:manage')
  @Post('pricing-slots')
  async upsertPricingSlot(@Req() req: Request, @Body() body: {
    id?: number
    roomTypeId: number
    name: string
    daysOfWeek?: number[]
    dateFrom?: string
    dateTo?: string
    startClock: string
    endClock: string
    unitPrice: number
    priority?: number
    status?: number
  }): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.upsertPricingSlot({ ...body, storeId: user?.storeId ?? 1 })
  }

  /** R1 修复(2026-12-12):补 @RequirePerm + 传当前用户门店做归属校验 */
  @RequirePerm('feerule:manage')
  @Delete('pricing-slots/:id')
  async deletePricingSlot(@Req() req: Request, @Param('id', ParseIntPipe) id: number): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.deletePricingSlot(id, user?.storeId ?? 1)
  }

  @Get('balance/:artistId')
  async balance(@Req() req: Request, @Param('artistId', ParseIntPipe) artistId: number): Promise<unknown> {
    return this.svc.balance(artistId)
  }

  /** 销售端:本人余额+流水(B4;scope=ARTIST) */
  @Get('my')
  async my(
    @Req() req: Request,
    @Query('businessDateFrom') businessDateFrom: string,
    @Query('businessDateTo') businessDateTo: string,
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    if (user === undefined || user.scope !== 'ARTIST') {
      throw new UnauthorizedException('仅销售端可查询本人流水')
    }
    return this.svc.my(user.sub, { businessDateFrom, businessDateTo })
  }

  @RequirePerm('fee:manual')
  @Post('txns/:id/reverse')
  async reverse(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ReverseDto,
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.reverse(id, body.remark, { sub: user?.sub ?? 0, storeId: user?.storeId })
  }

  @RequirePerm('feerule:manage')
  @Get('resolve-rule')
  async resolveRule(
    @Req() req: Request,
    @Query('levelId') levelId: string,
    @Query('roomTypeId') roomTypeId: string,
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.resolveRule(user?.storeId ?? 1, Number(levelId), Number(roomTypeId))
  }
}

@Module({
  controllers: [FeeRuleController, StageFeeController],
  providers: [StageFeeService, PrismaService, StoreConfigService],
  exports: [StageFeeService],
})
export class StageFeeModule {}
