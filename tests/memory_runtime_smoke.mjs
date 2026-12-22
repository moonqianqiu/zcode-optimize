// 冒烟：验证注入到 zcode.cjs 的运行时白名单函数（路径匹配、临时对话、关闭模式）。
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const helperPath = process.argv[2];
const home = process.argv[3];
process.env.USERPROFILE = home;
process.env.HOME = home;

const helperCode = readFileSync(helperPath, "utf8");
const requireFromHere = createRequire(import.meta.url);
const allows = new Function("require", helperCode + "\nreturn __zcodeMemoryWhitelistAllows;")(requireFromHere);

const cliDir = path.join(home, ".zcode", "cli");
mkdirSync(cliDir, { recursive: true });
const stateFile = path.join(cliDir, "memory-whitelist.json");
const project = path.join(home, "work", "alpha");

assert.equal(allows(project), true, "missing state falls back to normal behavior");

writeFileSync(stateFile, JSON.stringify({ version: 1, enabled: false, projects: [project] }), "utf8");
assert.equal(allows(path.join(home, "work", "other")), true, "disabled whitelist allows all");

writeFileSync(stateFile, "{broken", "utf8");
assert.equal(allows(project), false, "malformed whitelist fails closed");

writeFileSync(stateFile, JSON.stringify({ version: 1, enabled: true, projects: [project] }), "utf8");
assert.equal(allows(project), true, "exact project allowed");
assert.equal(allows(path.join(project, "src")), true, "project subdirectory allowed");
assert.equal(allows(path.join(home, "work", "other")), false, "other project blocked");
assert.equal(allows(""), false, "temporary conversation without workspace blocked");
assert.equal(allows("   "), false, "blank workspace blocked");

writeFileSync(
  stateFile,
  JSON.stringify({ version: 1, enabled: true, projects: [project.toUpperCase()] }),
  "utf8"
);
assert.equal(allows(project), true, "path matching is case-insensitive");

console.log("memory whitelist runtime smoke ok");
