/**
 * 沟通群聊(销售端 H5;2026-11-07 web/H5 双端一致)
 * 群列表(店群+本人组别群;15s 轮询未读)→聊天室(3s 增量轮询;撤回/图片/@高亮;已读水位 localStorage)
 * hooks 全部顶层(useDidShow+useEffect timer;聊天室/列表由 active 分支渲染)
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { View, Text, Button, Image } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { EMOJI_GROUPS, REACTION_QUICK } from '@yyc3/leisure-core'
import { apiBase, loadAuth, myId, chatGroups, chatMessages, chatSend, chatRetract, chatReact, chatEmojiStats, errText } from '../../lib/api'

interface GroupRow {
  id: number
  name: string
  kind: string
  msgCount: number
  lastAt: string | null
  lastPreview: string
  memberCount?: number
  /** 成员真名单(C2:点「成员」按钮时懒取) */
  members?: Array<{ id: number; name: string; scope: string; title: string | null }>
  showMembers?: boolean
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
  createdAt: string
  /** 引用摘要(2026-11-19 沟通闭环;只读渲染) */
  reply?: { id: number; senderName: string; content: string } | null
}

function readMap(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem('yyc3-chat-read') ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

function writeRead(gid: number, lastId: number): void {
  try {
    const m = readMap()
    m[String(gid)] = Math.max(m[String(gid)] ?? 0, lastId)
    localStorage.setItem('yyc3-chat-read', JSON.stringify(m))
  } catch {
    /* 静默 */
  }
}

function myName(): string {
  try {
    return (JSON.parse(localStorage.getItem('leisure-web-auth') ?? '{}') as { state?: { name?: string } }).state?.name ?? ''
  } catch {
    return ''
  }
}

export default function Chat() {
  const [groups, setGroups] = useState<GroupRow[]>([])
  /** 群成员读水位(2026-11-26 已读回执对齐;「已读 n」本地计算) */
  const [readStates, setReadStates] = useState<Array<{ userScope: string; userId: number; watermark: number }>>([])
  const [active, setActive] = useState<GroupRow | null>(null)
  const [msgs, setMsgs] = useState<MsgRow[]>([])
  const [draft, setDraft] = useState('')
  /** 引用回复(2026-11-19 沟通闭环;H5 发送侧) */
  const [replyTo, setReplyTo] = useState<{ id: number; senderName: string; content: string } | null>(null)
  const [pendingImages, setPendingImages] = useState<string[]>([])
  const [previewImg, setPreviewImg] = useState<string | null>(null)
  /** 表情全集面板(leisure-core 单源;展开消息 id+类别 tab) */
  const [emojiPanelFor, setEmojiPanelFor] = useState<number | null>(null)
  const [emojiTab, setEmojiTab] = useState(0)
  /** WS 连通态(true=实时,false=轮询兜底) */
  const [wsOk, setWsOk] = useState(false)
  /** 全店高频表情(打开面板时拉取 top8;emoji-stats 端点) */
  const [hotEmojis, setHotEmojis] = useState<Array<{ emoji: string; count: number }>>([])
  /** 向前分页(before 游标;进房拉最近 50 条,更早按需加载) */
  const [canLoadOlder, setCanLoadOlder] = useState(true)
  const [loadingOlder, setLoadingOlder] = useState(false)
  /** 滚动定位:贴底跟踪+新消息悬浮计数+prepend 位置保持(2026-11-07) */
  const roomRef = useRef<HTMLDivElement | null>(null)
  const stickRef = useRef(true)
  const lastCountRef = useRef(0)
  const [newBelow, setNewBelow] = useState(0)
  /** 搜索(关键词/成员;本地过滤已加载区间) */
  const [searchKw, setSearchKw] = useState('')
  /** 快捷条个人高频(localStorage yyc3-react-hist 记忆;top3 不足用 REACTION_QUICK 补) */
  const [quickEmoji, setQuickEmoji] = useState<string[]>(() => {
    try {
      const h = JSON.parse(localStorage.getItem('yyc3-react-hist') ?? '{}') as Record<string, number>
      const top = Object.entries(h).sort((a, b) => b[1] - a[1]).map((x) => x[0]).filter((e) => e.length <= 8)
      return [...new Set([...top, ...REACTION_QUICK])].slice(0, 3)
    } catch { return [...REACTION_QUICK].slice(0, 3) }
  })
  const [busy, setBusy] = useState(false)
  const [msg_, setMsg_] = useState('')
  const lastIdRef = useRef(0)
  const activeRef = useRef<GroupRow | null>(null)
  activeRef.current = active

  const loadGroups = useCallback(async (): Promise<void> => {
    try {
      const res = await chatGroups()
      // 群成员数懒取(C2:members 端点现成;逐群一次,缓存于 state)
      void Promise.all(res.rows.map(async (g) => {
        try {
          const m = await Taro.request({ url: apiBase() + '/chat/groups/' + String(g.id) + '/members', method: 'GET', header: (() => { const a = loadAuth(); return a !== null ? { Authorization: 'Bearer ' + a.token } : {} })(), timeout: 8000 })
          const json = m.data as { code: number; data?: { total: number } }
          if (json.code === 0 && json.data !== undefined) setGroups((prev) => prev.map((x) => (x.id === g.id ? { ...x, memberCount: json.data!.total } : x)))
        } catch { /* 静默 */ }
      }))
      setGroups(res.rows)
    } catch (e) {
      setMsg_(errText(e))
    }
  }, [])

  // 页面显示即刷新 + 15s 列表轮询(未读角标实时;列表/聊天室共用)
  useDidShow(() => {
    void loadGroups()
  })
  useEffect(() => {
    const timer = setInterval(() => {
      if (activeRef.current === null) void loadGroups()
    }, 15_000)
    return () => clearInterval(timer)
  }, [loadGroups])

  // 聊天室增量轮询(fallback;WS 已连通时不打定时;挂载/wsOk 翻转(重连)即拉一次补断线窗口)
  useEffect(() => {
    if (active === null) return
    const pullOnce = (): void => {
      const g = activeRef.current
      if (g === null) return
      void chatMessages(g.id, lastIdRef.current)
        .then((res) => {
          if (res.rows.length === 0) return
          const gel = roomRef.current
          const nearBottom = gel !== null && gel.scrollHeight - gel.scrollTop - gel.clientHeight < 80
          setMsgs((s) => {
            const known = new Set(s.map((m) => m.id))
            const fresh = res.rows.filter((m) => !known.has(m.id))
            if (fresh.length === 0) return s
            lastIdRef.current = Math.max(lastIdRef.current, ...fresh.map((m) => m.id))
            if (!nearBottom) setNewBelow((n) => n + fresh.length)
            return [...s, ...fresh]
          })
          stickRef.current = nearBottom
          if (typeof window !== 'undefined') {
            requestAnimationFrame(() => {
              const e2 = roomRef.current
              if (e2 !== null && nearBottom) e2.scrollTop = e2.scrollHeight
            })
          }
          writeRead(g.id, lastIdRef.current)
        })
        .catch(() => undefined)
    }
    pullOnce()
    const timer = wsOk ? null : setInterval(pullOnce, 3000)
    return () => { if (timer !== null) clearInterval(timer) }
  }, [active, wsOk])

  // 已读水位定时刷新(2026-11-29 补:读事件无 WS 推送,仅进房拉一次会滞后;房内每 10s 轻刷)
  useEffect(() => {
    if (active === null) return
    const gid = active.id
    const fetchRs = (): void => {
      const auth = loadAuth()
      if (auth === null) return
      void Taro.request({
        url: apiBase() + '/chat/groups/' + String(gid) + '/read-state',
        method: 'GET',
        header: { Authorization: 'Bearer ' + auth.token },
        timeout: 8000,
      })
        .then((rs) => {
          const json = rs.data as { code: number; data?: { rows: Array<{ userScope: string; userId: number; watermark: number }> } }
          if (json.code === 0 && json.data !== undefined) setReadStates(json.data.rows)
        })
        .catch(() => undefined)
    }
    fetchRs() // 挂载/wsOk 翻转(重连)即拉快照:补断线窗口漏掉的 chat:read 推送
    const timer = setInterval(fetchRs, 10_000)
    return () => clearInterval(timer)
  }, [active, wsOk])

  // WS 实时通道(优先;2026-11-07):join 当前群→chat:message 追加/chat:react 更新/chat:retract 标记;断线自动回落轮询
  // 2026-12-04 补:断线指数退避自动重连(1s 起 ×2 封顶 30s+抖动,连上归零)——此前断线只回落轮询永不重连
  const wsRef = useRef<WebSocket | null>(null)
  useEffect(() => {
    if (typeof WebSocket === 'undefined') return // weapp 端暂走轮询
    const auth = loadAuth()
    if (auth === null) return
    let ws: WebSocket | null = null
    let closed = false
    let retry: ReturnType<typeof setTimeout> | null = null
    let attempt = 0
    const connect = (): void => {
      try {
        ws = new WebSocket(apiBase().replace(/^http/, 'ws') + '/ws/chat?token=' + encodeURIComponent(auth.token))
      } catch {
        return
      }
      wsRef.current = ws
    ws.onopen = () => {
      attempt = 0
      setWsOk(true)
      const g = activeRef.current
      if (g !== null) ws?.send(JSON.stringify({ event: 'chat:join', data: { groupId: g.id } }))
    }
    ws.onmessage = (ev) => {
      try {
        const p = JSON.parse(String(ev.data)) as { event?: string; data?: { id: number; reactions?: Array<{ emoji: string; by: Array<{ scope: string; id: number; name: string }> }>; senderName?: string; content?: string; type?: string; images?: string[]; groupId?: number; userScope?: string; userId?: number; watermark?: number } }
        if (p.event === 'chat:read' && p.data !== undefined && typeof p.data.watermark === 'number' && p.data.groupId === activeRef.current?.id) {
          // 已读即时推送(2026-11-30):合并成员水位,「已读 N」免等轻刷
          const scope = p.data.userScope ?? ''
          const uid = p.data.userId ?? 0
          const wm = p.data.watermark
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
        } else if (p.event === 'chat:react' && p.data !== undefined && p.data.reactions !== undefined) {
          const rid = p.data.id
          const rr = p.data.reactions
          setMsgs((s) => s.map((x) => (x.id === rid ? { ...x, reactions: rr } : x)))
        } else if (p.event === 'chat:retract' && p.data !== undefined) {
          const rid = p.data.id
          setMsgs((s) => s.map((x) => (x.id === rid ? { ...x, type: 'RETRACTED', content: '已撤回', images: [] } : x)))
        } else if (p.event === 'chat:message' && p.data !== undefined && p.data.senderName !== undefined) {
          const m = p.data as unknown as MsgRow
          const gel = roomRef.current
          const nearBottom = gel !== null && gel.scrollHeight - gel.scrollTop - gel.clientHeight < 80
          const g = activeRef.current
          setMsgs((s) => (s.some((x) => x.id === m.id) ? s : [...s, m]))
          lastIdRef.current = Math.max(lastIdRef.current, m.id)
          if (!nearBottom) setNewBelow((n) => n + 1)
          stickRef.current = nearBottom
          if (typeof window !== 'undefined') {
            requestAnimationFrame(() => {
              const e2 = roomRef.current
              if (e2 !== null && nearBottom) e2.scrollTop = e2.scrollHeight
            })
          }
          if (g !== null) writeRead(g.id, lastIdRef.current)
        } else if (p.event === 'chat:ping' && p.data !== undefined) {
          // 群列表未读精确计数(局部增量替代整表刷新;lastPreview 占位,15s 轮询校正)
          const gid = (p.data as { groupId?: number }).groupId
          const cur = activeRef.current
          if (cur === null || cur.id !== gid) {
            setGroups((s) => s.map((g) => (g.id === gid ? { ...g, msgCount: g.msgCount + 1, lastAt: new Date().toISOString(), lastPreview: '新消息…' } : g)))
          }
        }
      } catch { /* 非 JSON 静默 */ }
    }
    ws.onclose = () => {
      setWsOk(false)
      if (!closed) {
        attempt += 1
        const delay = Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5) ) * (0.7 + Math.random() * 0.6)
        retry = setTimeout(connect, delay)
      }
    }
    ws.onerror = () => { setWsOk(false) }
    }
    connect()
    return () => {
      closed = true
      if (retry !== null) clearTimeout(retry)
      setWsOk(false)
      try { ws?.close() } catch { /* 已断 */ }
      wsRef.current = null
    }
  }, [])
  // join 随 active 切换(WS 已连通时)
  useEffect(() => {
    if (active === null || !wsOk || wsRef.current === null) return
    try { wsRef.current.send(JSON.stringify({ event: 'chat:join', data: { groupId: active.id } })) } catch { /* 静默 */ }
  }, [active, wsOk])

  const openRoom = (g: GroupRow): void => {
    setActive(g)
    lastIdRef.current = 0
    setMsgs([])
    setPendingImages([])
    setCanLoadOlder(true)
    stickRef.current = true
    lastCountRef.current = 0
    setNewBelow(0)
    setSearchKw('')
    void chatMessages(g.id)
      .then((res) => {
        setMsgs(res.rows)
        lastIdRef.current = res.rows.length > 0 ? Math.max(...res.rows.map((m) => m.id)) : 0
        if (lastIdRef.current > 0) writeRead(g.id, lastIdRef.current)
        // 读水位服务端上报+成员水位拉取(2026-11-26 已读回执对齐;chat_read_state)
        const auth = loadAuth()
        if (lastIdRef.current > 0 && auth !== null) {
          void Taro.request({
            url: apiBase() + '/chat/groups/' + String(g.id) + '/read',
            method: 'POST',
            data: { watermark: lastIdRef.current },
            header: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.token },
            timeout: 8000,
          }).catch(() => undefined)
        }
        void Taro.request({
          url: apiBase() + '/chat/groups/' + String(g.id) + '/read-state',
          method: 'GET',
          header: auth !== null ? { Authorization: 'Bearer ' + auth.token } : {},
          timeout: 8000,
        })
          .then((rs) => {
            const json = rs.data as { code: number; data?: { rows: Array<{ userScope: string; userId: number; watermark: number }> } }
            if (json.code === 0 && json.data !== undefined) setReadStates(json.data.rows)
          })
          .catch(() => undefined)
      })
      .catch((e) => setMsg_(errText(e)))
  }

  const send = (): void => {
    const g = active
    if (g === null) return
    setBusy(true)
    chatSend(g.id, { content: draft.trim(), ...(pendingImages.length > 0 ? { images: pendingImages } : {}), ...(replyTo !== null ? { replyToId: replyTo.id } : {}) })
      .then((m) => {
        setMsgs((s) => (s.some((x) => x.id === m.id) ? s : [...s, m]))
        lastIdRef.current = Math.max(lastIdRef.current, m.id)
        writeRead(g.id, lastIdRef.current)
        setDraft('')
        setPendingImages([])
        setReplyTo(null)
      })
      .catch((e) => setMsg_(errText(e)))
      .finally(() => setBusy(false))
  }

  const react = (m: MsgRow, emoji: string): void => {
    const g = active
    if (g === null) return
    chatReact(g.id, m.id, emoji)
      .then((out) => {
        setMsgs((s) => s.map((x) => (x.id === m.id ? { ...x, reactions: out.reactions } : x)))
        // 个人高频记忆(localStorage;快捷条 top3 实时更新)
        try {
          const h = JSON.parse(localStorage.getItem('yyc3-react-hist') ?? '{}') as Record<string, number>
          h[emoji] = (h[emoji] ?? 0) + 1
          localStorage.setItem('yyc3-react-hist', JSON.stringify(h))
          const top = Object.entries(h).sort((a, b) => b[1] - a[1]).map((x) => x[0]).filter((e) => e.length <= 8)
          setQuickEmoji([...new Set([...top, ...REACTION_QUICK])].slice(0, 3))
        } catch { /* 静默 */ }
      })
      .catch((e) => setMsg_(errText(e)))
  }

  const retract = (m: MsgRow): void => {
    const g = active
    if (g === null) return
    chatRetract(g.id, m.id)
      .then(() => setMsgs((s) => s.map((x) => (x.id === m.id ? { ...x, type: 'RETRACTED', content: '已撤回', images: [] } : x))))
      .catch((e) => setMsg_(errText(e)))
  }

  /** 向前分页:以当前最早一条为游标拉更早 50 条(prepend;保持滚动位置;不计新消息悬浮) */
  const loadOlder = (): void => {
    const g = active
    if (g === null || msgs.length === 0 || loadingOlder) return
    setLoadingOlder(true)
    const el = roomRef.current
    const prevHeight = el?.scrollHeight ?? 0
    chatMessages(g.id, undefined, msgs[0].id)
      .then((res) => {
        if (res.rows.length < 50) setCanLoadOlder(false)
        setMsgs((s) => {
          const known = new Set(s.map((m) => m.id))
          const fresh = res.rows.filter((m) => !known.has(m.id))
          lastCountRef.current = s.length + fresh.length
          return [...fresh, ...s]
        })
        if (typeof window !== 'undefined') {
          requestAnimationFrame(() => {
            const e2 = roomRef.current
            if (e2 !== null) e2.scrollTop += e2.scrollHeight - prevHeight
          })
        }
      })
      .catch((e) => setMsg_(errText(e)))
      .finally(() => setLoadingOlder(false))
  }

  /** 贴底跟随(仅贴底;nearBottom 判定已前移至 append 点) */
  useEffect(() => {
    const el = roomRef.current
    if (el === null) return
    if (stickRef.current) el.scrollTop = el.scrollHeight
  }, [msgs])

  /** 贴底跟随+新消息悬浮计数 */
  useEffect(() => {
    const el = roomRef.current
    if (el === null) return
    if (stickRef.current) {
      el.scrollTop = el.scrollHeight
      setNewBelow(0)
    } else if (msgs.length > lastCountRef.current) {
      setNewBelow((n) => n + (msgs.length - lastCountRef.current))
    }
    lastCountRef.current = msgs.length
  }, [msgs])

  const pickImage = (): void => {
    void Taro.chooseImage({ count: 1 })
      .then((r) => {
        const p = r.tempFilePaths[0]
        if (p === undefined) return
        if (typeof document === 'undefined') return // weapp 端后续对齐
        const img = new window.Image()
        img.onload = () => {
          const scale = Math.min(1, 640 / Math.max(img.width, img.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.round(img.width * scale)
          canvas.height = Math.round(img.height * scale)
          canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
          setPendingImages((s) => (s.length >= 4 ? s : [...s, dataUrl]))
        }
        img.src = p
      })
      .catch(() => undefined)
  }

  if (active !== null) {
    return (
      <View className="mp-page" style={{ display: 'flex', flexDirection: 'column', minHeight: '80vh' }}>
        <View style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '8px' }}>
          <Button className="mp-btn" style={{ flex: '0 0 auto', padding: '2px 10px' }} onClick={() => { setActive(null); void loadGroups() }}>← 返回</Button>
          <Text style={{ fontSize: '14px', fontWeight: 700, color: '#e0f0ff' }}>{active.name}</Text>
          <Button className="mp-btn-outline" style={{ flex: '0 0 auto', padding: '2px 10px', marginLeft: 'auto' }} onClick={() => {
            const gid = active.id
            const cur = groups.find((x) => x.id === gid)
            if (cur !== undefined && cur.members !== undefined) {
              setGroups((s) => s.map((x) => (x.id === gid ? { ...x, showMembers: !(x.showMembers === true) } : x)))
              return
            }
            void Taro.request({ url: apiBase() + '/chat/groups/' + String(gid) + '/members', method: 'GET', header: (() => { const a = loadAuth(); return a !== null ? { Authorization: 'Bearer ' + a.token } : {} })(), timeout: 8000 })
              .then((res) => {
                const json = res.data as { code: number; data?: { rows: Array<{ id: number; name: string; scope: string; title: string | null }> } }
                if (json.code === 0 && json.data !== undefined) setGroups((s2) => s2.map((x) => (x.id === gid ? { ...x, members: json.data!.rows, showMembers: true, memberCount: json.data!.rows.length } : x)))
              })
              .catch(() => undefined)
          }}>成员</Button>
          {active.showMembers === true && (active.members ?? []).length > 0 && (
            <View style={{ width: '100%', marginTop: '8px', padding: '8px 10px', borderRadius: 10, background: 'rgba(0,212,255,0.05)', border: '1px solid rgba(0,212,255,0.15)' }}>
              {(active.members ?? []).map((mm) => (
                <View key={String(mm.id) + mm.name} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '3px 0' }}>
                  <Text style={{ fontSize: '10px', color: mm.scope === 'ADMIN' ? '#00d4ff' : '#8b9bb4', background: 'rgba(0,212,255,0.08)', borderRadius: 6, padding: '1px 6px' }}>{mm.scope === 'ADMIN' ? '管理' : '销售'}</Text>
                  <Text style={{ fontSize: '12px', color: '#e0f0ff' }}>{mm.name}</Text>
                  {mm.title !== null && mm.title !== '' && <Text style={{ fontSize: '10px', color: '#8b9bb4' }}>{mm.title}</Text>}
                </View>
              ))}
              <Text style={{ fontSize: '10px', color: '#8b9bb4', marginTop: '4px', display: 'block' }}>共 {String((active.members ?? []).length)} 人(店群=全员;组别群=本组销售经理)</Text>
            </View>
          )}
          <Text className="mp-muted">{active.kind === 'STORE' ? '店群' : '组别群'}</Text>
        </View>
        <View style={{ paddingBottom: '6px' }}>
          <input
            value={searchKw}
            onInput={(e) => setSearchKw((e as unknown as { detail: { value: string } }).detail.value)}
            placeholder="搜索:关键词 / 成员名"
            style={{ width: '100%', height: '28px', borderRadius: 8, border: '1px solid rgba(139,155,180,0.3)', background: 'transparent', color: '#e0f0ff', padding: '0 8px', fontSize: '12px' }}
          />
        </View>
        <View
          ref={roomRef}
          style={{ flex: 1, overflowY: 'auto', position: 'relative' }}
        >
          {msgs.length > 0 && canLoadOlder && (
            <View style={{ textAlign: 'center', padding: '4px 0' }}>
              <Text className="mp-muted" style={{ fontSize: '11px' }} onClick={() => { loadOlder() }}>{loadingOlder ? '加载中…' : '查看更早消息'}</Text>
            </View>
          )}
          {msgs.length > 0 && !canLoadOlder && (
            <Text className="mp-muted" style={{ fontSize: '10px', textAlign: 'center', display: 'block' }}>已到最早消息</Text>
          )}
          {(() => {
            const kw = searchKw.trim()
            const shown = kw === '' ? msgs : msgs.filter((m) => m.content.includes(kw) || m.senderName.includes(kw))
            return (
              <View>
                {shown.map((m) => {
            // mine 判定(2026-11-29 修复:此前只认 ADMIN+同名,销售端自己消息永远靠左/已读不渲染;现按 scope+id 主判,ADMIN 同名兜底)
            const mine = (m.senderScope === 'ARTIST' && m.senderId === myId()) || (m.senderScope === 'ADMIN' && m.senderName === myName())
            if (m.type === 'RETRACTED') {
              return (
                <View key={m.id} style={{ textAlign: 'center', margin: '4px 0' }}>
                  <Text className="mp-muted" style={{ fontSize: '11px' }}>已撤回</Text>
                </View>
              )
            }
            const mentionMe = m.content.includes('@' + myName())
            return (
              <View key={m.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', margin: '6px 0' }}>
                <View style={{ maxWidth: '80%', borderRadius: 16, padding: '6px 10px', background: mine ? 'rgba(0,212,255,0.14)' : 'rgba(139,155,180,0.12)', border: mentionMe && !mine ? '1px solid #f5a623' : '1px solid transparent' }}>
                  <Text className="mp-muted" style={{ fontSize: '10px' }}>{m.senderName} · {m.createdAt.slice(11, 16)}{mentionMe && !mine ? ' · @提及我' : ''}</Text>
                  {m.reply !== null && m.reply !== undefined && (
                    <View style={{ marginTop: '4px', padding: '4px 8px', borderRadius: 8, background: 'rgba(139,155,180,0.12)', borderLeft: '2px solid #00d4ff' }}>
                      <Text style={{ fontSize: '11px', color: '#8b9bb4' }}>↩ {m.reply.senderName}:{m.reply.content}</Text>
                    </View>
                  )}
                  {mine && m.id > 0 && (() => {
                    const readCnt = readStates.filter((r) => r.watermark >= m.id).length
                    return readCnt > 0 ? (
                      <Text style={{ fontSize: '10px', color: '#37d67a', display: 'block', textAlign: 'right', marginTop: '2px' }}>已读 {String(readCnt)}</Text>
                    ) : null
                  })()}
                  {!mine && (
                    <Text style={{ fontSize: '10px', color: '#8b9bb4', marginTop: '2px', display: 'block' }} onClick={() => setReplyTo({ id: m.id, senderName: m.senderName, content: m.type === 'IMAGE' ? '[图片]' : m.content.slice(0, 40) })}>
                      ↩ 引用
                    </Text>
                  )}
                  {m.images.length > 0 && (
                    <View style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                      {m.images.map((img, i) => (
                        <Image key={i} src={img} mode='aspectFill' style={{ width: '120px', height: '120px', borderRadius: 8 }} onClick={() => setPreviewImg(img)} />
                      ))}
                    </View>
                  )}
                  {m.reactions !== undefined && m.reactions.length > 0 && (
                    <View style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                      {m.reactions.map((r) => (
                        <Text
                          key={r.emoji}
                          style={{ padding: '1px 8px', borderRadius: 999, border: '1px solid rgba(139,155,180,0.3)', fontSize: '11px', color: '#e0f0ff', background: 'rgba(139,155,180,0.08)' }}
                          onClick={() => { react(m, r.emoji) }}
                        >
                          {r.emoji} {String(r.by.length)}
                        </Text>
                      ))}
                    </View>
                  )}
                  {m.content !== '' && (
                    <Text style={{ fontSize: '13px', color: '#e0f0ff', wordBreak: 'break-all' }}>
                      {m.content.split(/(@[\u4e00-\u9fa5a-zA-Z0-9_]+|#[a-z]+\d+)/g).map((part, i) =>
                        part.startsWith('@') ? (
                          <Text key={i} style={{ color: '#00d4ff', fontWeight: 700 }}>{part}</Text>
                        ) : part.startsWith('#task') ? (
                          <Text key={i} style={{ color: '#00d4ff', fontWeight: 700 }} onClick={() => { void Taro.navigateTo({ url: '/pages/tasks/index?taskId=' + part.slice(5) }) }}>{part}</Text>
                        ) : (
                          <Text key={i}>{part}</Text>
                        ),
                      )}
                    </Text>
                  )}
                  {m.type !== 'RETRACTED' && (
                    <View style={{ display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                      {quickEmoji.map((e) => (
                        <Text key={e} className="mp-muted" style={{ fontSize: '10px' }} onClick={() => { react(m, e) }}>{e}</Text>
                      ))}
                      <Text className="mp-muted" style={{ fontSize: '10px' }} onClick={() => { setEmojiTab(0); setEmojiPanelFor(m.id); void chatEmojiStats().then((r) => setHotEmojis(r.rows.slice(0, 8))).catch(() => undefined) }}>☺+</Text>
                      {mine && Date.now() - new Date(m.createdAt).getTime() < 2 * 60_000 && (
                        <Text className="mp-muted" style={{ fontSize: '10px' }} onClick={() => { retract(m) }}>撤回</Text>
                      )}
                    </View>
                  )}
                </View>
              </View>
            )
          })}
                {msgs.length > 0 && shown.length === 0 && searchKw.trim() !== '' && (
                  <Text className="mp-muted" style={{ textAlign: 'center', margin: '12px 0', fontSize: '11px' }}>无匹配消息(仅搜索已加载区间;可「查看更早消息」后重搜)</Text>
                )}
                {msgs.length === 0 && <Text className="mp-muted" style={{ textAlign: 'center', margin: '20px 0' }}>暂无消息,说第一句吧</Text>}
              </View>
            )
            })()}
            {newBelow > 0 && (
              <View style={{ position: 'sticky', bottom: '8px', display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
                <Text
                  style={{ pointerEvents: 'auto', padding: '3px 14px', borderRadius: 999, background: 'rgba(0,212,255,0.9)', color: '#081130', fontSize: '11px', fontWeight: 700 }}
                  onClick={() => { stickRef.current = true; const el = roomRef.current; if (el !== null) el.scrollTop = el.scrollHeight; setNewBelow(0) }}
                >
                  ↓ {String(newBelow)} 条新消息
                </Text>
              </View>
            )}
        </View>
        {previewImg !== null && (
          <View style={{ position: 'fixed', left: 0, right: 0, top: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 99 }} onClick={() => setPreviewImg(null)}>
            <Image src={previewImg} mode='aspectFit' style={{ width: '90vw', maxHeight: '75vh' }} />
          </View>
        )}
        {emojiPanelFor !== null && (
          <View style={{ position: 'fixed', left: 0, right: 0, bottom: 0, background: 'rgba(8,17,38,0.97)', borderTop: '1px solid rgba(139,155,180,0.25)', zIndex: 98, padding: '10px', maxHeight: '45vh', overflowY: 'auto' }}>
            <View style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '6px', alignItems: 'center' }}>
              <Text className="mp-muted" style={{ fontSize: '11px' }}>高频</Text>
              {hotEmojis.length > 0 ? hotEmojis.map((h) => (
                <Text
                  key={h.emoji}
                  style={{ fontSize: '18px', padding: '0 4px' }}
                  onClick={() => {
                    const mm = msgs.find((x) => x.id === emojiPanelFor)
                    if (mm !== undefined) react(mm, h.emoji)
                    setEmojiPanelFor(null)
                  }}
                >
                  {h.emoji}<Text style={{ fontSize: '9px', color: '#8b9bb4' }}> {String(h.count)}</Text>
                </Text>
              )) : <Text className="mp-muted" style={{ fontSize: '11px' }}>暂无统计</Text>}
            </View>
            <View style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '6px', alignItems: 'center' }}>
              {EMOJI_GROUPS.map((g, gi) => (
                <Text
                  key={g.name}
                  style={{ padding: '2px 8px', borderRadius: 999, fontSize: '11px', color: emojiTab === gi ? '#00d4ff' : '#8b9bb4', border: emojiTab === gi ? '1px solid #00d4ff' : '1px solid rgba(139,155,180,0.3)' }}
                  onClick={() => setEmojiTab(gi)}
                >
                  {g.icon} {g.name}
                </Text>
              ))}
              <Text className="mp-muted" style={{ marginLeft: 'auto', fontSize: '11px' }} onClick={() => setEmojiPanelFor(null)}>收起</Text>
            </View>
            <View style={{ display: 'flex', flexWrap: 'wrap' }}>
              {(EMOJI_GROUPS[emojiTab] ?? EMOJI_GROUPS[0]).emojis.map((e) => (
                <Text
                  key={e}
                  style={{ fontSize: '22px', padding: '3px 0', width: '11.11%', textAlign: 'center' }}
                  onClick={() => {
                    const mm = msgs.find((x) => x.id === emojiPanelFor)
                    if (mm !== undefined) react(mm, e)
                    setEmojiPanelFor(null)
                  }}
                >
                  {e}
                </Text>
              ))}
            </View>
            <Text className="mp-muted" style={{ fontSize: '10px', marginTop: '4px' }}>同一表情再点一次=取消回应;单条消息至多 8 种回应</Text>
          </View>
        )}
        {replyTo !== null && (
          <View style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 8px', borderRadius: 8, background: 'rgba(0,212,255,0.08)', marginBottom: '4px' }}>
            <Text style={{ flex: 1, fontSize: '11px', color: '#00d4ff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>↩ {replyTo.senderName}:{replyTo.content}</Text>
            <Text style={{ color: '#8b9bb4', fontSize: '12px' }} onClick={() => setReplyTo(null)}>×</Text>
          </View>
        )}
        <View style={{ display: 'flex', gap: '6px', paddingTop: '8px', borderTop: '1px solid rgba(139,155,180,0.15)', alignItems: 'center' }}>
          <Button className="mp-btn" style={{ flex: '0 0 auto', padding: '2px 8px' }} onClick={() => { pickImage() }}>图</Button>
          <input
            value={draft}
            onInput={(e) => setDraft((e as unknown as { detail: { value: string } }).detail.value)}
            placeholder="输入消息…"
            style={{ flex: 1, height: '32px', borderRadius: 8, border: '1px solid rgba(139,155,180,0.3)', background: 'transparent', color: '#e0f0ff', padding: '0 8px', fontSize: '13px' }}
          />
          <Button className="mp-btn" style={{ flex: '0 0 auto' }} disabled={busy || (draft.trim() === '' && pendingImages.length === 0)} onClick={() => { send() }}>发送</Button>
        </View>
        {pendingImages.length > 0 && (
          <View style={{ display: 'flex', gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>
            {pendingImages.map((img, i) => (
              <Image key={i} src={img} mode='aspectFill' style={{ width: '48px', height: '48px', borderRadius: 6 }} onClick={() => setPendingImages((s) => s.filter((_, j) => j !== i))} />
            ))}
          </View>
        )}
        {msg_ !== '' && <Text className="mp-warn">{msg_}</Text>}
      </View>
    )
  }

  return (
    <View className="mp-page">
      <View className="mp-card">
        <Text className="mp-title">沟通</Text>
        <Text className="mp-muted">店群全员可见;组别群=本组销售经理</Text>
        {msg_ !== '' && <Text className="mp-warn">{msg_}</Text>}
      </View>
      {groups.map((g) => {
        const read = readMap()[String(g.id)] ?? 0
        const unread = g.msgCount - read
        return (
          <View key={g.id} className="mp-card" style={{ display: 'flex', alignItems: 'center', gap: '10px' }} onClick={() => { openRoom(g) }}>
            <View style={{ width: '40px', height: '40px', borderRadius: 999, background: 'rgba(0,212,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00d4ff', fontWeight: 700, flexShrink: 0 }}>
              {g.name.slice(0, 1)}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: '13px', fontWeight: 600, color: '#e0f0ff' }}>{g.name}</Text>
              <Text className="mp-muted" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {g.lastPreview !== '' ? g.lastPreview : '暂无消息'}
              </Text>
            </View>
            <View style={{ position: 'relative', flexShrink: 0 }}>
              {unread > 0 && (
                <View style={{ position: 'absolute', top: -8, right: -6, minWidth: 16, height: 16, borderRadius: 999, background: '#ff3366', color: '#fff', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px' }}>
                  {unread > 99 ? '99+' : String(unread)}
                </View>
              )}
              <Text className="mp-muted" style={{ fontSize: '10px' }}>{g.kind === 'STORE' ? '店群' : '组别'}{g.memberCount !== undefined ? ' · ' + String(g.memberCount) + ' 人' : ''}</Text>
            </View>
          </View>
        )
      })}
      {groups.length === 0 && (
        <View className="mp-card">
          <Text className="mp-muted">暂无群组(由管理职 VP/总监建群后可见)</Text>
        </View>
      )}
    </View>
  )
}
