/**
 * @file: dmusic-resources-query.test.ts
 * @description: D-Music 资源查询工具深测 — 随机头像/照片、按情感/专辑检索、关键词搜索
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[dmusic],[coverage]
 */
import { describe, expect, it } from 'vitest'
import {
  DMUSIC_LOGOS,
  DMUSIC_PHOTOS,
  MUSIC_LIBRARY,
  getRandomLogo,
  getRandomPhoto,
  getTracksByAlbum,
  getTracksByEmotion,
  searchTracks,
} from './dmusic-resources'

describe('dmusic-resources 查询工具', () => {
  it('getRandomLogo 始终落在资源池内', () => {
    for (let i = 0; i < 20; i++) {
      expect(DMUSIC_LOGOS).toContain(getRandomLogo())
    }
    expect(getRandomLogo()).toMatch(/^\/D-Music\//)
  })

  it('getRandomPhoto 始终落在资源池内', () => {
    for (let i = 0; i < 20; i++) {
      expect(DMUSIC_PHOTOS).toContain(getRandomPhoto())
    }
  })

  it('getTracksByEmotion 过滤同情感曲目', () => {
    const sad = getTracksByEmotion('sad')
    expect(sad.length).toBeGreaterThan(0)
    for (const t of sad) expect(t.emotion).toBe('sad')
    // 资源库内未出现的情感返回空集（不是抛错）
    expect(Array.isArray(getTracksByEmotion('love'))).toBe(true)
  })

  it('getTracksByAlbum 过滤同专辑曲目', () => {
    const album = MUSIC_LIBRARY[0].album
    const tracks = getTracksByAlbum(album)
    expect(tracks.length).toBeGreaterThan(0)
    for (const t of tracks) expect(t.album).toBe(album)
    expect(getTracksByAlbum('__nope__')).toEqual([])
  })

  it('searchTracks 大小写不敏感，命中标题/歌手/专辑/流派', () => {
    const sample = MUSIC_LIBRARY[0]
    expect(searchTracks(sample.title).length).toBeGreaterThan(0)
    expect(searchTracks(sample.artist.toUpperCase()).length).toBeGreaterThan(0)
    expect(searchTracks(sample.album.toLowerCase()).length).toBeGreaterThan(0)
    expect(searchTracks(sample.genre).length).toBeGreaterThan(0)
  })

  it('searchTracks 空查询返回全库、未命中返回空', () => {
    expect(searchTracks('')).toHaveLength(MUSIC_LIBRARY.length)
    expect(searchTracks('__definitely-not-a-track__')).toEqual([])
  })
})
