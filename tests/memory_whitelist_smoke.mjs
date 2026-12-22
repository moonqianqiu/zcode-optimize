// 冒烟：验证记忆白名单主进程 IPC 的读取、保存、去重与项目标记。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const patchPath = process.argv[2];
// 主进程 handler 会把项目路径 resolve 成绝对路径；这里同样归一化，允许传相对 HOME。
const home = path.resolve(process.argv[3]);
const patchCode = readFileSync(patchPath, "utf8").trim().replace(/,$/, "");

process.env.USERPROFILE = home;
process.env.HOME = home;

const handlers = {};
const ipc = { handle(name, fn) { handlers[name] = fn; } };
new Function("ipc", patchCode)(ipc);

const GET = "zcode:memory:get-whitelist";
const SET = "zcode:memory:set-whitelist";
assert.equal(typeof handlers[GET], "function", "get handler registered");
assert.equal(typeof handlers[SET], "function", "set handler registered");

const zcodeDir = path.join(home, ".zcode");
mkdirSync(path.join(zcodeDir, "v2"), { recursive: true });
mkdirSync(path.join(zcodeDir, "cli"), { recursive: true });

const projectA = path.join(home, "work", "alpha");
const projectB = path.join(home, "work", "beta");
const ephemeral = path.join(home, ".zcode", "workspace", "temp-session");
const memoryDir = path.join(
  zcodeDir,
  "cli",
  "memories",
  "projects",
  `alpha-${createHash("sha256").update(projectA.toLowerCase()).digest("hex").slice(0, 16)}`,
  "memory"
);
mkdirSync(memoryDir, { recursive: true });
const setting = {
  memoryEnabled: true,
  recentProjects: [ephemeral, projectA, projectB],
  lastWorkspaceSession: [
    { kind: "local", workspacePath: projectA, workspacePurpose: "project" },
  ],
};
writeFileSync(path.join(zcodeDir, "v2", "setting.json"), JSON.stringify(setting), "utf8");

const initial = await handlers[GET]();
assert.equal(initial.success, true);
assert.equal(initial.data.memoryEnabled, true);
assert.equal(initial.data.whitelistEnabled, false);
assert.deepEqual(
  initial.data.projects.map((p) => p.path).sort(),
  [projectA, projectB].sort(),
  "recent projects are listed once"
);
assert.equal(
  initial.data.projects.find((p) => p.path === projectA).selected,
  true,
  "projects with existing memory default selected"
);
assert.equal(
  initial.data.projects.find((p) => p.path === projectB).selected,
  false,
  "projects without memory default unselected"
);

const saved = await handlers[SET](null, {
  enabled: true,
  projects: [projectA, projectA, projectB],
});
assert.equal(saved.success, true);
assert.deepEqual(saved.data.projects, [projectA, projectB], "paths deduplicated");
assert.equal(saved.data.initialized, true);

const file = path.join(zcodeDir, "cli", "memory-whitelist.json");
const state = JSON.parse(readFileSync(file, "utf8"));
assert.equal(state.enabled, true);
assert.deepEqual(state.projects, [projectA, projectB]);

const after = await handlers[GET]();
assert.equal(after.data.whitelistEnabled, true);
assert.equal(after.data.projects.find((p) => p.path === projectA).selected, true);

const cleared = await handlers[SET](null, { enabled: false, projects: [] });
assert.equal(cleared.success, true);
assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).projects, []);

console.log("memory whitelist ipc smoke ok");
