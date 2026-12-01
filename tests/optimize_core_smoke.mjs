import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync(new URL("../zcode-optimize-core.js", import.meta.url), "utf8");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ------------------------------------------------------------------
// 1. 纯函数
// ------------------------------------------------------------------

vm.runInThisContext(src, { filename: "zcode-optimize-core.js" });
const t = globalThis.__zcodeOptimizeTest;
assert.ok(t, "test api exposed");

assert.equal(t.clampInt(5, 30, 1000, 120), 30);
assert.equal(t.clampInt(5000, 30, 1000, 120), 1000);
assert.equal(t.clampInt("abc", 30, 1000, 120), 120);
assert.equal(t.clampInt("250", 30, 1000, 120), 250);

const defaults = { throttleOn: true, throttleMs: 120, bigSessionOn: true };
assert.deepEqual(t.mergeSettings(null), defaults);
assert.deepEqual(
  t.mergeSettings({ throttleOn: false, throttleMs: 9999 }),
  { ...defaults, throttleOn: false, throttleMs: 1000 }
);
assert.deepEqual(t.mergeSettings({ bigSessionOn: "no" }), defaults);

assert.equal(t.decideBigSession(1000, 60, true, false), true);
assert.equal(t.decideBigSession(800, 60, true, false), true);
assert.equal(t.decideBigSession(799, 60, true, false), false);
assert.equal(t.decideBigSession(1000, 1000, true, false), false);
assert.equal(t.decideBigSession(1000, 60, false, false), false);
assert.equal(t.decideBigSession(1000, 60, true, true), false);
assert.equal(t.decideBigSession(undefined, 60, true, false), false);

// ------------------------------------------------------------------
// 2. 假宿主：合并通知、关闭直通、大历史拦截、滚动属性
// ------------------------------------------------------------------

const originalLoadAll = function () {
  calls.originalLoadAll++;
  return Promise.resolve({ status: "ok" });
};
const calls = { originalLoadAll: 0, listener: 0 };

const store = {
  state: {
    snapshot: { rows: { totalCount: 1000, window: new Array(60) }, logEpoch: "epoch-1" },
  },
  turnNavigatorDirectoryRevision: 7,
  getSnapshot() { return this.state.snapshot; },
  subscribe(cb) {
    this._cb = cb;
    return () => { this._cb = null; };
  },
  loadAllOlder: originalLoadAll,
};
const originalSubscribe = store.subscribe;

const anchor = {
  getAttribute: () => "sid-1",
  getClientRects: () => [{}],
  __reactFiber$test: { memoizedProps: { store }, memoizedState: null, return: null },
};
const root = {
  attrs: {},
  setAttribute(k, v) { this.attrs[k] = v; },
  getAttribute(k) { return this.attrs[k] ?? null; },
  removeAttribute(k) { delete this.attrs[k]; },
};
const doc = {
  documentElement: root,
  head: { appendChild() {} },
  getElementById: () => null,
  createElement: () => ({ style: {}, textContent: "", remove() {} }),
  querySelectorAll: (sel) => (sel === "[data-session-id]" ? [anchor] : []),
  querySelector: () => null,
  addEventListener(type, fn) {
    if (type === "scroll") this._scroll = fn;
    else if (type === "click") this._click = fn;
  },
  removeEventListener(type) {
    if (type === "scroll") this._scroll = null;
    else if (type === "click") this._click = null;
  },
};
const win = {
  localStorage: {
    data: {},
    getItem(k) { return this.data[k] ?? null; },
    setItem(k, v) { this.data[k] = v; },
    removeItem(k) { delete this.data[k]; },
  },
  addEventListener() {},
  setInterval: (...a) => setInterval(...a),
  clearInterval: (id) => clearInterval(id),
  setTimeout: (...a) => setTimeout(...a),
  clearTimeout: (id) => clearTimeout(id),
};

const sandbox = { window: win, document: doc, performance, console, setTimeout, clearTimeout, setInterval, clearInterval };
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: "zcode-optimize-core.js" });

const status = win.__zcodeOptimizeStatus();
assert.equal(status.attached, true, "anchor attached");
assert.equal(status.throttle.applied, true, "throttle applied");
assert.equal(status.bigGuard.applied, true, "big guard applied");

// 合并：第一次立即放行，随后两次在窗口内合并成一次 trailing
const unsubscribe = store.subscribe(() => { calls.listener++; });
store._cb();
store._cb();
store._cb();
assert.equal(calls.listener, 1, "first notification is immediate");
await sleep(180);
assert.equal(calls.listener, 2, "burst merged into one trailing notification");

// 大历史：拦截，不调用原方法
const blocked = await store.loadAllOlder();
assert.equal(blocked.status, "not-enough-queries");
assert.equal(blocked.directoryRevision, 7);
assert.equal(calls.originalLoadAll, 0, "original loadAllOlder not called");

// 关闭时有挂起通知：flush 一次；关闭后不应再有迟到的 trailing
store._cb();
store._cb();
const beforeOff = calls.listener;

// 关闭：还原方法，旧订阅恢复直通
const off = win.__zcodeOptimizeOff({ resumeHistory: true });
assert.equal(store.subscribe, originalSubscribe, "subscribe restored");
assert.equal(off.throttle.applied, false);
assert.equal(off.bigGuard.applied, false, "big guard reported as released");
assert.equal(calls.listener, beforeOff + 1, "pending flushed on off");
assert.equal(calls.originalLoadAll, 1, "resumeHistory triggers one original call");

await sleep(200);
assert.equal(calls.listener, beforeOff + 1, "no late trailing after off");

const before = calls.listener;
store._cb();
assert.equal(calls.listener, before + 1, "existing subscription passes through after off");

const resumed = await store.loadAllOlder();
assert.equal(resumed.status, "ok");
assert.equal(calls.originalLoadAll, 2);

// off -> on -> off：旧订阅仍持有旧 wrapped，第二次关闭也必须能 flush 它挂起的 trailing。
win.__zcodeOptimizeOn();
await sleep(160); // 越过上一次 fire 的合并窗口
const beforeReenable = calls.listener;
store._cb();
assert.equal(calls.listener, beforeReenable + 1, "existing subscription fires immediately after re-enable");
store._cb();
assert.equal(calls.listener, beforeReenable + 1, "second call is merged into a pending trailing");
win.__zcodeOptimizeOff();
assert.equal(calls.listener, beforeReenable + 2, "pending from existing subscription flushed on second off");
await sleep(200);
assert.equal(calls.listener, beforeReenable + 2, "no late trailing from existing subscription after second off");

unsubscribe();

// ------------------------------------------------------------------
// 3. 分享点击宽限：点分享触发按钮后，大历史会话不再拦截 loadAllOlder
// ------------------------------------------------------------------
win.__zcodeOptimizeOn();
await sleep(10);
assert.ok(doc._click, "share-intent click listener attached when bigSessionOn");
const beforeShare = calls.originalLoadAll;
doc._click({ target: { closest: (sel) => sel.indexOf("conversation-share-trigger") !== -1 } });
const shared = await store.loadAllOlder();
assert.equal(shared.status, "ok", "share grace lets loadAllOlder through");
assert.equal(calls.originalLoadAll, beforeShare + 1, "original loadAllOlder called during share grace");
// 宽限过期后又恢复拦截
doc._click({ target: { closest: () => false } });
win.__zcodeOptimizeOff();
win.__zcodeOptimizeOn();
await sleep(10);
const blockedAgain = await store.loadAllOlder();
assert.equal(blockedAgain.status, "not-enough-queries", "guard blocks again outside share grace");
win.__zcodeOptimizeOff();

console.log("optimize core smoke ok");
