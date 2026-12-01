/**
 * zcode-optimize core：长会话卡顿缓解（渲染端，零 UI）
 *
 * 两项机制，全部可单独关闭：
 *  1. 合并刷新：把宿主短时间内的连续投影通知合并成一次 trailing 调用。
 *  2. 大历史保护：超大历史会话里拦住 loadAllOlder 的一次性全量补拉。
 *
 * 约束：
 *  - 不写文件、不联网、不读会话正文、不新增主进程/preload IPC。
 *  - 只改通知时机、一个方法的返回值。
 *  - 找不到宿主就静默不启用，绝不影响模型拉取按钮。
 *
 * 控制台：
 *  __zcodeOptimizeStatus()   只读状态
 *  __zcodeOptimizeOff()      关闭并持久化（可选 {resumeHistory:true}）
 *  __zcodeOptimizeOn()       恢复默认全开
 */
(() => {
  "use strict";

  const DEFAULTS = {
    throttleOn: true,
    throttleMs: 120,
    bigSessionOn: true,
  };
  const BIG_ROWS_GUARD = 800;
  const TICK_MS = 2000;
  const REDISCOVER_EVERY = 5;
  const MAX_ERRORS = 5;

  const SETTINGS_KEY = "zcode-optimize.settings.v1";
  const SID_ATTR = "data-session-id";
  const ANCHOR_SEL = "[data-session-id]";
  const SHARE_SEL = [
    '[data-testid="conversation-share-popover"]',
    '[data-testid="conversation-share-selection-dock"]',
    '[data-testid="conversation-share-confirmation-dock"]',
    '[data-testid="conversation-share-permission-picker"]',
  ].join(",");
  // 只靠上面的 DOM 标记会漏判：点击分享按钮到分享层挂载之间可能先触发 loadAllOlder。
  // 命中分享触发按钮后给一段宽限，宽限内一律放行（对齐上游 lagfix 的 shareIntentUntil）。
  const SHARE_TRIGGER_SEL = '[data-testid="conversation-share-trigger"]';
  const SHARE_INTENT_MS = 15000;
  const STORE_HINTS = [
    "store", "lease", "binding", "projectionStore", "conversationStore", "bundle", "value",
  ];

  // ------------------------------------------------------------------
  // 纯函数：可在 Node 里单独冒烟
  // ------------------------------------------------------------------

  function clampInt(value, lo, hi, fallback) {
    const n = parseInt(value, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, n));
  }

  function mergeSettings(raw) {
    const out = { ...DEFAULTS };
    if (!raw || typeof raw !== "object") return out;
    if (typeof raw.throttleOn === "boolean") out.throttleOn = raw.throttleOn;
    if (typeof raw.bigSessionOn === "boolean") out.bigSessionOn = raw.bigSessionOn;
    out.throttleMs = clampInt(raw.throttleMs, 30, 1000, DEFAULTS.throttleMs);
    return out;
  }

  function decideBigSession(total, loaded, enabled, share) {
    return !!enabled && !share
      && typeof total === "number" && Number.isFinite(total)
      && total >= BIG_ROWS_GUARD
      && loaded < total;
  }

  const testApi = { clampInt, mergeSettings, decideBigSession };

  if (typeof window === "undefined" || typeof document === "undefined") {
    try { globalThis.__zcodeOptimizeTest = testApi; } catch (e) {}
    return;
  }
  if (window.__ZCODE_OPTIMIZE_CORE__) return;
  window.__ZCODE_OPTIMIZE_CORE__ = true;

  // ------------------------------------------------------------------
  // 状态
  // ------------------------------------------------------------------

  const state = {
    dead: false,
    attached: false,
    store: null,
    anchor: null,
    sid: "",
    ticks: 0,
    timer: null,
    missedReason: "",
    errs: 0,
    loggedErr: false,
    settings: loadSettings(),
    stats: { throttleHits: 0, throttleFlushes: 0, bigBlocked: 0 },
    throttle: { applied: false, target: null },
    bigGuard: { applied: false, target: null },
    blockedStore: null,
    flushers: new Set(),
    shareIntentUntil: 0,
    shareIntentAttached: false,
  };

  function loadSettings() {
    try {
      return mergeSettings(JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || "null"));
    } catch (e) {
      return { ...DEFAULTS };
    }
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (e) {}
  }

  // 只有合并刷新和大历史保护需要 tick 去发现并包装 store。
  function needsWatchdog() {
    return !state.dead && (state.settings.throttleOn || state.settings.bigSessionOn);
  }

  function logOnce(tag, err) {
    if (state.loggedErr) return;
    state.loggedErr = true;
    try { console.error("[zcode-optimize] " + tag + ":", err); } catch (e) {}
  }

  // ------------------------------------------------------------------
  // 宿主发现
  // ------------------------------------------------------------------

  function findAnchor() {
    try {
      const nodes = document.querySelectorAll(ANCHOR_SEL);
      let fallback = null;
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (!fallback) fallback = el;
        try {
          if (el.getClientRects().length > 0) return el;
        } catch (e) {}
      }
      return fallback;
    } catch (e) {
      return null;
    }
  }

  function looksLikeStore(o) {
    return !!o
      && (typeof o === "object" || typeof o === "function")
      && typeof o.subscribe === "function"
      && (typeof o.getSnapshot === "function" || typeof o.getState === "function");
  }

  function searchStore(root, depth, box) {
    if (!root || (typeof root !== "object" && typeof root !== "function")) return null;
    if (depth > 3 || box.budget <= 0) return null;
    box.budget--;
    try { if (looksLikeStore(root)) return root; } catch (e) {}
    for (let i = 0; i < STORE_HINTS.length; i++) {
      let value;
      try { value = root[STORE_HINTS[i]]; } catch (e) { continue; }
      if (!value || (typeof value !== "object" && typeof value !== "function")) continue;
      const hit = searchStore(value, depth + 1, box);
      if (hit) return hit;
    }
    return null;
  }

  function findStoreFrom(el) {
    try {
      if (!el) return null;
      let key = null;
      for (const k in el) {
        if (k.indexOf("__reactFiber$") === 0 || k.indexOf("__reactInternalInstance$") === 0) {
          key = k;
          break;
        }
      }
      if (!key) return null;
      let fiber = el[key];
      const box = { budget: 6000 };
      for (let depth = 0; fiber && depth < 50 && box.budget > 0; depth++) {
        let hit = null;
        try { hit = searchStore(fiber.memoizedProps, 0, box); } catch (e) {}
        if (hit) return hit;
        let hook = null;
        try { hook = fiber.memoizedState; } catch (e) {}
        let guard = 0;
        while (hook && typeof hook === "object" && guard < 60 && box.budget > 0) {
          try { hit = searchStore(hook.memoizedState, 0, box); } catch (e) {}
          if (hit) return hit;
          try { hook = hook.next; } catch (e) { break; }
          guard++;
        }
        try { fiber = fiber.return; } catch (e) { break; }
      }
    } catch (e) {}
    return null;
  }

  function targetOf(store, name) {
    try {
      if (Object.prototype.hasOwnProperty.call(store, name)) return store;
      const proto = Object.getPrototypeOf(store);
      return proto && typeof proto[name] === "function" ? proto : null;
    } catch (e) {
      return null;
    }
  }

  // 安装/卸载实例方法包装：marker 记录 {orig, wrapped}，保证重复 apply 幂等，
  // 且释放时只还原自己装的那一层，不覆盖宿主后续的新实现。
  function installWrapper(slot, target, method, markerKey, makeWrapped) {
    const rec = target[markerKey];
    if (rec && typeof rec.wrapped === "function" && target[method] === rec.wrapped) {
      slot.applied = true;
      slot.target = target;
      return true;
    }
    try { delete target[markerKey]; } catch (e) {}

    const orig = target[method];
    const wrapped = makeWrapped(orig);
    try {
      target[method] = wrapped;
      target[markerKey] = { orig, wrapped };
      if (!target[markerKey] || target[markerKey].wrapped !== wrapped) {
        throw new Error("marker-write-failed");
      }
    } catch (e) {
      try { if (target[method] === wrapped) target[method] = orig; } catch (e2) {}
      return false;
    }
    slot.applied = true;
    slot.target = target;
    return true;
  }

  function uninstallWrapper(slot, method, markerKey) {
    const target = slot.target;
    slot.applied = false;
    slot.target = null;
    if (!target) return;
    try {
      const rec = target[markerKey];
      if (rec && rec.wrapped && target[method] === rec.wrapped
        && typeof rec.orig === "function") {
        target[method] = rec.orig;
      }
      delete target[markerKey];
    } catch (e) {}
  }

  // ------------------------------------------------------------------
  // 机制 1：合并刷新
  // ------------------------------------------------------------------

  function makeThrottledSubscribe(orig) {
    const wins = new WeakMap();
    const shared = { last: -1e9 };

    function winOf(self) {
      if (!self || (typeof self !== "object" && typeof self !== "function")) return shared;
      let w = wins.get(self);
      if (!w) {
        w = { last: -1e9 };
        wins.set(self, w);
      }
      return w;
    }

    return function (cb) {
      // 只接管标准的一参订阅；带 selector 的形态原样放行。
      if (arguments.length !== 1 || typeof cb !== "function") {
        return orig.apply(this, arguments);
      }
      const self = this;
      const win = winOf(self);
      let timer = null;
      let pending = false;
      let lastArgs = null;

      function clearPending() {
        if (timer) {
          window.clearTimeout(timer);
          timer = null;
        }
        pending = false;
      }

      function fire() {
        win.last = performance.now();
        state.stats.throttleFlushes++;
        const args = lastArgs;
        lastArgs = null;
        try {
          cb.apply(null, args || []);
        } catch (e) {
          logOnce("listener", e);
        }
      }

      function flushNow() {
        if (!pending && !timer) return;
        clearPending();
        fire();
      }

      function dropNow() {
        clearPending();
        lastArgs = null;
      }

      function wrapped() {
        state.stats.throttleHits++;
        lastArgs = arguments;
        // 关闭开关后，已经订阅过的组件也必须恢复即时通知；这里不能走 flushNow。
        if (!state.settings.throttleOn) {
          clearPending();
          fire();
          return;
        }
        const wait = win.last + state.settings.throttleMs - performance.now();
        if (wait <= 0) {
          clearPending();
          fire();
        } else if (!pending) {
          pending = true;
          timer = window.setTimeout(function () {
            timer = null;
            pending = false;
            fire();
          }, wait);
        }
      }

      const ctl = { flush: flushNow, drop: dropNow };
      state.flushers.add(ctl);
      const unsubscribe = orig.call(self, wrapped);
      return function () {
        state.flushers.delete(ctl);
        clearPending();
        lastArgs = null;
        try {
          if (typeof unsubscribe === "function") unsubscribe();
        } catch (e) {}
      };
    };
  }

  function applyThrottle(store) {
    if (!state.settings.throttleOn || state.dead) {
      releaseThrottle();
      return false;
    }
    const target = targetOf(store, "subscribe");
    if (!target || typeof target.subscribe !== "function") return false;
    if (state.throttle.target && state.throttle.target !== target) releaseThrottle();
    return installWrapper(state.throttle, target, "subscribe", "__zoptThrottle", makeThrottledSubscribe);
  }

  // flushers 由订阅自身在 unsubscribe 时移除；这里只 flush/drop，不清空。
  // 清空会让旧订阅的 ctl 失联，再次关闭时它挂起的 trailing 就没人处理了。
  function releaseThrottle(flush) {
    for (const ctl of Array.from(state.flushers)) {
      try {
        if (flush) ctl.flush();
        else ctl.drop();
      } catch (e) {}
    }
    uninstallWrapper(state.throttle, "subscribe", "__zoptThrottle");
  }

  // ------------------------------------------------------------------
  // 机制 2：大历史保护
  // ------------------------------------------------------------------

  function shareActiveNow() {
    try {
      if (Date.now() < state.shareIntentUntil) return true;
      return !!document.querySelector(SHARE_SEL);
    } catch (e) {
      return false;
    }
  }

  // 点分享按钮后就开宽限窗：分享层可能还没挂载，但 loadAllOlder 已经先被触发。
  function onShareIntentClick(ev) {
    try {
      if (state.dead || !state.settings.bigSessionOn) return;
      const t = ev && ev.target;
      if (t && typeof t.closest === "function" && t.closest(SHARE_TRIGGER_SEL)) {
        state.shareIntentUntil = Date.now() + SHARE_INTENT_MS;
      }
    } catch (e) {}
  }

  function attachShareIntent() {
    if (state.shareIntentAttached) return;
    document.addEventListener("click", onShareIntentClick, true);
    state.shareIntentAttached = true;
  }

  function detachShareIntent() {
    if (!state.shareIntentAttached) return;
    document.removeEventListener("click", onShareIntentClick, true);
    state.shareIntentAttached = false;
    state.shareIntentUntil = 0;
  }

  function readRows(store) {
    let st = null;
    try { st = store.state; } catch (e) {}
    if (!st || !st.snapshot) {
      try {
        if (typeof store.getSnapshot === "function") {
          st = { snapshot: store.getSnapshot() };
        }
      } catch (e) {}
    }
    const snap = st && st.snapshot;
    const rows = snap && snap.rows;
    if (!rows) return null;
    const rowWindow = rows.window;
    const loaded = Array.isArray(rowWindow)
      ? rowWindow.length
      : (rowWindow && typeof rowWindow.length === "number" ? rowWindow.length : 0);
    const revision = store.turnNavigatorDirectoryRevision
      || (st && st.turnNavigatorDirectoryRevision) || 0;
    return { snap, total: Number(rows.totalCount), loaded, revision };
  }

  function makeGuardedLoadAll(orig) {
    return function () {
      try {
        const st = this && this.state;
        // 保留宿主语义：进行中的补拉/已关闭的 store 原样放行（宿主会返回 stale）。
        if (!st || this.closed || st.loadingOlder) return orig.apply(this, arguments);
        if (state.settings.bigSessionOn && !state.dead && !shareActiveNow()) {
          const info = readRows(this);
          if (info && decideBigSession(info.total, info.loaded, true, false)) {
            state.stats.bigBlocked++;
            state.blockedStore = this;
            return Promise.resolve({
              status: "not-enough-queries",
              logEpoch: (info.snap && info.snap.logEpoch) || "unknown",
              directoryRevision: info.revision,
            });
          }
        }
      } catch (e) {}
      return orig.apply(this, arguments);
    };
  }

  function applyBigGuard(store) {
    if (!state.settings.bigSessionOn || state.dead) {
      releaseBigGuard();
      return false;
    }
    const target = targetOf(store, "loadAllOlder");
    if (!target || typeof target.loadAllOlder !== "function") return false;
    if (state.bigGuard.target && state.bigGuard.target !== target) releaseBigGuard();
    return installWrapper(state.bigGuard, target, "loadAllOlder", "__zoptLoadAll", makeGuardedLoadAll);
  }

  function releaseBigGuard() {
    uninstallWrapper(state.bigGuard, "loadAllOlder", "__zoptLoadAll");
  }

  // ------------------------------------------------------------------
  // 看门狗
  // ------------------------------------------------------------------

  function applyWrappers(store) {
    applyThrottle(store);
    applyBigGuard(store);
  }

  function tick() {
    if (state.dead || !needsWatchdog()) return;
    try {
      state.ticks++;
      const anchor = findAnchor();
      if (!anchor) {
        state.attached = false;
        state.missedReason = "anchor-not-found";
        return;
      }
      state.attached = true;
      const sid = anchor.getAttribute(SID_ATTR) || "";
      const forced = !state.store
        || state.anchor !== anchor
        || state.sid !== sid
        || state.ticks % REDISCOVER_EVERY === 0;

      let store = forced ? findStoreFrom(anchor) : state.store;
      if (forced) {
        state.store = store;
        state.anchor = anchor;
        state.sid = sid;
      }
      if (!store) {
        state.missedReason = "store-not-found";
        return;
      }
      state.missedReason = "";
      applyWrappers(store);
      state.errs = 0;
    } catch (e) {
      state.errs++;
      logOnce("tick", e);
      if (state.errs >= MAX_ERRORS) disable("disabled-after-errors");
    }
  }

  function disable(reason) {
    state.dead = true;
    state.missedReason = reason;
    releaseThrottle();
    releaseBigGuard();
    detachShareIntent();
    stopTick();
  }

  function startTick() {
    if (state.timer || state.dead) return;
    tick();
    state.timer = window.setInterval(tick, TICK_MS);
  }

  function stopTick() {
    if (state.timer) {
      window.clearInterval(state.timer);
      state.timer = null;
    }
    state.ticks = 0;
  }

  function applySettings() {
    if (state.dead) {
      stopTick();
      return;
    }
    const wasStopped = !state.timer;
    if (!state.settings.throttleOn) releaseThrottle(true);
    if (!state.settings.bigSessionOn) releaseBigGuard();
    if (state.settings.bigSessionOn) attachShareIntent();
    else detachShareIntent();
    if (needsWatchdog()) {
      // 从停用状态重新开启时丢掉旧 store，避免另一个窗口改设置后沿用过期实例。
      if (wasStopped) {
        state.store = null;
        state.anchor = null;
        state.sid = "";
        state.ticks = 0;
      }
      startTick();
    } else {
      stopTick();
    }
  }

  // ------------------------------------------------------------------
  // 状态与开关
  // ------------------------------------------------------------------

  function status() {
    return {
      attached: !!state.attached,
      storeFound: !!state.store,
      missedReason: state.missedReason,
      settings: { ...state.settings },
      throttle: {
        applied: !!state.throttle.applied,
        hits: state.stats.throttleHits,
        flushes: state.stats.throttleFlushes,
      },
      bigGuard: {
        applied: !!state.bigGuard.applied,
        blocked: state.stats.bigBlocked,
      },
      errors: state.errs,
    };
  }

  window.__zcodeOptimizeStatus = status;

  window.__zcodeOptimizeOff = function (opts) {
    const resume = !!(opts && opts.resumeHistory);
    const blocked = state.blockedStore;
    state.settings.throttleOn = false;
    state.settings.bigSessionOn = false;
    saveSettings();
    releaseThrottle(true);
    releaseBigGuard();
    detachShareIntent();
    stopTick();
    state.blockedStore = null;
    if (resume && blocked) {
      try {
        const result = blocked.loadAllOlder();
        if (result && typeof result.catch === "function") result.catch(function () {});
      } catch (e) {
        logOnce("resume", e);
      }
    }
    return status();
  };

  window.__zcodeOptimizeOn = function () {
    state.settings = { ...DEFAULTS };
    saveSettings();
    state.dead = false;
    state.errs = 0;
    state.loggedErr = false;
    state.anchor = null;
    state.store = null;
    state.sid = "";
    state.ticks = 0;
    state.missedReason = "";
    applySettings();
    return status();
  };

  window.__zcodeOptimizeTest = testApi;

  // ------------------------------------------------------------------
  // 启动
  // ------------------------------------------------------------------

  try {
    window.addEventListener("storage", function (ev) {
      if (ev && ev.key && ev.key !== SETTINGS_KEY) return;
      state.settings = loadSettings();
      applySettings();
    });
  } catch (e) {}

  applySettings();
})();
