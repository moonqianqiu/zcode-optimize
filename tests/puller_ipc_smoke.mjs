// 冒烟：在假主进程 ipc 上执行注入的 main 补丁，验证配置读写的锁、重试与冲突语义。
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const patchPath = process.argv[2];
const home = process.argv[3];
const patchCode = readFileSync(patchPath, "utf8").trim().replace(/,$/, "");
process.env.USERPROFILE = home;
process.env.HOME = home;

const handlers = {};
const ipc = { handle(name, fn) { handlers[name] = fn; } };
// patch 是 `(()=>{ ... })(),` 形式，传入假 ipc 执行以收集 handler
new Function("ipc", patchCode)(ipc);

const READ = "zcode:puller:read-provider-config";
const WRITE = "zcode:puller:write-provider-config";
assert.equal(typeof handlers[READ], "function", "read handler registered");
assert.equal(typeof handlers[WRITE], "function", "write handler registered");

const dir = path.join(home, ".zcode", "v2");
const file = path.join(dir, "provider_config.json");
mkdirSync(dir, { recursive: true });
const cfg = {
  schemaVersion: 1,
  config: {
    providerOrder: ["p1"],
    providerConfigRules: { providerRules: [{ providerId: "p1", providerName: "Test", config: {} }] },
    modelConfigRules: { providerModelRules: [], manualProviderModelRules: [] },
  },
};
writeFileSync(file, JSON.stringify(cfg, null, 2), "utf8");

const r1 = await handlers[READ]();
assert.equal(r1.success, true);
assert.equal(r1.data.config.providerConfigRules.providerRules.length, 1);
assert.match(r1.revision, /^[0-9a-f]{40}$/, "read returns revision hash");

const next = structuredClone(r1.data);
next.config.providerConfigRules.providerRules[0].providerName = "Changed";
const w1 = await handlers[WRITE](null, { data: next, revision: r1.revision });
assert.equal(w1.success, true);
assert.match(w1.revision, /^[0-9a-f]{40}$/);
assert.equal(
  JSON.parse(readFileSync(file, "utf8")).config.providerConfigRules.providerRules[0].providerName,
  "Changed"
);
assert.ok(existsSync(file + ".puller.bak"), "previous config backed up");
assert.ok(!existsSync(file + ".puller.tmp"), "tmp cleaned after success");
assert.ok(!existsSync(file + ".lock"), "lock released after success");

// 旧 revision 写入必须返回冲突且不改动文件
const next2 = structuredClone(next);
next2.config.providerConfigRules.providerRules[0].providerName = "Conflict";
const w2 = await handlers[WRITE](null, { data: next2, revision: r1.revision });
assert.equal(w2.success, false);
assert.equal(w2.conflict, true);
assert.equal(
  JSON.parse(readFileSync(file, "utf8")).config.providerConfigRules.providerRules[0].providerName,
  "Changed"
);
assert.ok(!existsSync(file + ".lock"), "lock released after conflict");

// 旧版未带 revision 的载荷仍兼容
const w3 = await handlers[WRITE](null, next2);
assert.equal(w3.success, true);

// 过期锁（持有进程已不存在）应被回收
mkdirSync(file + ".lock");
writeFileSync(
  path.join(file + ".lock", "owner-dead.json"),
  JSON.stringify({ pid: 999999, createdAt: Date.now() - 40000, token: "dead" }),
  "utf8"
);
const w4 = await handlers[WRITE](null, next2);
assert.equal(w4.success, true);
assert.ok(!existsSync(file + ".lock"), "stale lock reclaimed");

console.log("puller ipc smoke ok");
