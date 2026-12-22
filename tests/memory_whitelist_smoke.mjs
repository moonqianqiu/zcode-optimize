// 冒烟：验证记忆白名单主进程 IPC 的读取、保存、去重与项目标记。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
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
const autoProject = path.join(home, ".zcode", "workspace", "auto-project");
mkdirSync(autoProject, { recursive: true });
const memoryDir = path.join(
  zcodeDir,
  "cli",
  "memories",
  "projects",
  `alpha-${createHash("sha256").update(projectA.toLowerCase()).digest("hex").slice(0, 16)}`,
  "memory"
);
mkdirSync(memoryDir, { recursive: true });

const indexFile = path.join(zcodeDir, "v2", "tasks-index.sqlite");
const db = new DatabaseSync(indexFile);
db.exec("create table projects (project_id text, name text, deleted integer)");
db.exec("create table project_roots (project_id text, root_path text)");
const insertProject = db.prepare("insert into projects values (?, ?, 0)");
const insertRoot = db.prepare("insert into project_roots values (?, ?)");
insertProject.run("a", "Alpha 项目");
insertRoot.run("a", projectA);
insertProject.run("b", "Beta 项目");
insertRoot.run("b", projectB);
insertProject.run("auto", "自动项目");
insertRoot.run("auto", autoProject);
db.close();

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
  [projectA, projectB, autoProject].sort(),
  "ZCode 项目库优先，自动 workspace 项目保留，纯临时路径过滤"
);
assert.equal(
  initial.data.projects.find((p) => p.path === projectA).label,
  "Alpha 项目",
  "项目名来自 projects.name，而不是目录名"
);
assert.equal(
  initial.data.projects.find((p) => p.path === autoProject).label,
  "自动项目",
  "没有源文件夹的自动目录仍是项目"
);
assert.equal(
  initial.data.projects.some((p) => p.path === ephemeral),
  false,
  "不在项目库里的 workspace 临时路径被过滤"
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
