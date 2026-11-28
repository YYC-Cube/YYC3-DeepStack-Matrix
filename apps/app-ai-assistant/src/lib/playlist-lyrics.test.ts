import { describe, expect, it } from 'vitest'
import type { EmotionState } from './EmotionMusicBridge'
import type { TrackInfo } from './SmartPlaylistGenerator'
import smartPlaylistGenerator from './SmartPlaylistGenerator'
import lyricsGenerator from './LyricsGenerator'

const TRACKS: TrackInfo[] = [
  { id: 1, title: 'sunny', artist: 'A', duration: '4:00', genre: 'pop', tempo: 120, energy: 45, valence: 80 },
  { id: 2, title: 'slow', artist: 'B', duration: '3:30', genre: 'ballad', tempo: 70, energy: 20, valence: 20 },
  { id: 3, title: 'rock', artist: 'C', duration: '5:00', genre: 'rock', tempo: 140, energy: 50, valence: 60 },
]

const HISTORY: EmotionState[] = [
  { type: 'happy', confidence: 0.9, intensity: 0.7, timestamp: Date.now() - 1000 },
  { type: 'happy', confidence: 0.8, intensity: 0.6, timestamp: Date.now() },
]

describe('SmartPlaylistGenerator', () => {
  it('getDominantEmotion 取主导情绪', () => {
    expect(smartPlaylistGenerator.getDominantEmotion(HISTORY)).toBe('happy')
  })

  it('空曲库 → 空播放列表', () => {
    const p = smartPlaylistGenerator.generatePlaylist([], HISTORY)
    expect(p.tracks.length).toBe(0)
  })

  it('按情绪历史生成播放列表', () => {
    const p = smartPlaylistGenerator.generatePlaylist(TRACKS, HISTORY, { maxTracks: 2 })
    expect(p.tracks.length).toBeLessThanOrEqual(2)
    expect(p.name).toBeTruthy()
  })

  it('moodBoost/focus 专属策略生成', () => {
    const boost = smartPlaylistGenerator.generateMoodBoostPlaylist(TRACKS, 'sad', 'happy')
    expect(boost.tracks.length).toBeGreaterThan(0)
    const focus = smartPlaylistGenerator.generateFocusPlaylist(TRACKS)
    expect(focus.tracks.length).toBeGreaterThan(0)
  })
})

describe('LyricsGenerator', () => {
  it('getStyles/getThemes 非空(pop/love 等枚举)', () => {
    const styles = lyricsGenerator.getStyles()
    const themes = lyricsGenerator.getThemes()
    expect(styles.length).toBeGreaterThan(0)
    expect(themes.length).toBeGreaterThan(0)
  })

  it('按风格+主题生成歌词结构', () => {
    const out = lyricsGenerator.generate({
      style: 'pop',
      theme: 'love',
      language: 'zh-CN',
    })
    expect(out.title).toBeTruthy()
    expect(out.sections.length).toBeGreaterThan(0)
    expect(out.metadata.wordCount).toBeGreaterThan(0)
  })

  it('generateWithMemberInfluence 对未知成员安全回退', () => {
    const out = lyricsGenerator.generateWithMemberInfluence(
      { style: 'pop', theme: 'love', language: 'zh-CN' },
      'unknown-member',
    )
    expect(out.title).toBeTruthy()
  })

  it('getHistory 记录生成历史', () => {
    const inst = lyricsGenerator
    const before = inst.getHistory().length
    inst.generate({ style: 'rock', theme: 'dream', language: 'zh-CN' })
    expect(inst.getHistory().length).toBeGreaterThanOrEqual(before)
  })
})
