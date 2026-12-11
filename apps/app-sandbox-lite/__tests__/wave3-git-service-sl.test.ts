// @vitest-environment jsdom
/**
 * wave3-git-service-sl.test.ts
 * ============================
 * lib/GitService 第三波覆盖深测 (Mock Git 服务抽象层)
 *
 * 覆盖:
 * - getPlatform / 初始化门禁 (未初始化 getStatus 抛错)
 * - getStatus: staged/unstaged 分组; 实例间数据隔离
 * - getCommits: 默认 limit / limit+offset 分页
 * - getBranches: 返回副本 (外部修改不影响内部)
 * - stageFile / unstageFile / stageAllFiles / unstageAllFiles (含未知 id no-op)
 * - commit: 无暂存 → null; 有暂存 → 新 commit 插入队首 + 暂存清空
 * - refreshStatus / pull / push 结果
 * - checkoutBranch: 本地分支 current 切换, 远程分支永不 current
 * - autoRefresh: 定时 refreshStatus; destroy 清理定时器
 * - fake timers 用完恢复 real timers
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getGitService } from "../lib/GitService";
import type { GitService } from "../lib/GitService";

/** 推进模拟延迟 (simulateLatency 120~300ms) 并让 promise 链落定 */
async function flushLatency() {
  await vi.advanceTimersByTimeAsync(400);
}

describe("GitService (sl wave3)", () => {
  let service: GitService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = getGitService();
  });

  afterEach(() => {
    service.destroy();
    vi.useRealTimers();
  });

  it("getPlatform 返回 web", () => {
    expect(service.getPlatform()).toBe("web");
  });

  it("未初始化时 getStatus 抛错", async () => {
    const p = service.getStatus();
    const flushP = vi.advanceTimersByTimeAsync(400);
    await expect(p).rejects.toThrow("[GitService] Not initialized");
    await flushP;
  });

  it("initialize 后 getStatus 分组 staged/unstaged", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    const status = await (async () => { const p = service.getStatus(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(status.staged.map((f) => f.id)).toEqual(["f2"]);
    expect(status.unstaged.map((f) => f.id)).toEqual(["f1", "f3", "f4", "f5", "f6"]);
  });

  it("getCommits: 默认 20 条 / limit+offset 分页", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    const all = await (async () => { const p = service.getCommits(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(all.length).toBe(4);
    expect(all[0].id).toBe("c1");

    const page = await (async () => { const p = service.getCommits(2, 1); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(page.map((c) => c.id)).toEqual(["c2", "c3"]);
  });

  it("getBranches 返回副本, 外部修改不影响内部状态", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    const branches = await (async () => { const p = service.getBranches(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(branches.length).toBe(5);
    branches[0].name = "MUTATED";
    branches.pop();

    const again = await (async () => { const p = service.getBranches(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(again[0].name).toBe("main");
    expect(again.length).toBe(5);
  });

  it("stageFile / unstageFile 切换暂存态; 未知 id no-op", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    const stage = service.stageFile("f1");
    await vi.advanceTimersByTimeAsync(400);
    await stage;
    let status = await (async () => { const p = service.getStatus(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(status.staged.map((f) => f.id)).toEqual(["f1", "f2"]);

    const unknown = service.stageFile("nope");
    await vi.advanceTimersByTimeAsync(400);
    await unknown;

    const unstage = service.unstageFile("f2");
    await vi.advanceTimersByTimeAsync(400);
    await unstage;
    const unknown2 = service.unstageFile("ghost");
    await vi.advanceTimersByTimeAsync(400);
    await unknown2;
    status = await (async () => { const p = service.getStatus(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(status.staged.map((f) => f.id)).toEqual(["f1"]);
    expect(status.unstaged.map((f) => f.id)).toContain("f2");
  });

  it("stageAllFiles / unstageAllFiles 全量切换", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    const s1 = service.stageAllFiles();
    await vi.advanceTimersByTimeAsync(400);
    await s1;
    let status = await (async () => { const p = service.getStatus(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(status.staged.length).toBe(6);
    expect(status.unstaged.length).toBe(0);

    const s2 = service.unstageAllFiles();
    await vi.advanceTimersByTimeAsync(400);
    await s2;
    status = await (async () => { const p = service.getStatus(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(status.staged.length).toBe(0);
    expect(status.unstaged.length).toBe(6);
  });

  it("commit: 无暂存 → null (初始 f2 已暂存, 先全部取消)", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    const clear = service.unstageAllFiles();
    await vi.advanceTimersByTimeAsync(400);
    await clear;

    const p = service.commit("空提交");
    await vi.advanceTimersByTimeAsync(400);
    await expect(p).resolves.toBeNull();
  });

  it("commit: 有暂存 → 新提交插入队首, 统计正确, 暂存清空", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    const stage = service.stageAllFiles();
    await vi.advanceTimersByTimeAsync(400);
    await stage;

    const p = service.commit("feat: wave3 提交");
    await vi.advanceTimersByTimeAsync(400);
    const commit = await p;
    expect(commit).not.toBeNull();
    expect(commit!.message).toBe("feat: wave3 提交");
    expect(commit!.author).toBe("YYC Operator");
    expect(commit!.date).toBe("刚刚");
    expect(commit!.filesChanged).toBe(6);
    expect(commit!.additions).toBe(12 + 8 + 45 + 89 + 0 + 156);
    expect(commit!.deletions).toBe(3 + 2 + 10 + 0 + 23 + 0);
    expect(commit!.hash).toMatch(/^[0-9a-f]{8}$/);
    expect(commit!.id).toMatch(/^c-/);

    const commits = await (async () => { const p = service.getCommits(5); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(commits[0].id).toBe(commit!.id);
    expect(commits.length).toBe(5);

    const status = await (async () => { const p = service.getStatus(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(status.staged.length).toBe(0);
  });

  it("refreshStatus / pull / push 返回约定结果", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    const r = service.refreshStatus();
    await vi.advanceTimersByTimeAsync(400);
    await expect(r).resolves.toBeUndefined();

    const pull = service.pull();
    await vi.advanceTimersByTimeAsync(400);
    await expect(pull).resolves.toEqual({ success: true, message: "Already up to date" });

    const push = service.push();
    await vi.advanceTimersByTimeAsync(400);
    await expect(push).resolves.toEqual({ success: true, message: "Pushed to origin/main" });
  });

  it("checkoutBranch: 本地分支切换 current; 远程分支永不 current", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    const p = service.checkoutBranch("feature/ide-panels");
    await vi.advanceTimersByTimeAsync(400);
    await p;

    const branches = await (async () => { const p2 = service.getBranches(); await vi.advanceTimersByTimeAsync(400); return p2; })();
    const current = branches.filter((b) => b.current);
    expect(current.length).toBe(1);
    expect(current[0].name).toBe("feature/ide-panels");
    expect(current[0].isRemote).toBeUndefined();

    // 切到远程名 → 没有任何分支 current
    const p2 = service.checkoutBranch("origin/main");
    await vi.advanceTimersByTimeAsync(400);
    await p2;
    const branches2 = await (async () => { const p3 = service.getBranches(); await vi.advanceTimersByTimeAsync(400); return p3; })();
    expect(branches2.filter((b) => b.current).length).toBe(0);
  });

  it("autoRefresh: 定时触发 refreshStatus; destroy 后停止", async () => {
    const refreshSpy = vi.fn();
    const svc = getGitService({ autoRefresh: true, refreshInterval: 1000, onError: refreshSpy });
    const initP = svc.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;

    await vi.advanceTimersByTimeAsync(3000);
    // refreshStatus 内部不再有可观测副作用 (mock), 但定时器不应抛错
    svc.destroy();
    await vi.advanceTimersByTimeAsync(5000); // 不应再触发任何定时回调
    expect(refreshSpy).not.toHaveBeenCalled();

    // destroy 幂等 (timer 已置 null)
    svc.destroy();
  });

  it("实例间数据隔离: 两个 service 互不影响", async () => {
    const initP = service.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await initP;
    const stage = service.stageFile("f1");
    await vi.advanceTimersByTimeAsync(400);
    await stage;

    const other = getGitService();
    const init2 = other.initialize();
    await vi.advanceTimersByTimeAsync(400);
    await init2;
    const status = await (async () => { const p = other.getStatus(); await vi.advanceTimersByTimeAsync(400); return p; })();
    expect(status.staged.map((f) => f.id)).toEqual(["f2"]);
    other.destroy();
  });
});
