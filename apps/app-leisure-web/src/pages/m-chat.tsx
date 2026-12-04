/**
 * 沟通(/m/chat;Owner 申请 2026-11-04):群聊最小闭环
 * 群列表(店群全员+组别动态群)→ 聊天室(3s 轮询;WS 预留);管理端可建组别群
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Card, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input } from '@yyc3-deepstack/ui'
import { toast } from 'sonner'
import { EMOJI_GROUPS, REACTION_QUICK } from '@yyc3/leisure-core'
import { req, toastError } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { PageHeader } from '@/components/kit'

interface GroupRow {
  id: number
  name: string
  kind: 'STORE' | 'GROUP'
  ownerId: number | null
  status: string
  canDismiss: boolean
  msgCount: number
  lastAt: string | null
  lastPreview: string
}
interface ReactionGroup {
  emoji: string
  by: Array<{ scope: string; id: number; name: string }>
}
interface MsgRow {
  id: number
  senderScope: string
  senderId: number
  senderName: string
  content: string
  type: string
  images: string[]
  reactions: ReactionGroup[]
  /** 引用摘要(2026-11-19 沟通闭环;listMessages 联查) */
  reply?: { id: number; senderName: string; content: string } | null
  replyToId?: number
  createdAt: string
}

/** 本地已读水位(群 id → 最后已读消息 id;未读数=群消息总数-水位) */
function readMap(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem('yyc3-chat-read') ?? '{}') as Record<string, number> } catch { return {} }
}
function writeRead(gid: number, lastId: number): void {
  try {
    const m = readMap()
    m[String(gid)] = Math.max(m[String(gid)] ?? 0, lastId)
    localStorage.setItem('yyc3-chat-read', JSON.stringify(m))
  } catch { /* localStorage 不可用静默 */ }
}

export default function MChatPage(): React.JSX.Element {
  const [groups, setGroups] = useState<GroupRow[]>()
  const [active, setActive] = useState<GroupRow | null>(null)
  const [msgs, setMsgs] = useState<MsgRow[]>([])
  const [draft, setDraft] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState<{ name: string; groupId: string }>({ name: '', groupId: '' })
  const [groupsList, setGroupsList] = useState<Array<{ id: number; name: string }>>([])
  const [busy, setBusy] = useState(false)
  const lastIdRef = useRef(0)
  /** WS 实时(优先)——连不上自动回落 3s 轮询 */
  const wsRef = useRef<WebSocket | null>(null)
  const [wsOk, setWsOk] = useState(false)
  const [pendingImages, setPendingImages] = useState<string[]>([])
  /** 图片消息点击放大预览 */
  const [previewImg, setPreviewImg] = useState<string | null>(null)
  /** 消息搜索(关键词/成员;本地过滤) */
  const [searchKw, setSearchKw] = useState('')
  /** @ 点击定位成员卡(最近发言/入群信息) */
  const [memberCard, setMemberCard] = useState<{ name: string; count: number; lastAt: string | null; mine: boolean } | null>(null)
  /** 表情面板展开(消息 id) */
  const [emojiPanelFor, setEmojiPanelFor] = useState<number | null>(null)
  /** 全集面板当前类别 tab */
  const [emojiTab, setEmojiTab] = useState(0)
  /** 群成员真名单(2026-11-18 Owner 反馈「群成员」;GET /chat/groups/:id/members;id=转让 targetId) */
  const [members, setMembers] = useState<Array<{ id: number; name: string; scope: string; title: string | null }>>([])
  const [membersOpen, setMembersOpen] = useState(false)
  /** 群主转让 Dialog(2026-11-26 C1 后续;对象=管理端在册成员) */
  const [transferFor, setTransferFor] = useState<GroupRow | null>(null)
  /** 已解散区(管理职/管理员;误解散恢复) */
  const [dismissed, setDismissed] = useState<Array<{ id: number; name: string }>>([])
  /** 引用回复(2026-11-19 沟通闭环;输入框上方引用条,发送带 replyToId) */
  const [replyTo, setReplyTo] = useState<{ id: number; senderName: string; content: string } | null>(null)
  /** 群成员读水位(2026-11-26 已读回执轻量版;「已读 N」本地计算) */
  const [readStates, setReadStates] = useState<Array<{ userScope: string; userId: number; watermark: number }>>([])
  /** @提及自动补全(输入 @ 触发成员过滤 popover) */
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  /** 草稿(切群/刷新保留;yyc3-chat-drafts {gid: draft}) */
  const draftsKey = 'yyc3-chat-drafts'
  /** 全店高频表情(打开面板时拉取 top8;/chat/emoji-stats) */
  const [hotEmojis, setHotEmojis] = useState<Array<{ emoji: string; count: number }>>([])
  /** 向前分页(before 游标;进房拉最近 50 条) */
  const [canLoadOlder, setCanLoadOlder] = useState(true)
  const [loadingOlder, setLoadingOlder] = useState(false)
  /** 滚动定位:贴底跟踪+新消息悬浮计数+prepend 位置保持(2026-11-07) */
  const roomRef = useRef<HTMLDivElement | null>(null)
  const stickRef = useRef(true)
  const lastCountRef = useRef(0)
  const [newBelow, setNewBelow] = useState(0)
  const token = useAuthStore((s) => s.token)
  const myName = useAuthStore((s) => s.name)

  const loadGroups = useCallback(async (): Promise<void> => {
    try {
      const res = await req<{ rows: GroupRow[]; dismissed?: Array<{ id: number; name: string }> }>('GET', '/chat/groups?withDismissed=1')
      setGroups(res.rows)
      setDismissed(res.dismissed ?? [])
    } catch (e) {
      toastError(e, '群加载失败')
    }
  }, [])

  useEffect(() => {
    void loadGroups()
    void req<Array<{ id: number; name: string }>>('GET', '/artist-groups?line=SELL').then((r) => setGroupsList(r)).catch(() => undefined)
    // 群列表轻轮询(15s):未读角标实时刷新(进聊天室走 WS 双模,列表页保持轻量)
    const timer = setInterval(() => { void loadGroups() }, 15_000)
    return () => clearInterval(timer)
  }, [loadGroups])

  // 聊天室轮询(3s;增量 after=lastId)
  useEffect(() => {
    if (active === null) return
    let stop = false
    const pull = async (): Promise<void> => {
      try {
        const res = await req<{ rows: MsgRow[] }>('GET', '/chat/groups/' + String(active.id) + '/messages?after=' + String(lastIdRef.current))
        if (stop || res.rows.length === 0) return
        const el = roomRef.current
        const nearBottom = el !== null && el.scrollHeight - el.scrollTop - el.clientHeight < 80
        setMsgs((s) => {
          const known = new Set(s.map((m) => m.id))
          const fresh = res.rows.filter((m) => !known.has(m.id))
          if (fresh.length === 0) return s
          lastIdRef.current = Math.max(lastIdRef.current, ...fresh.map((m) => m.id))
          if (!nearBottom) setNewBelow((n) => n + fresh.length)
          return [...s, ...fresh]
        })
        stickRef.current = nearBottom
        requestAnimationFrame(() => {
          const e2 = roomRef.current
          if (e2 !== null && nearBottom) e2.scrollTop = e2.scrollHeight
        })
      } catch {
        /* 轮询静默 */
      }
    }
    void pull() // 挂载/wsOk 翻转(重连)即拉一次:补断线窗口漏掉的 chat:message 推送
    const timer = wsOk ? null : setInterval(() => { void pull() }, 3000)
    return () => { stop = true; if (timer !== null) clearInterval(timer) }
  }, [active, wsOk])

  // 已读水位轻刷(2026-11-29 补:读事件无 WS 推送,仅进房拉一次会滞后;房内每 10s,与 WS/轮询无关)
  useEffect(() => {
    if (active === null) return
    const gid = active.id
    const fetchRs = (): void => {
      void req<{ rows: Array<{ userScope: string; userId: number; watermark: number }> }>('GET', '/chat/groups/' + String(gid) + '/read-state')
        .then((r) => setReadStates(r.rows))
        .catch(() => undefined)
    }
    fetchRs() // 挂载/wsOk 翻转(重连)即拉快照:补断线窗口漏掉的 chat:read 推送
    const rsTimer = setInterval(fetchRs, 10_000)
    return () => { clearInterval(rsTimer) }
  }, [active, wsOk])

  // WS 实时通道(深化:连接→join 房间→onmessage 增量;失败静默回落轮询)
  useEffect(() => {
    if (active === null || token === null || token === '') return
    const gid = active.id
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    let ws: WebSocket | null = null
    let closed = false
    let retry: ReturnType<typeof setTimeout> | null = null
    let attempt = 0
    const connect = (): void => {
      try {
        ws = new WebSocket(proto + '://' + location.host + '/api/v1/ws/chat?token=' + encodeURIComponent(token))
      } catch {
        return
      }
      wsRef.current = ws
      ws.onopen = () => {
        attempt = 0
        setWsOk(true)
        ws?.send(JSON.stringify({ event: 'chat:join', data: { groupId: gid } }))
      }
    ws.onmessage = (ev) => {
      try {
        const payload = JSON.parse(String(ev.data)) as { event?: string; data?: MsgRow & { groupId?: number; userScope?: string; userId?: number; watermark?: number } }
        if (payload.event === 'chat:read' && payload.data !== undefined && payload.data.groupId === gid && typeof payload.data.watermark === 'number') {
          // 已读即时推送(2026-11-30):合并成员水位,「已读 N」免等轻刷
          const scope = payload.data.userScope ?? ''
          const uid = payload.data.userId ?? 0
          const wm = payload.data.watermark
          setReadStates((s) => {
            const i = s.findIndex((x) => x.userScope === scope && x.userId === uid)
            if (i >= 0) {
              if (s[i].watermark >= wm) return s
              const n = [...s]
              n[i] = { ...n[i], watermark: wm }
              return n
            }
            return [...s, { userScope: scope, userId: uid, watermark: wm }]
          })
        } else if (payload.event === 'chat:react' && payload.data !== undefined) {
          const rid = payload.data.id
          const rr = payload.data.reactions
          setMsgs((s2) => s2.map((x) => (x.id === rid ? { ...x, reactions: rr } : x)))
        } else if (payload.event === 'chat:retract' && payload.data !== undefined) {
          const rid = payload.data.id
          setMsgs((s2) => s2.map((x) => (x.id === rid ? { ...x, type: 'RETRACTED', content: '已撤回', images: [] } : x)))
        } else if (payload.event === 'chat:message' && payload.data !== undefined) {
          const m = payload.data
          const el = roomRef.current
          const nearBottom = el !== null && el.scrollHeight - el.scrollTop - el.clientHeight < 80
          setMsgs((s) => (s.some((x) => x.id === m.id) ? s : [...s, m]))
          lastIdRef.current = Math.max(lastIdRef.current, m.id)
          if (!nearBottom) setNewBelow((n) => n + 1)
          stickRef.current = nearBottom
          requestAnimationFrame(() => {
            const e2 = roomRef.current
            if (e2 !== null && nearBottom) e2.scrollTop = e2.scrollHeight
          })
          try {
            const rm = JSON.parse(localStorage.getItem('yyc3-chat-read') ?? '{}') as Record<string, number>
            rm[String(gid)] = Math.max(rm[String(gid)] ?? 0, m.id)
            localStorage.setItem('yyc3-chat-read', JSON.stringify(rm))
          } catch { /* 静默 */ }
        }
      } catch { /* 非 JSON 静默 */ }
    }
      ws.onerror = () => { setWsOk(false) }
      ws.onclose = () => {
        setWsOk(false)
        if (!closed) {
          attempt += 1
          const delay = Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)) * (0.7 + Math.random() * 0.6)
          retry = setTimeout(connect, delay)
        }
      }
    }
    connect()
    return () => {
      closed = true
      if (retry !== null) clearTimeout(retry)
      try { ws?.send(JSON.stringify({ event: 'chat:leave', data: { groupId: gid } })) } catch { /* 静默 */ }
      try { ws?.close() } catch { /* 静默 */ }
      wsRef.current = null
      setWsOk(false)
    }
  }, [active, token])

  const react = (m: MsgRow, emoji: string): void => {
    if (active === null) return
    void req<{ id: number; reactions: ReactionGroup[] }>('POST', '/chat/groups/' + String(active.id) + '/messages/' + String(m.id) + '/react', { emoji })
      .then((out) => {
        setMsgs((s2) => s2.map((x) => (x.id === m.id ? { ...x, reactions: out.reactions } : x)))
      })
      .catch((e) => toastError(e))
  }

  const retract = (m: MsgRow): void => {
    if (active === null) return
    void req('POST', '/chat/groups/' + String(active.id) + '/messages/' + String(m.id) + '/retract', {})
      .then(() => {
        setMsgs((s2) => s2.map((x) => (x.id === m.id ? { ...x, type: 'RETRACTED', content: '已撤回', images: [] } : x)))
      })
      .catch((e) => toastError(e))
  }

  /** 向前分页:以当前最早一条为游标拉更早 50 条(prepend;不足 50=已到头;保持滚动位置) */
  const loadOlder = async (): Promise<void> => {
    if (active === null || msgs.length === 0 || loadingOlder) return
    setLoadingOlder(true)
    const el = roomRef.current
    const prevHeight = el?.scrollHeight ?? 0
    try {
      const res = await req<{ rows: MsgRow[] }>('GET', '/chat/groups/' + String(active.id) + '/messages?before=' + String(msgs[0].id))
      if (res.rows.length < 50) setCanLoadOlder(false)
      setMsgs((s) => {
        const known = new Set(s.map((m) => m.id))
        const fresh = res.rows.filter((m) => !known.has(m.id))
        lastCountRef.current = s.length + fresh.length // prepend 不计新消息悬浮
        return [...fresh, ...s]
      })
      requestAnimationFrame(() => {
        const el2 = roomRef.current
        if (el2 !== null) el2.scrollTop += el2.scrollHeight - prevHeight
      })
    } catch (e) {
      toastError(e)
    } finally {
      setLoadingOlder(false)
    }
  }

  /** 初始/消息变化贴底(nearBottom 判定已前移至 append 点;此 effect 仅初始进房兜底贴底) */
  useEffect(() => {
    const el = roomRef.current
    if (el === null) return
    if (stickRef.current) el.scrollTop = el.scrollHeight
  }, [msgs])

  /** 草稿持久化+@提及补全检测(2026-11-19 沟通闭环;切群/刷新不丢草稿) */
  function handleDraftChange(v: string, g: GroupRow | null): void {
    setDraft(v)
    try {
      if (g !== null) {
        const d = JSON.parse(localStorage.getItem('yyc3-chat-drafts') ?? '{}') as Record<string, string>
        d[String(g.id)] = v
        localStorage.setItem('yyc3-chat-drafts', JSON.stringify(d))
      }
    } catch { /* 静默 */ }
    // @query 检测(字符串法:末个 @ 后无空格且 ≤20 字=补全态)
    const at = v.lastIndexOf('@')
    if (at >= 0) {
      const tail = v.slice(at + 1)
      setMentionQuery(tail.includes(' ') || tail.length > 20 ? null : tail)
    } else {
      setMentionQuery(null)
    }
    if (at >= 0 && members.length === 0 && g !== null) {
      void req<{ rows: Array<{ id: number; name: string; scope: string; title: string | null }> }>('GET', '/chat/groups/' + String(g.id) + '/members')
        .then((r) => setMembers(r.rows))
        .catch(() => undefined)
    }
  }

  /** 补全点选:替换末个 @ 之后内容 → @名字+空格 */
  function pickMention(name: string): void {
    const at = draft.lastIndexOf('@')
    if (at < 0) return
    setDraft(draft.slice(0, at) + '@' + name + ' ')
    setMentionQuery(null)
  }

  const openRoom = (g: GroupRow): void => {
    setActive(g)
    lastIdRef.current = 0
    setMsgs([])
    // 草稿恢复(2026-11-19 沟通闭环:切群不丢草稿)
    try {
      const d = JSON.parse(localStorage.getItem('yyc3-chat-drafts') ?? '{}') as Record<string, string>
      setDraft(d[String(g.id)] ?? '')
    } catch { setDraft('') }
    setPendingImages([])
    setCanLoadOlder(true)
    stickRef.current = true
    lastCountRef.current = 0
    setNewBelow(0)
    void req<{ rows: MsgRow[] }>('GET', '/chat/groups/' + String(g.id) + '/messages')
      .then((res) => {
        setMsgs(res.rows)
        lastIdRef.current = res.rows.length > 0 ? Math.max(...res.rows.map((m) => m.id)) : 0
        if (lastIdRef.current > 0) writeRead(g.id, lastIdRef.current)
        // 读水位服务端上报+群成员水位拉取(2026-11-26 已读回执轻量版)
        void req('POST', '/chat/groups/' + String(g.id) + '/read', { watermark: lastIdRef.current }).catch(() => undefined)
        void req<{ rows: Array<{ userScope: string; userId: number; watermark: number }> }>('GET', '/chat/groups/' + String(g.id) + '/read-state')
          .then((r) => setReadStates(r.rows))
          .catch(() => undefined)
      })
      .catch((e) => toastError(e, '消息加载失败'))
  }

  async function send(): Promise<void> {
    if (active === null || draft.trim() === '') return
    setBusy(true)
    try {
      const m = await req<MsgRow>('POST', '/chat/groups/' + String(active.id) + '/messages', {
        content: draft.trim(),
        ...(pendingImages.length > 0 ? { images: pendingImages } : {}),
        ...(replyTo !== null ? { replyToId: replyTo.id } : {}),
      })
      setPendingImages([])
      setMsgs((s) => (s.some((x) => x.id === m.id) ? s : [...s, m]))
      lastIdRef.current = Math.max(lastIdRef.current, m.id)
      setDraft('')
      setReplyTo(null)
    } catch (e) {
      toastError(e)
    } finally {
      setBusy(false)
    }
  }

  async function createGroup(): Promise<void> {
    if (createForm.name.trim() === '') {
      toast.error('群名称必填')
      return
    }
    setBusy(true)
    try {
      await req('POST', '/chat/groups', {
        name: createForm.name.trim(),
        ...(createForm.groupId !== '' ? { groupId: Number(createForm.groupId) } : {}),
      })
      toast.success('群已创建')
      setCreateOpen(false)
      setCreateForm({ name: '', groupId: '' })
      await loadGroups()
    } catch (e) {
      toastError(e)
    } finally {
      setBusy(false)
    }
  }

  /** 图片预览/@成员卡/表情面板 Dialog——聊天室内触发,双分支挂载(曾只挂列表分支,早退 return 致室内永不可达) */
  const previewDialog = (
    <Dialog open={previewImg !== null} onOpenChange={(o) => { if (!o) setPreviewImg(null) }}>
      <DialogContent className="max-w-2xl">
        {previewImg !== null && (
          <img src={previewImg} alt="图片预览" className="w-full max-h-[75vh] object-contain" />
        )}
      </DialogContent>
    </Dialog>
  )

  const memberCardDialog = (
    <Dialog open={memberCard !== null} onOpenChange={(o) => { if (!o) setMemberCard(null) }}>
      <DialogContent className="max-w-xs">
        <DialogHeader>
          <DialogTitle>成员 · {memberCard?.name ?? ''}</DialogTitle>
        </DialogHeader>
        {memberCard !== null && (
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-3">
              <span className="w-12 h-12 rounded-full bg-fg-muted/15 flex items-center justify-center text-sm text-fg-muted">
                {memberCard.name.slice(-2)}
              </span>
              <div>
                <div className="font-medium">{memberCard.name}{memberCard.mine ? '(我)' : ''}</div>
                <div className="text-xs text-fg-muted">
                  {memberCard.count > 0 ? `本群发言 ${String(memberCard.count)} 条 · 最近 ${memberCard.lastAt ?? ''}` : '本群暂无发言记录'}
                </div>
              </div>
            </div>
            <p className="text-xs text-fg-muted">成员 roster 以群消息发言推断(组别群=本组销售经理;店群=全员)。</p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setMemberCard(null)}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  /** 群成员真名单 Dialog(2026-11-18:店群=管理端+在册销售经理;组别群=本组销售经理) */
  const membersDialog = (
    <Dialog open={membersOpen} onOpenChange={(o) => { if (!o) setMembersOpen(false) }}>
      <DialogContent className="max-w-xs">
        <DialogHeader>
          <DialogTitle>群成员({String(members.length)})</DialogTitle>
        </DialogHeader>
        <div className="space-y-1 max-h-[50vh] overflow-y-auto">
          {members.map((m, i) => (
            <div key={i} className="flex items-center gap-2 text-sm py-1 border-b border-line last:border-b-0">
              <span className={'text-[9px] px-1 rounded ' + (m.scope === 'ADMIN' ? 'bg-primary/15 text-primary' : 'bg-fg-muted/10 text-fg-muted')}>
                {m.scope === 'ADMIN' ? '管理' : '销售'}
              </span>
              <span className="flex-1 truncate">{m.name}</span>
              {m.title !== null && m.title !== '' && <span className="text-[10px] text-fg-muted">{m.title}</span>}
            </div>
          ))}
          {members.length === 0 && <div className="text-xs text-fg-muted py-4 text-center">暂无成员</div>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setMembersOpen(false)}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  /** 表情全集面板(leisure-core EMOJI_GROUPS 单源;8 类 Tab + 网格) */
  const emojiPanelDialog = (
    <Dialog open={emojiPanelFor !== null} onOpenChange={(o) => { if (!o) setEmojiPanelFor(null) }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>选择表情回应</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          {hotEmojis.length > 0 && (
            <div className="flex items-center gap-1 flex-wrap pb-1.5 border-b border-line">
              <span className="text-xs text-fg-muted">高频</span>
              {hotEmojis.map((h) => (
                <button
                  key={h.emoji}
                  className="text-lg hover:bg-fg-muted/10 rounded"
                  title={'全店回应 ' + String(h.count) + ' 次'}
                  onClick={() => {
                    const m = msgs.find((x) => x.id === emojiPanelFor)
                    if (m !== undefined) react(m, h.emoji)
                    setEmojiPanelFor(null)
                  }}
                >
                  {h.emoji}<span className="text-[9px] text-fg-muted"> {String(h.count)}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-1 flex-wrap">
            {EMOJI_GROUPS.map((g, gi) => (
              <button
                key={g.name}
                className={'px-2 py-1 rounded text-xs border ' + (emojiTab === gi ? 'border-primary text-primary bg-primary/10' : 'border-line text-fg-muted')}
                onClick={() => setEmojiTab(gi)}
              >
                {g.icon} {g.name}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-8 gap-0.5 max-h-60 overflow-y-auto">
            {(EMOJI_GROUPS[emojiTab] ?? EMOJI_GROUPS[0]).emojis.map((e) => (
              <button
                key={e}
                className="text-xl rounded py-0.5 hover:bg-fg-muted/10"
                onClick={() => {
                  const m = msgs.find((x) => x.id === emojiPanelFor)
                  if (m !== undefined) react(m, e)
                  setEmojiPanelFor(null)
                }}
              >
                {e}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-fg-muted">同一表情再点一次=取消回应;单条消息至多 8 种回应。</p>
        </div>
      </DialogContent>
    </Dialog>
  )

  // 搜索过滤(2026-11-07 接线修复:上批搜索框 UI 在但 searchKw 未接入过滤=摆设;本地即时过滤已加载区间)
  const kwTrim = searchKw.trim()
  const shown = kwTrim === '' ? msgs : msgs.filter((m) => m.content.includes(kwTrim) || m.senderName.includes(kwTrim))

  if (active !== null) {
    return (
      <div className="flex flex-col h-[calc(100dvh-8rem)]">
        <div className="flex items-center gap-2 pb-2">
          <Button variant="outline" size="sm" onClick={() => { setActive(null); void loadGroups() }}>← 返回</Button>
          <span className="text-sm font-semibold">{active.name}</span>
          <span className="text-[10px] text-fg-muted">{active.kind === 'STORE' ? '店群' : '组别群'}</span>
          <button
            className="ml-auto text-xs text-fg-muted hover:text-primary"
            onClick={() => {
              void req<{ rows: Array<{ id: number; name: string; scope: string; title: string | null }>; total: number }>('GET', '/chat/groups/' + String(active.id) + '/members')
                .then((r) => { setMembers(r.rows); setMembersOpen(true) })
                .catch((e) => toastError(e, '成员加载失败'))
            }}
          >
            成员
          </button>
        </div>
        <Input
          value={searchKw}
          onChange={(e) => setSearchKw(e.target.value)}
          placeholder="搜索:关键词 / 成员名(回车确认)"
          className="mb-2"
        />
        <div
          ref={roomRef}
          className="relative flex-1 overflow-y-auto space-y-2 pb-3"
        >
          {msgs.length > 0 && canLoadOlder && (
            <button className="block mx-auto text-xs text-fg-muted hover:text-primary py-1" onClick={() => { void loadOlder() }}>
              {loadingOlder ? '加载中…' : '查看更早消息'}
            </button>
          )}
          {msgs.length > 0 && !canLoadOlder && (
            <div className="text-center text-[10px] text-fg-muted py-1">已到最早消息</div>
          )}
          {shown.map((m) => (
            <div key={m.id} className={'flex ' + (m.senderScope === 'ADMIN' ? 'justify-end' : 'justify-start')}>
              <div
                data-mid={m.id}
                className={'max-w-[78%] rounded-2xl px-3 py-1.5 ' + (m.senderScope === 'ADMIN' ? 'bg-primary/15' : 'bg-fg-muted/10')}
              >
                <div className="text-[10px] text-fg-muted">{m.senderName} · {m.createdAt.slice(11, 16)}</div>
                {/* 引用摘要条(点击滚动定位原消息) */}
                {m.reply !== null && m.reply !== undefined && (
                  <button
                    className="block w-full text-left text-[11px] text-fg-muted bg-fg-muted/10 rounded px-1.5 py-0.5 mt-0.5 hover:text-primary"
                    onClick={() => {
                      const el = document.querySelector('[data-mid="' + String(m.reply!.id) + '"]')
                      if (el !== null) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('ring-1', 'ring-primary'); setTimeout(() => { el.classList.remove('ring-1', 'ring-primary') }, 1500) }
                    }}
                  >
                    ↩ {m.reply.senderName}:{m.reply.content}
                  </button>
                )}
                {m.images !== undefined && m.images.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-0.5">
                    {m.images.map((img, i) => (
                      <img
                        key={i}
                        src={img}
                        alt=""
                        className="rounded-lg max-w-[180px] max-h-[180px] object-cover cursor-zoom-in"
                        onClick={() => { setPreviewImg(img) }}
                      />
                    ))}
                  </div>
                )}
                {m.type === 'RETRACTED' ? (
                  <div className="text-xs italic text-fg-muted">已撤回</div>
                ) : (
                  <>
                    {m.reactions !== undefined && m.reactions.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-0.5">
                        {m.reactions.map((r) => (
                          <button
                            key={r.emoji}
                            className="px-1.5 py-0.5 rounded-full border border-line text-xs bg-fg-muted/10 hover:border-primary"
                            title={r.by.map((b) => b.name).join('、')}
                            onClick={() => { react(m, r.emoji) }}
                          >
                            {r.emoji} {String(r.by.length)}
                          </button>
                        ))}
                      </div>
                    )}
                    {m.content !== '' && (
                      <div className="text-sm break-all whitespace-pre-wrap">
                        {m.content.split(/(@[\u4e00-\u9fa5a-zA-Z0-9_]+|#[a-z]+\d+)/g).map((part, i) => {
                          if (part.startsWith('@') && part.length > 1) {
                            return (
                              <span
                                key={i}
                                className="text-primary font-medium cursor-pointer hover:underline"
                                title="查看成员"
                                onClick={() => {
                                  const name = part.slice(1)
                                  const theirs = msgs.filter((x) => x.senderName === name)
                                  setMemberCard({
                                    name,
                                    count: theirs.length,
                                    lastAt: theirs.length > 0 ? theirs[theirs.length - 1]!.createdAt.slice(0, 16).replace('T', ' ') : null,
                                    mine: name === myName,
                                  })
                                }}
                              >
                                {part}
                              </span>
                            )
                          }
                          const tm = part.match(/^#task(\d+)$/)
                          if (tm !== null) {
                            return (
                              <span
                                key={i}
                                className="text-primary font-medium cursor-pointer hover:underline"
                                title="查看任务"
                                onClick={() => { window.location.hash = '#/m/tasks' }}
                              >
                                {part}
                              </span>
                            )
                          }
                          return <span key={i}>{part}</span>
                        })}
                      </div>
                    )}
                    {m.type !== 'RETRACTED' && (
                      <div className="flex gap-1 mt-0.5 items-center">
                        {REACTION_QUICK.map((e) => (
                          <button key={e} className="text-[10px] text-fg-muted hover:text-primary" onClick={() => { react(m, e) }}>
                            {e}
                          </button>
                        ))}
                        <button className="text-[10px] text-fg-muted hover:text-primary" title="更多表情" onClick={() => { setEmojiTab(0); setEmojiPanelFor(m.id); void req<{ rows: Array<{ emoji: string; count: number }> }>('GET', '/chat/emoji-stats').then((r) => setHotEmojis(r.rows.slice(0, 8))).catch(() => undefined) }}>
                          ☺+
                        </button>
                        {m.senderScope === 'ADMIN' && m.senderName === myName && Date.now() - new Date(m.createdAt).getTime() < 2 * 60_000 && (
                          <button
                            className="text-[10px] text-fg-muted hover:text-error"
                            onClick={() => retract(m)}
                          >
                            撤回
                          </button>
                        )}
                        {/* 已读回执轻量版(2026-11-26:自己消息展示「已读 n」;n=水位≥本消息 id 的群成员上报数) */}
                        {m.senderScope === 'ADMIN' && m.senderName === myName && m.type !== 'RETRACTED' && (() => {
                          const readCnt = readStates.filter((r) => r.watermark >= m.id).length
                          return readCnt > 0 ? <span className="text-[10px] text-fg-muted ml-1.5">已读 {String(readCnt)}</span> : null
                        })()}
                        {/* 引用回复(2026-11-19 沟通闭环) */}
                        {m.type !== 'RETRACTED' && (
                          <button
                            className="text-[10px] text-fg-muted hover:text-primary"
                            title="引用此消息回复"
                            onClick={() => { setReplyTo({ id: m.id, senderName: m.senderName, content: m.type === 'IMAGE' ? '[图片]' : m.content.slice(0, 40) }) }}
                          >
                            引用
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
          {msgs.length > 0 && shown.length === 0 && kwTrim !== '' && (
            <div className="text-center text-xs text-fg-muted py-6">无匹配消息(仅搜索当前已加载区间;可「查看更早消息」后重搜)</div>
          )}
          {msgs.length === 0 && <div className="text-center text-xs text-fg-muted py-10">暂无消息,说第一句吧</div>}
          {newBelow > 0 && (
            <button
              className="sticky bottom-2 left-1/2 -translate-x-1/2 block rounded-full bg-primary text-white text-xs px-3 py-1 shadow"
              onClick={() => { stickRef.current = true; const el = roomRef.current; if (el !== null) el.scrollTop = el.scrollHeight; setNewBelow(0) }}
            >
              ↓ {String(newBelow)} 条新消息
            </button>
          )}
        </div>
        <div className="relative flex gap-2 pt-2 border-t border-line items-center">
          <input
            type="file"
            accept="image/*"
            className="hidden"
            id="m-chat-img"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f === undefined) return
              const reader = new FileReader()
              reader.onload = () => {
                const img = new Image()
                img.onload = () => {
                  const scale = Math.min(1, 640 / Math.max(img.width, img.height))
                  const canvas = document.createElement('canvas')
                  canvas.width = Math.round(img.width * scale)
                  canvas.height = Math.round(img.height * scale)
                  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
                  const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
                  setPendingImages((s) => (s.length >= 4 ? s : [...s, dataUrl]))
                }
                img.src = String(reader.result)
              }
              reader.readAsDataURL(f)
            }}
          />
          <label
            htmlFor="m-chat-img"
            className="shrink-0 w-9 h-9 rounded-lg border border-line flex items-center justify-center cursor-pointer text-fg-muted hover:text-primary text-lg"
            title="发送图片(≤4 张)"
          >
            +
          </label>
          <button
            className="shrink-0 w-9 h-9 rounded-lg border border-line flex items-center justify-center cursor-pointer text-fg-muted hover:text-primary"
            title="提及某人(@名字)"
            onClick={() => setDraft((d) => d + '@')}
          >
            @
          </button>
          {/* 引用条(2026-11-19 引用回复) */}
          {replyTo !== null && (
            <div className="flex items-center gap-2 text-xs bg-fg-muted/10 border-l-2 border-primary rounded px-2 py-1 mb-1">
              <span className="text-primary shrink-0">回复 {replyTo.senderName}:</span>
              <span className="text-fg-muted truncate flex-1">{replyTo.content}</span>
              <button className="text-fg-muted hover:text-error shrink-0" onClick={() => setReplyTo(null)}>×</button>
            </div>
          )}
          {/* @提及补全 popover(字符串法检测;点选替换) */}
          {mentionQuery !== null && (
            <div className="absolute bottom-full left-0 right-0 mb-1 max-h-44 overflow-y-auto rounded-lg border border-line bg-[var(--lm-card, #0a1628)] shadow-lg z-20">
              {members.filter((m) => m.name.includes(mentionQuery)).slice(0, 8).map((m) => (
                <button
                  key={m.name}
                  className="w-full text-left px-3 py-1.5 text-sm hover:bg-primary/10"
                  onClick={() => { pickMention(m.name) }}
                >
                  {m.name}
                  {m.scope === 'ADMIN' && <span className="text-[9px] text-primary ml-1.5">管理</span>}
                </button>
              ))}
              {members.filter((m) => m.name.includes(mentionQuery)).length === 0 && (
                <div className="px-3 py-2 text-xs text-fg-muted">无匹配成员</div>
              )}
            </div>
          )}
          <Input
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value, active)}
            placeholder="输入消息…(@ 可提及成员)"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && mentionQuery === null) { e.preventDefault(); void send() } }}
          />
          <Button disabled={busy || (draft.trim() === '' && pendingImages.length === 0)} onClick={() => { void send() }}>发送</Button>
        </div>
        {pendingImages.length > 0 && (
          <div className="flex gap-1.5 flex-wrap">
            {pendingImages.map((img, i) => (
              <span key={i} className="relative">
                <img src={img} alt="" className="w-14 h-14 rounded object-cover" />
                <button
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-error text-white text-xs leading-none"
                  onClick={() => setPendingImages((s) => s.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {previewDialog}
        {memberCardDialog}
        {membersDialog}
        {emojiPanelDialog}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title="沟通"
        desc="店群全员可见;组别群=本组销售经理;3 秒轻轮询"
        actions={<Button onClick={() => { setCreateOpen(true) }}>+ 建群</Button>}
      />
      {(groups ?? []).map((g) => (
        <Card key={g.id} className="p-3 cursor-pointer active:opacity-70" onClick={() => { openRoom(g) }}>
          <div className="flex items-center gap-2">
            <span className="w-10 h-10 rounded-full bg-primary/12 flex items-center justify-center text-primary text-sm font-bold">
              {g.name.slice(0, 1)}
            </span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">{g.name}</div>
              <div className="text-[11px] text-fg-muted truncate">{g.lastPreview !== '' ? g.lastPreview : '暂无消息'}</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-fg-muted">{g.msgCount > 0 ? String(g.msgCount) + ' 条' : ''}</div>
              <div className="text-[10px] text-fg-muted">{g.kind === 'STORE' ? '店群' : '组别'}</div>
            </div>
            {g.canDismiss && g.kind === 'STORE' && (
              <>
                <button
                  className="text-[10px] px-1.5 py-0.5 rounded border border-line text-fg-muted hover:text-primary hover:border-primary/50"
                  title="转让群主(对象=管理端在册成员)"
                  onClick={(e) => {
                    e.stopPropagation()
                    void req<{ rows: Array<{ id: number; name: string; scope: string; title: string | null }> }>('GET', '/chat/groups/' + String(g.id) + '/members')
                      .then((r) => { setMembers(r.rows); setTransferFor(g) })
                      .catch((err2) => toastError(err2))
                  }}
                >
                  转让
                </button>
                <button
                  className="text-[10px] px-1.5 py-0.5 rounded border border-line text-fg-muted hover:text-[#ff5555] hover:border-[#ff5555]/50"
                  title="解散群(软删,管理端可查审计)"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (!window.confirm('确认解散「' + g.name + '」?解散后全员不可见(软删)。')) return
                    void req('POST', '/chat/groups/' + String(g.id) + '/dismiss', {})
                      .then(() => { toast.success('已解散'); void loadGroups() })
                      .catch((err2) => toastError(err2))
                  }}
                >
                  解散
                </button>
              </>
            )}
          </div>
        </Card>
      ))}
      {groups !== undefined && groups.length === 0 && (
        <Card className="p-6 text-center text-sm text-fg-muted">暂无群组,点击「+ 建群」</Card>
      )}

      {/* 已解散区(管理职/管理员;误解散恢复) */}
      {dismissed.length > 0 && (
        <Card className="p-3">
          <div className="text-xs text-fg-muted mb-1.5">已解散群({String(dismissed.length)})· 可恢复</div>
          <div className="flex gap-1.5 flex-wrap">
            {dismissed.map((d) => (
              <button
                key={d.id}
                className="text-[11px] px-2 py-0.5 rounded-full border border-line text-fg-muted hover:text-primary hover:border-primary/50"
                onClick={() => {
                  void req('POST', '/chat/groups/' + String(d.id) + '/restore', {})
                    .then(() => { toast.success('「' + d.name + '」已恢复'); void loadGroups() })
                    .catch((e2) => toastError(e2))
                }}
              >
                ↺ {d.name}
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* 群主转让 Dialog(对象=管理端在册成员) */}
      <Dialog open={transferFor !== null} onOpenChange={(o) => { if (!o) setTransferFor(null) }}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle>转让群主 · {transferFor?.name ?? ''}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1 max-h-60 overflow-y-auto">
            {members.filter((m) => m.scope === 'ADMIN').map((m) => (
              <button
                key={m.name}
                className="w-full text-left px-3 py-1.5 text-sm rounded hover:bg-primary/10"
                onClick={() => {
                  if (transferFor === null) return
                  void req('POST', '/chat/groups/' + String(transferFor.id) + '/transfer', { targetId: m.id })
                    .then(() => { toast.success('群主已转让给 ' + m.name); setTransferFor(null); void loadGroups() })
                    .catch((e2) => toastError(e2))
                }}
              >
                {m.name}
                {m.title !== null && m.title !== '' && <span className="text-[10px] text-fg-muted ml-1.5">{m.title}</span>}
              </button>
            ))}
            {members.filter((m) => m.scope === 'ADMIN').length === 0 && (
              <div className="text-xs text-fg-muted py-3 text-center">无管理端成员(先拉成员列表)</div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferFor(null)}>取消</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {previewDialog}
      {memberCardDialog}
      {membersDialog}

      <Dialog open={createOpen} onOpenChange={(o) => { if (!o) setCreateOpen(false) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>建群</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs text-fg-muted">群名称</label>
              <Input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder="如:销售一部沟通群" />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-fg-muted">绑定组别(可选;绑定后仅该组销售经理可见)</label>
              <select
                className="w-full h-9 rounded border border-line bg-transparent px-2 text-sm"
                value={createForm.groupId}
                onChange={(e) => setCreateForm({ ...createForm, groupId: e.target.value })}
              >
                <option value="">不绑定(店群,全员可见)</option>
                {groupsList.map((g) => <option key={g.id} value={String(g.id)}>{g.name}</option>)}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>取消</Button>
            <Button disabled={busy} onClick={() => { void createGroup() }}>创建</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
