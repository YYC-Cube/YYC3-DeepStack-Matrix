import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 测试态源码解析器(2026-11-29 CI 修复配套):
 * dist 形制(#28 tsup)下,vi.mock 以包子路径注册,而 dist 产物内部是相对导入 ——
 * mock 按 resolved id 拦截,两条 id 不一致 → mock 失效,18 个测试文件失真失败。
 * 本插件把 @yyc3-deepstack/{ide,core,store,ui}/<sub> 统一解析到包 src 真实文件
 * (大小写+连字符不敏感定位:kebab 子路径 ↔ PascalCase/kebab 源文件名),
 * import 与 mock 落到同一 id,mock 恢复拦截;定位失败落回默认解析(dist)。
 * 仅测试态生效,生产构建仍走 dist exports。
 */
const SRC_ROOTS: Record<string, string> = {
  ide: "../../packages/ide/src",
  core: "../../packages/core/src",
  store: "../../packages/store/src",
  ui: "../../packages/ui/src",
};

/** 裸包名(无子路径)的根出口:对齐各包 exports "." 的语义(ide 根出口=IDEPanel,余为 index) */
const ROOT_ENTRY: Record<string, string> = {
  ide: "IDEPanel",
  core: "index",
  store: "index",
  ui: "index",
};

const norm = (s: string): string => s.toLowerCase().replace(/-/g, "");

function locateCaseInsensitive(absNoExt: string): string | null {
  let cur = path.resolve(absNoExt, "..");
  const segs = absNoExt.split(path.sep);
  const startIdx = cur.split(path.sep).length;
  for (let i = startIdx; i < segs.length; i++) {
    const want = norm(segs[i]);
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return null;
    }
    let hit: string | null = null;
    for (const e of entries) {
      const nameBase = e.isDirectory()
        ? e.name
        : e.name.replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/i, "");
      if (norm(nameBase) === want) {
        hit = path.join(cur, e.name);
        break;
      }
    }
    if (!hit) return null;
    let st: fs.Stats;
    try {
      st = fs.statSync(hit);
    } catch {
      return null;
    }
    if (st.isFile()) {
      return i === segs.length - 1 ? hit : null; // 文件后还跟子路径 → 非法,落回默认
    }
    cur = hit;
  }
  // 末段是目录:试扩展名与 index
  for (const ext of ["", ".ts", ".tsx", ".js", "/index.ts", "/index.tsx"]) {
    const cand = cur + ext;
    try {
      if (fs.statSync(cand).isFile()) return cand;
    } catch {
      /* 试下一个 */
    }
  }
  return null;
}

function deepstackTestSrcPlugin(): Plugin {
  return {
    name: "deepstack-test-src-resolver",
    enforce: "pre",
    resolveId(source) {
      const bare = source.match(/^@yyc3-deepstack\/(ide|core|store|ui)$/);
      if (bare && SRC_ROOTS[bare[1]]) {
        return locateCaseInsensitive(
          path.join(path.resolve(__dirname, SRC_ROOTS[bare[1]]), ROOT_ENTRY[bare[1]]),
        );
      }
      const m = source.match(/^@yyc3-deepstack\/(ide|core|store|ui)\/(.+)$/);
      if (!m || !SRC_ROOTS[m[1]]) return null;
      const base = path.resolve(__dirname, SRC_ROOTS[m[1]]);
      return locateCaseInsensitive(path.join(base, m[2]));
    },
  };
}

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  plugins: [deepstackTestSrcPlugin()],
  test: {
    globals: false,
    include: ["src/app/__tests__/**/*.test.{ts,tsx}"],
    testTimeout: 10000,

    environment: "jsdom",

    setupFiles: ["src/app/__tests__/setup.ts"],

    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary", "lcov", "json-summary"],
      reportsDirectory: "./coverage",
      include: [
        "src/app/lib/**/*.ts",
        "src/app/hooks/**/*.ts",
        "src/app/components/**/*.tsx",
        "src/app/types/**/*.ts",
      ],
      exclude: [
        "src/app/components/ui/**",
        "src/app/components/figma/**",
        "src/app/docs/**",
        "src/app/__tests__/**",
      ],
      thresholds: {
        lines: 80,
        functions: 70,
        branches: 80,
        statements: 80,
      },
    },
  },
});
