import { describe, expect, it } from 'vitest'
import {
  captureError,
  clearErrorLog,
  detectErrorCode,
  getErrorLog,
  getErrorStats,
} from './error-handler'
import { ALBUMS, DMUSIC_LOGOS, DMUSIC_PHOTOS, DMUSIC_VIDEOS, MUSIC_LIBRARY } from './dmusic-resources'
import { isGhostMode, supabase } from './supabaseClient'
import { getCanvasPerf, setCanvasPerf } from './canvasPerfRegistry'

describe('error-handler', () => {
  it('detectErrorCode:网络类超时→NETWORK_TIMEOUT(显式分类)', () => {
    expect(detectErrorCode(new Error('request timeout'), 'NETWORK')).toBe('NETWORK_TIMEOUT')
  })

  it('detectErrorCode:非网络错误无强分类时返回可用码', () => {
    const code = detectErrorCode(new Error('随便什么'))
    expect(typeof code).toBe('string')
  })

  it('captureError 记录并可读取/清理', () => {
    clearErrorLog()
    captureError(new Error('boom'), { userAction: '重试' })
    expect(getErrorLog().length).toBeGreaterThan(0)
    const stats = getErrorStats()
    expect(stats).toBeTruthy()
    clearErrorLog()
    expect(getErrorLog().length).toBe(0)
  })
})

describe('dmusic-resources(音乐资源数据源)', () => {
  it('曲库非空且字段完整', () => {
    expect(MUSIC_LIBRARY.length).toBeGreaterThan(0)
    for (const t of MUSIC_LIBRARY.slice(0, 5)) {
      expect(t.title).toBeTruthy()
      expect(t.artist).toBeTruthy()
    }
  })

  it('专辑/图集/视频资源就位(自包含 public 资源链)', () => {
    expect(ALBUMS.length).toBeGreaterThan(0)
    expect(DMUSIC_LOGOS.length).toBeGreaterThan(0)
    expect(DMUSIC_PHOTOS.length).toBeGreaterThan(0)
    expect(DMUSIC_VIDEOS.length).toBeGreaterThan(0)
  })
})

describe('canvasPerfRegistry', () => {
  it('set/get 画布性能数据', () => {
    setCanvasPerf({ canvasFps: 60, rippleCount: 2 })
    expect(getCanvasPerf().canvasFps).toBe(60)
    expect(getCanvasPerf().rippleCount).toBe(2)
  })
})

describe('supabaseClient shim', () => {
  it('ghost 模式恒真', () => {
    expect(isGhostMode()).toBe(true)
  })

  it('signInWithPassword 本地放行(shim 语义)', async () => {
    const r = await supabase.auth.signInWithPassword({ email: 'a@b.c', password: 'x' })
    expect(r.error).toBeNull()
    expect(r.data.user).toBeTruthy()
  })
})
