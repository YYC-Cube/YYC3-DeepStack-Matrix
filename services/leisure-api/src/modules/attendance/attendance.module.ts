/**
 * 考勤模块:扫码签到/签退(签退时限 40905)/补打卡/明细/汇总矩阵/实时看板
 * 营业日与时限计算 import @yyc3/leisure-core(单源,禁止复制实现)
 */
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common'
import type { Request } from 'express'
import {
  ERR,
  LeisureError,
  millisSinceBusinessDayStart,
  resolveBusinessDate,
  REPORT_TYPES,
  type ReportType,
} from '@yyc3/leisure-core'
import { createHmac } from 'node:crypto'
import { PrismaService } from '../../prisma/prisma.service.js'
import { env } from '../../config/env.js'
import { JwtGuard, RequirePerm, type ReqWithUser } from '../../common/guards/jwt.guard.js'
import { StoreConfigService } from '../store-config/store-config.module.js'

const VALID_REPORT_TYPES = REPORT_TYPES.map((t) => t.code) as string[]

function isReportType(v: string): v is ReportType {
  return VALID_REPORT_TYPES.includes(v)
}

/** 报备开放时段(销售经理设置②):HH:mm 窗口,支持跨零点(如 18:00~04:00);任一端为空=全天 */
function withinOpenWindow(now: Date, from?: string, to?: string): boolean {
  if (from === undefined || from === '' || to === undefined || to === '') return true
  const toMin = (s: string): number => {
    const [h, m] = s.split(':').map((x) => Number(x))
    return (h ?? 0) * 60 + (m ?? 0)
  }
  const cur = now.getHours() * 60 + now.getMinutes()
  const a = toMin(from)
  const b = toMin(to)
  if (a === b) return true
  return a < b ? cur >= a && cur <= b : cur >= a || cur <= b
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeConfig: StoreConfigService,
  ) {}

  /** 营业日切口径:门店级 business_day_cut_time 优先(铁律 3),env 为兜底 */
  private async storeCut(storeId: number): Promise<string> {
    const store = await this.prisma.store.findUnique({ where: { id: storeId } })
    return store?.businessDayCutTime ?? env().BUSINESS_DAY_CUT
  }

  /** 签退时限:门店级 store_config(checkout_min_minutes)> env 默认(需求全集 §7 ③) */
  private async checkoutMinMinutes(storeId: number): Promise<number> {
    const row = await this.prisma.storeConfig.findUnique({
      where: { storeId_configKey: { storeId, configKey: 'checkout_min_minutes' } },
    })
    const v = row?.configValue
    return typeof v === 'number' ? v : env().CHECKOUT_MIN_MINUTES
  }

  /** 扫码签到:geo 可空(失败标记 checkinGeoOk=false) */
  async checkin(
    p: { reportType: string; lat?: number; lng?: number },
    ctx: { artistId: number; storeId: number },
  ): Promise<{ reportId: number; businessDate: string }> {
    if (!isReportType(p.reportType)) {
      throw new ConflictException('无效的报备类型')
    }
    const now = new Date()
    const businessDate = resolveBusinessDate(now, { cutTime: await this.storeCut(ctx.storeId) })
    const bdDate = new Date(businessDate)
    // 销售经理设置②:报备开放时段(先于判重——时段外一律不受理)+ 是否需主管审核
    const settings = await this.storeConfig.getArtistSettings(ctx.storeId)
    if (!withinOpenWindow(now, settings.reportOpenFrom, settings.reportOpenTo)) {
      throw new ConflictException(
        '不在报备开放时段(' + String(settings.reportOpenFrom) + '~' + String(settings.reportOpenTo) + ')',
      )
    }
    const dup = await this.prisma.attendanceReport.findFirst({
      where: {
        storeId: ctx.storeId,
        artistId: ctx.artistId,
        businessDate: bdDate,
        type: 'CHECKIN',
      },
    })
    if (dup !== null) {
      throw new ConflictException('今日已签到')
    }
    const artist = await this.prisma.artist.findUnique({ where: { id: ctx.artistId } })
    // 销售经理不存在/已软删/已停用:显式 404,不落到 FK 冲突的 500
    if (artist === null || artist.deletedAt !== null || artist.status !== 1) {
      throw new NotFoundException('销售经理不存在或已停用')
    }
    const geoOk = p.lat !== undefined && p.lng !== undefined
    const created = await this.prisma.attendanceReport.create({
      data: {
        storeId: ctx.storeId,
        businessDate: bdDate,
        artistId: ctx.artistId,
        groupId: artist?.groupId ?? null,
        supervisorName: artist?.supervisorName ?? null,
        type: p.reportType,
        reportTime: now,
        checkinLat: p.lat,
        checkinLng: p.lng,
        checkinGeoOk: geoOk,
        source: 0,
        reviewStatus: settings.reportRequireReview ? 'PENDING' : 'APPROVED',
      },
    })
    return { reportId: created.id, businessDate }
  }

  /** 签退:距签到 < CHECKOUT_MIN_MINUTES → 40905(单源校验口径) */
  async checkout(
    p: { lat?: number; lng?: number },
    ctx: { artistId: number; storeId: number },
  ): Promise<{ reportId: number; durationMinutes: number }> {
    const now = new Date()
    const businessDate = resolveBusinessDate(now, { cutTime: await this.storeCut(ctx.storeId) })
    const report = await this.prisma.attendanceReport.findFirst({
      where: {
        storeId: ctx.storeId,
        artistId: ctx.artistId,
        businessDate: new Date(businessDate),
        checkoutTime: null,
      },
      orderBy: { reportTime: 'desc' },
    })
    if (report === null) {
      throw new ConflictException('今日尚未签到')
    }
    // 时限:距「营业日开始」或「签到时刻」取大者后的 N 分钟窗口由配置语义决定;
    // 实测口径:签到后 N 分钟方可签退(N=门店级配置>env 默认)
    const sinceCheckin = now.getTime() - new Date(report.reportTime).getTime()
    const sinceDayStart = millisSinceBusinessDayStart(now, {
      cutTime: await this.storeCut(ctx.storeId),
    })
    const minMinutes = await this.checkoutMinMinutes(ctx.storeId)
    const minMs = minMinutes * 60_000
    if (sinceCheckin < minMs && sinceDayStart >= minMs) {
      // 40905(04-API §10;业务码入响应体)
      throw new LeisureError(ERR.CHECKOUT_TOO_EARLY, '签到未满 ' + String(minMinutes) + ' 分钟,禁止签退')
    }
    const updated = await this.prisma.attendanceReport.update({
      where: { id: report.id },
      data: {
        checkoutTime: now,
        checkoutLat: p.lat,
        checkoutLng: p.lng,
      },
    })
    const durationMinutes = Math.max(
      0,
      Math.floor(
        (now.getTime() - new Date(updated.reportTime).getTime()) / 60_000,
      ),
    )
    return { reportId: updated.id, durationMinutes }
  }

  /** 报备明细 */
  async reports(q: {
    storeId: number
    businessDate: string
    groupId?: number
    type?: string
    reviewStatus?: string
    keyword?: string
    page?: number
    pageSize?: number
  }): Promise<{ rows: unknown[]; total: number }> {
    const page = Math.max(q.page ?? 1, 1)
    const pageSize = Math.min(q.pageSize ?? 20, 200)
    const where = {
      storeId: q.storeId,
      businessDate: new Date(q.businessDate),
      groupId: q.groupId,
      type: q.type,
      ...(q.reviewStatus !== undefined && q.reviewStatus !== '' ? { reviewStatus: q.reviewStatus } : {}),
    }
    const [rows, total] = await Promise.all([
      this.prisma.attendanceReport.findMany({
        where,
        orderBy: { reportTime: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { artist: { select: { stageName: true, badgeNo: true, realName: true } } },
      }),
      this.prisma.attendanceReport.count({ where }),
    ])
    return { rows, total }
  }

  /** 报备汇总矩阵:组别×主管 → 陪宴/签到/私事/早退/迟到/例假/其他/未报备/签退/合计 */
  async summary(q: {
    storeId: number
    businessDate: string
  }): Promise<{ rows: unknown[] }> {
    const rows = await this.prisma.attendanceReport.groupBy({
      by: ['groupId', 'supervisorName', 'type'],
      // 汇总仅计已通过审核(门店未开审核时全部为 APPROVED,口径不变)
      where: { storeId: q.storeId, businessDate: new Date(q.businessDate), reviewStatus: 'APPROVED' },
      _count: { _all: true },
    })
    const artists = await this.prisma.artist.findMany({
      where: { storeId: q.storeId, deletedAt: null },
      select: { groupId: true, supervisorName: true },
    })
    const keyOf = (g: number | null, s: string | null): string =>
      String(g ?? 0) + '|' + String(s ?? '')
    const buckets = new Map<
      string,
      { groupId: number; groupName: string; supervisorName: string; counts: Map<string, number>; checkedOut: number }
    >()
    for (const a of artists) {
      const k = keyOf(a.groupId, a.supervisorName)
      if (!buckets.has(k)) {
        buckets.set(k, {
          groupId: a.groupId ?? 0,
          groupName: a.groupId !== null ? String(a.groupId) : '未分组',
          supervisorName: a.supervisorName ?? '',
          counts: new Map(),
          checkedOut: 0,
        })
      }
    }
    for (const r of rows) {
      const k = keyOf(r.groupId, r.supervisorName)
      if (!buckets.has(k)) {
        buckets.set(k, {
          groupId: r.groupId ?? 0,
          groupName: r.groupId !== null ? String(r.groupId) : '未分组',
          supervisorName: r.supervisorName ?? '',
          counts: new Map(),
          checkedOut: 0,
        })
      }
      const b = buckets.get(k)
      if (b === undefined) continue
      b.counts.set(r.type, (b.counts.get(r.type) ?? 0) + r._count._all)
      if (r.type === 'CHECKIN') {
        // 签退人数另算
      }
    }
    const checkouts = await this.prisma.attendanceReport.groupBy({
      by: ['groupId', 'supervisorName'],
      where: {
        storeId: q.storeId,
        businessDate: new Date(q.businessDate),
        checkoutTime: { not: null },
      },
      _count: { _all: true },
    })
    for (const c of checkouts) {
      const k = keyOf(c.groupId, c.supervisorName)
      const b = buckets.get(k)
      if (b !== undefined) b.checkedOut = c._count._all
    }
    const out = [...buckets.values()].map((b) => ({
      groupId: b.groupId,
      groupName: b.groupName,
      supervisorName: b.supervisorName,
      peiban: b.counts.get('PEIBAN') ?? 0,
      checkin: b.counts.get('CHECKIN') ?? 0,
      sishi: b.counts.get('SISHI') ?? 0,
      zaotui: b.counts.get('ZAOTUI') ?? 0,
      chidao: b.counts.get('CHIDAO') ?? 0,
      lijia: b.counts.get('LIJIA') ?? 0,
      qita: b.counts.get('QITA') ?? 0,
      weibao: 0, // 未报备=在册人数−Σ报备,由前端或报表层用档案总数补
      checkedOut: b.checkedOut,
      total:
        (b.counts.get('PEIBAN') ?? 0) +
        (b.counts.get('CHECKIN') ?? 0) +
        (b.counts.get('SISHI') ?? 0) +
        (b.counts.get('ZAOTUI') ?? 0) +
        (b.counts.get('CHIDAO') ?? 0) +
        (b.counts.get('LIJIA') ?? 0) +
        (b.counts.get('QITA') ?? 0),
    }))
    return { rows: out }
  }

  /** 补打卡(管理端,审计留痕) */
  async manual(
    p: { artistId: number; type: string; businessDate: string; reason: string },
    operator: { sub: number; name: string; storeId?: number },
  ): Promise<{ reportId: number }> {
    if (!isReportType(p.type)) {
      throw new ConflictException('无效的报备类型')
    }
    if (p.reason === undefined || p.reason === '') {
      throw new ConflictException('补打卡原因必填')
    }
    const artist = await this.prisma.artist.findUnique({ where: { id: p.artistId } })
    if (artist === null || artist.deletedAt !== null || artist.status !== 1) {
      throw new NotFoundException('销售经理不存在或已停用')
    }
    const storeId = artist?.storeId ?? operator.storeId ?? 1
    // 补打卡与自助报备同流:门店开启主管审核时进入 PENDING
    const settings = await this.storeConfig.getArtistSettings(storeId)
    const created = await this.prisma.attendanceReport.create({
      data: {
        storeId,
        businessDate: new Date(p.businessDate),
        artistId: p.artistId,
        groupId: artist?.groupId ?? null,
        supervisorName: artist?.supervisorName ?? null,
        type: p.type,
        reportTime: new Date(),
        source: 1,
        operatorId: operator.sub,
        remark: p.reason,
        reviewStatus: settings.reportRequireReview ? 'PENDING' : 'APPROVED',
      },
    })
    return { reportId: created.id }
  }

  /** 报备审核(销售经理设置②):PENDING → APPROVED/REJECTED;终态不可再改;审计留痕 */
  async review(
    id: number,
    decision: 'APPROVED' | 'REJECTED',
    operator: { sub: number; storeId?: number },
  ): Promise<{ reviewStatus: string }> {
    const report = await this.prisma.attendanceReport.findUnique({ where: { id } })
    if (report === null || (operator.storeId !== undefined && report.storeId !== operator.storeId)) {
      throw new NotFoundException('报备记录不存在')
    }
    if (report.reviewStatus !== 'PENDING') {
      throw new ConflictException('该报备已审核,不可重复操作')
    }
    const updated = await this.prisma.attendanceReport.update({
      where: { id },
      data: { reviewStatus: decision, reviewedBy: operator.sub, reviewedAt: new Date() },
    })
    await this.prisma.auditLog.create({
      data: {
        storeId: report.storeId,
        actorId: operator.sub,
        action: 'ATTENDANCE_REVIEW',
        targetType: 'attendance_report',
        targetId: String(id),
        beforeJson: { reviewStatus: 'PENDING' } as object,
        afterJson: { reviewStatus: decision } as object,
      },
    })
    return { reviewStatus: updated.reviewStatus }
  }

  /**
   * 报备现场屏签到码(05 文档 A15):场景值 = storeId + 营业日 + 60s 时间窗 + HMAC 签名
   * 带参小程序码真图依赖 WX_APPID/WX_SECRET(阶段5);未配置时返回 PENDING_CREDENTIALS,
   * 前端展示 scene 协议与占位说明。定时刷新(60s 窗口)即「防截屏」语义的实现载体。
   */
  async qrcode(storeId: number): Promise<{
    scene: string
    businessDate: string
    refreshAfterSeconds: number
    qrcodeType: 'WX_MP' | 'PENDING_CREDENTIALS'
    qrcodeImage: string | null
  }> {
    const now = new Date()
    const cut = await this.storeCut(storeId)
    const businessDate = resolveBusinessDate(now, { cutTime: cut })
    // 60s 时间窗:跨窗刷新 → 现场屏二维码周期性变化(防截屏滥用)
    const window = Math.floor(now.getTime() / 60_000)
    const scene =
      'lm.checkin|s=' + String(storeId) + '|bd=' + businessDate + '|w=' + String(window) + '|sig=' + this.sceneSig(storeId, businessDate, window)
    const wxReady = env().WX_APPID !== undefined && env().WX_APPID !== '' && env().WX_SECRET !== undefined && env().WX_SECRET !== ''
    return {
      scene,
      businessDate,
      refreshAfterSeconds: 60 - (Math.floor(now.getTime() / 1000) % 60),
      qrcodeType: wxReady ? 'WX_MP' : 'PENDING_CREDENTIALS',
      // 阶段5:调微信 getwxacodeunlimit 生成带参小程序码,base64 写入此字段
      qrcodeImage: null,
    }
  }

  /** scene HMAC 签名(前 8 位十六进制;防伪造扫码,扩展方案①落地) */
  private sceneSig(storeId: number, businessDate: string, window: number): string {
    return createHmac('sha256', env().SCENE_HMAC_KEY)
      .update('lm.checkin|s=' + String(storeId) + '|bd=' + businessDate + '|w=' + String(window))
      .digest('hex')
      .slice(0, 8)
  }

  /** scene 校验(B2 扫码后调用):签名正确 + 时间窗 ±2 分钟容差 + 营业日一致 */
  verifyScene(scene: string): { valid: boolean; storeId?: number; businessDate?: string; reason?: string } {
    const parts = scene.split('|')
    const get = (k: string): string | undefined => parts.find((p) => p.startsWith(k + '='))?.slice(k.length + 1)
    const s = Number(get('s'))
    const bd = get('bd')
    const w = Number(get('w'))
    const sig = get('sig')
    if (!Number.isInteger(s) || s <= 0 || bd === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(bd) || !Number.isInteger(w) || sig === undefined) {
      return { valid: false, reason: 'scene 格式非法' }
    }
    const expect = this.sceneSig(s, bd, w)
    if (sig !== expect) {
      return { valid: false, storeId: s, businessDate: bd, reason: 'scene 签名不匹配' }
    }
    const now = Math.floor(Date.now() / 60_000)
    if (Math.abs(now - w) > 2) {
      return { valid: false, storeId: s, businessDate: bd, reason: 'scene 已过期,请扫现场屏最新码' }
    }
    return { valid: true, storeId: s, businessDate: bd }
  }

  /** 销售端:今日最新报备(B2 状态卡;scope=ARTIST,仅本人) */
  async myToday(artistId: number, storeId: number): Promise<{ businessDate: string; report: unknown | null }> {
    const cut = await this.storeCut(storeId)
    const businessDate = resolveBusinessDate(new Date(), { cutTime: cut })
    const report = await this.prisma.attendanceReport.findFirst({
      where: { storeId, artistId, businessDate: new Date(businessDate) },
      orderBy: { reportTime: 'desc' },
    })
    return { businessDate, report }
  }

  /** 实时看板(阶段2:考勤态 + session 上钟/串台;DB 推导,Redis 承载为 II 期) */
  async realtime(
    q: { storeId: number; groupId?: number; keyword?: string },
  ): Promise<{ counts: Record<string, number>; artists: unknown[] }> {
    const today = new Date(resolveBusinessDate(new Date(), { cutTime: await this.storeCut(q.storeId) }))
    // 进行中场次 → 上钟(1场)/串台(≥2场);包厢名带出(A19 卡片墙展示)
    const activeSessions = await this.prisma.showSession.findMany({
      where: { storeId: q.storeId, endAt: null },
      select: { artistId: true, roomName: true },
    })
    const activeRooms = new Map<number, string[]>()
    for (const s of activeSessions) {
      const list = activeRooms.get(s.artistId) ?? []
      if (s.roomName !== null) list.push(s.roomName)
      activeRooms.set(s.artistId, list)
    }
    const artists = await this.prisma.artist.findMany({
      where: {
        storeId: q.storeId,
        deletedAt: null,
        status: 1,
        groupId: q.groupId,
        OR:
          q.keyword !== undefined && q.keyword !== ''
            ? [
                { stageName: { contains: q.keyword } },
                { badgeNo: { contains: q.keyword } },
              ]
            : undefined,
      },
      select: {
        id: true,
        stageName: true,
        badgeNo: true,
        groupId: true,
        reports: {
          // 实时态仅认已通过审核的报备(PENDING 不计签到)
          where: { businessDate: today, reviewStatus: 'APPROVED' },
          select: { type: true, checkoutTime: true },
        },
      },
    })
    const counts: Record<string, number> = {
      IDLE: 0,
      CHECKED_IN: 0,
      ON_STAGE: 0,
      CROSS: 0,
      SELECTED: 0,
    }
    const list = artists.map((a) => {
      const active = activeRooms.get(a.id) ?? []
      const hasCheckin = a.reports.some((r) => r.type === 'CHECKIN')
      const hasCheckout = a.reports.some((r) => r.checkoutTime !== null)
      const status =
        active.length >= 2
          ? 'CROSS'
          : active.length === 1
            ? 'ON_STAGE'
            : hasCheckout
              ? 'IDLE'
              : hasCheckin
                ? 'CHECKED_IN'
                : 'IDLE'
      counts[status] = (counts[status] ?? 0) + 1
      return {
        artistId: a.id,
        stageName: a.stageName ?? a.id,
        badgeNo: a.badgeNo,
        groupId: a.groupId,
        status,
        roomName: active[0],
      }
    })
    return { counts, artists: list }
  }
}

@Controller('attendance')
export class AttendanceController {
  constructor(private readonly svc: AttendanceService) {}

  @Post('checkin')
  async checkin(
    @Req() req: Request,
    @Body() body: { reportType: string; lat?: number; lng?: number },
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    if (user === undefined || user.scope !== 'ARTIST') {
      throw new UnauthorizedException('仅销售端可扫码签到')
    }
    return this.svc.checkin(body, { artistId: user.sub, storeId: user.storeId ?? 1 })
  }

  @Post('checkout')
  async checkout(
    @Req() req: Request,
    @Body() body: { lat?: number; lng?: number },
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    if (user === undefined || user.scope !== 'ARTIST') {
      throw new UnauthorizedException('仅销售端可扫码签退')
    }
    return this.svc.checkout(body, { artistId: user.sub, storeId: user.storeId ?? 1 })
  }

  @RequirePerm('attend:ledger:view')
  @Get('reports')
  async reports(
    @Req() req: Request,
    @Query('businessDate') businessDate: string,
    @Query('groupId') groupId?: string,
    @Query('type') type?: string,
    @Query('reviewStatus') reviewStatus?: string,
    @Query('keyword') keyword?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.reports({
      storeId: user?.storeId ?? 1,
      businessDate,
      groupId: groupId !== undefined ? Number(groupId) : undefined,
      type,
      reviewStatus,
      keyword,
      page: page !== undefined ? Number(page) : undefined,
      pageSize: pageSize !== undefined ? Number(pageSize) : undefined,
    })
  }

  /** 报备审核(销售经理设置②;主管/前台 attend:manual):PENDING → APPROVED/REJECTED */
  @RequirePerm('attend:manual')
  @Post('reports/:id/review')
  async review(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { decision: 'APPROVED' | 'REJECTED' },
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    if (body.decision !== 'APPROVED' && body.decision !== 'REJECTED') {
      throw new ConflictException('decision 须为 APPROVED 或 REJECTED')
    }
    return this.svc.review(id, body.decision, { sub: user?.sub ?? 0, storeId: user?.storeId })
  }

  @RequirePerm('attend:summary:view')
  @Get('summary')
  async summary(
    @Req() req: Request,
    @Query('businessDate') businessDate: string,
  ): Promise<unknown> {
    if (!businessDate || Number.isNaN(new Date(businessDate).getTime())) {
      throw new BadRequestException('businessDate 必填(YYYY-MM-DD)')
    }
    const user = (req as ReqWithUser).user
    return this.svc.summary({ storeId: user?.storeId ?? 1, businessDate })
  }

  @RequirePerm('attend:manual')
  @Post('manual')
  async manual(
    @Req() req: Request,
    @Body() body: { artistId: number; type: string; businessDate: string; reason: string },
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.manual(
      body,
      { sub: user?.sub ?? 0, name: user?.name ?? '', storeId: user?.storeId },
    )
  }

  @RequirePerm('attend:summary:view')
  @Get('realtime')
  async realtime(
    @Req() req: Request,
    @Query('groupId') groupId?: string,
    @Query('keyword') keyword?: string,
  ): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.realtime({
      storeId: user?.storeId ?? 1,
      groupId: groupId !== undefined ? Number(groupId) : undefined,
      keyword,
    })
  }

  /** 报备现场屏签到码(A15;scene 60s 轮换 + HMAC 签名) */
  @RequirePerm('attend:qrcode')
  @Get('qrcode')
  async qrcode(@Req() req: Request): Promise<unknown> {
    const user = (req as ReqWithUser).user
    return this.svc.qrcode(user?.storeId ?? 1)
  }

  /** scene 校验(B2 扫码后;管理端或销售端均可调用) */
  @Get('qrcode/verify')
  async verifyScene(@Req() req: Request, @Query('scene') scene: string): Promise<unknown> {
    void (req as ReqWithUser).user
    return this.svc.verifyScene(scene ?? '')
  }

  /** 销售端:今日最新报备(仅本人;B2 状态卡) */
  @Get('my-today')
  async myToday(@Req() req: Request): Promise<unknown> {
    const user = (req as ReqWithUser).user
    if (user === undefined || user.scope !== 'ARTIST') {
      throw new UnauthorizedException('仅销售端可查询本人报备')
    }
    return this.svc.myToday(user.sub, user.storeId ?? 1)
  }
}

@Module({
  controllers: [AttendanceController],
  providers: [AttendanceService, PrismaService, StoreConfigService],
})
export class AttendanceModule {}
