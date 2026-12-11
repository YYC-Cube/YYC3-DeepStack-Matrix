import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 测试态源码解析器(2026-11-29 CI 修复配套,与 app-web-full 同款):
 * dist 形制(#28 tsup)下,vi.mock 以包子路径注册而 dist 产物内部相对导入,
 * mock 按 resolved id 拦截两 id 不一致 → mock 失效(rf002 等)。
 * 把 @yyc3-deepstack/{core,store,ui,ide}/<sub> 解析到包 src 真实文件
 * (大小写+连字符不敏感定位),import 与 mock 落同一 id;定位失败落回 dist。
 * 说明: 插件用普通对象不引 vite Plugin 类型,规避 vite 6 与 vitest 内部
 * vite 5 的 Plugin 类型冲突(见下方原始注释)。
 */
const SRC_ROOTS: Record<string, string> = {
  core: "../../packages/core/src",
  store: "../../packages/store/src",
  ui: "../../packages/ui/src",
  ide: "../../packages/ide/src",
};

const ROOT_ENTRY: Record<string, string> = {
  core: "index",
  store: "index",
  ui: "index",
  ide: "IDEPanel",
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

const deepstackTestSrcPlugin = {
  name: "deepstack-test-src-resolver",
  enforce: "pre" as const,
  resolveId(source: string): string | null {
    const bare = source.match(/^@yyc3-deepstack\/(ide|core|store|ui)$/);
    if (bare && SRC_ROOTS[bare[1]]) {
      return locateCaseInsensitive(
        path.join(path.resolve(__dirname, SRC_ROOTS[bare[1]]), ROOT_ENTRY[bare[1]]),
      );
    }
    const m = source.match(/^@yyc3-deepstack\/(ide|core|store|ui)\/(.+)$/);
    if (!m || !SRC_ROOTS[m[1]]) return null;
    return locateCaseInsensitive(
      path.join(path.resolve(__dirname, SRC_ROOTS[m[1]]), m[2]),
    );
  },
};

// Vitest 独立配置
// 说明: 单元测试仅需 jsdom 环境，无需 React/Tailwind 插件，
//       避免 vite 6 与 vitest 内部 vite 5 的 Plugin 类型冲突。
// 参考: https://vitest.dev/config/
export default defineConfig({
  plugins: [deepstackTestSrcPlugin],
  test: {
    environment: "jsdom",
    setupFiles: ["./__tests__/setup.ts"],
    include: ["__tests__/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["__tests__/e2e/**", "node_modules", "dist"],
    css: false,
    coverage: {
      // 棘轮基线，达标 85 后上调
      // 2026-12-12 wave3 收尾实测: lines 91.07 / statements 89.48 / branches 82.16 / functions 85.31
      // → 四项向下取整 0.5 设门禁, 防回退
      thresholds: {
        lines: 91,
        statements: 89,
        branches: 82,
        functions: 85,
      },
    },
  },
});
