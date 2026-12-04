/**
 * @file: exports-contract.test.ts
 * @description: @yyc3/ai-family 导出契约基线 — package.json exports 每个目标文件必须存在（防断链）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [ai-family],[exports],[contract]
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf-8'),
) as { name: string; exports?: Record<string, string | Record<string, string>> };

function targets(): string[] {
  const out: string[] = [];
  for (const v of Object.values(pkg.exports ?? {})) {
    if (typeof v === 'string') out.push(v);
    else for (const s of Object.values(v)) if (typeof s === 'string') out.push(s);
  }
  return out;
}

describe(`${pkg.name} 导出契约`, () => {
  it('exports 非空', () => {
    expect(Object.keys(pkg.exports ?? {}).length).toBeGreaterThan(0);
  });

  it('每个导出目标文件在磁盘存在', () => {
    for (const t of targets()) {
      if (!t.startsWith('./')) continue;
      const abs = path.join(process.cwd(), t);
      expect(fs.existsSync(abs), `缺少导出目标: ${t}`).toBe(true);
    }
  });
});
