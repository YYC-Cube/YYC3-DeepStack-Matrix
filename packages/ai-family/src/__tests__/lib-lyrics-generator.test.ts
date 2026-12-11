/**
 * @file: lib-lyrics-generator.test.ts
 * @description: LyricsGenerator 单元测试 — 风格/主题模板/结构生成/历史/成员影响
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[lyrics]
 */
import { describe, expect, it } from 'vitest';
import lyricsGenerator, { default as defaultGenerator } from '../lib/LyricsGenerator';
import type { LyricsStyle } from '../lib/LyricsGenerator';

describe('LyricsGenerator', () => {
  it('generate：pop+love 结构按模板生成（verse/chorus 交替 + bridge）', () => {
    const lyrics = lyricsGenerator.generate({
      style: 'pop',
      theme: 'love',
      language: 'zh-CN',
      includeBridge: true,
    });

    expect(lyrics.id).toMatch(/^lyrics-/);
    expect(lyrics.style).toBe('pop');
    expect(lyrics.theme).toBe('love');
    expect(lyrics.emotion).toBe('happy'); // love 主题第一个情绪
    expect(lyrics.title).toBeTruthy();
    expect(lyrics.metadata.member).toBe('creative');
    expect(lyrics.metadata.confidence).toBe(0.85);
    expect(lyrics.metadata.wordCount).toBeGreaterThan(0);
    expect(lyrics.metadata.lineCount).toBe(lyrics.sections.reduce((s, x) => s + x.lines.length, 0));

    const types = lyrics.sections.map((s) => s.type);
    expect(types[0]).toBe('verse');
    expect(types).toContain('chorus');
    expect(types).toContain('bridge');
  });

  it('generate：includeBridge=false 跳过 bridge；emotion 显式覆盖主题默认', () => {
    const lyrics = lyricsGenerator.generate({ style: 'folk', theme: 'nature', emotion: 'sad', includeBridge: false });
    expect(lyrics.emotion).toBe('sad'); // 显式 emotion 优先
    expect(lyrics.sections.some((s) => s.type === 'bridge')).toBe(false);
    // folk 结构无 intro/outro
    expect(lyrics.sections.some((s) => s.type === 'intro')).toBe(false);
    expect(lyrics.sections.some((s) => s.type === 'outro')).toBe(false);
  });

  it('generate：verse/chorus 编号递增', () => {
    const lyrics = lyricsGenerator.generate({ style: 'rock', theme: 'dream' });
    const verses = lyrics.sections.filter((s) => s.type === 'verse');
    const choruses = lyrics.sections.filter((s) => s.type === 'chorus');
    expect(verses.map((s) => s.number)).toEqual([1, 2]);
    expect(choruses.map((s) => s.number)).toEqual([1, 2, 3]);
    // rock 结构含 intro/outro
    expect(lyrics.sections[0]!.type).toBe('intro');
    expect(lyrics.sections[lyrics.sections.length - 1]!.type).toBe('outro');
  });

  it('getStyles / getThemes 返回全量模板元数据', () => {
    const styles = lyricsGenerator.getStyles();
    const themes = lyricsGenerator.getThemes();
    expect(styles).toHaveLength(8);
    expect(themes).toHaveLength(10);
    expect(styles.map((s) => s.id)).toContain('pop' as LyricsStyle);
    expect(styles.find((s) => s.id === 'ballad')!.name).toBe('抒情');
    expect(themes.find((t) => t.id === 'celebration')!.name).toBe('庆祝');
  });

  it('getHistory：追加生成记录且上限 50', () => {
    const before = lyricsGenerator.getHistory().length;
    const lyrics = lyricsGenerator.generate({ style: 'jazz', theme: 'city' });
    const history = lyricsGenerator.getHistory();
    expect(history.length).toBe(before + 1);
    expect(history[history.length - 1]!.id).toBe(lyrics.id);

    for (let i = 0; i < 55; i++) {
      lyricsGenerator.generate({ style: 'rap', theme: 'hope' });
    }
    expect(lyricsGenerator.getHistory()).toHaveLength(50);
  });

  it('generateWithMemberInfluence：未知成员回退默认词表', () => {
    const lyrics = lyricsGenerator.generateWithMemberInfluence({ style: 'pop', theme: 'friendship' }, 'ghost-member');
    expect(lyrics.metadata.member).toBe('ghost-member');
    expect(lyrics.sections.length).toBeGreaterThan(0);

    const known = lyricsGenerator.generateWithMemberInfluence({ style: 'pop', theme: 'friendship' }, 'navigator');
    expect(known.metadata.member).toBe('navigator');
  });

  it('默认导出与具名导出同一实例', () => {
    expect(defaultGenerator).toBe(lyricsGenerator);
  });
});
