import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 测试态源码解析器(2026-11-29 CI 修复配套,与 app-web-full 同款):
 * dist 形制(#28 tsup)下,vi.mock 以包子路径注册而 dist 产物内部相对导入,
 * mock 按 resolved id 拦截两 id 不一致 → mock 失效。
 * 把 @yyc3-deepstack/{ide,core,store,ui}/<sub> 解析到包 src 真实文件
 * (大小写+连字符不敏感定位),import 与 mock 落同一 id;定位失败落回 dist。
 * 仅测试态生效,生产构建仍走 dist exports。
 */
const SRC_ROOTS: Record<string, string> = {
  ide: "../../packages/ide/src",
  core: "../../packages/core/src",
  store: "../../packages/store/src",
  ui: "../../packages/ui/src",
};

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
      return i === segs.length - 1 ? hit : null;
    }
    cur = hit;
  }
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
      return locateCaseInsensitive(path.join(path.resolve(__dirname, SRC_ROOTS[m[1]]), m[2]));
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

    // 使用 jsdom 作为默认环境（React 组件测试需要 DOM）
    environment: "jsdom",

    // jsdom 组件测试的 setup 文件
    setupFiles: ["src/app/__tests__/setup.ts"],

    // 覆盖率配置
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
        "src/app/lib/xss-protection.ts",
      ],
      // 2026-12-12 补门禁（原仅 reportOnFailure，exit=0 不代表达标）：
      // CD 覆盖率战役实测 89.65 行 / 88.61 语句 / 85.85 函数 / 80.10 分支，与 classic 同口径
      thresholds: {
        lines: 80,
        functions: 70,
        branches: 80,
        statements: 80,
      },
      reportOnFailure: true,
    },
  },
});
