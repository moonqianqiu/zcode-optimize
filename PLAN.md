# zcode-optimize 两阶段计划

> 状态：阶段一已实现，并通过合成 asar 的端到端注入/还原验证（2026-11-26）。阶段二未开始。

## 背景

当前仓库是 ZCode Model Puller 的 Windows 精简版：一次 asar 注入，给自定义供应商加「自动拉取模型」按钮。
本计划增加一个**自研的卡顿缓解核心**，吸收 [ck-ys/zcode-lagfix](https://github.com/ck-ys/zcode-lagfix) 中经过实机验证的机制，但不 vendor 上游代码、不引入主进程采集泵。

### 原则

1. **一个包、一次注入、要么全装要么全不装**：两个前端脚本都通过语法检查、都写进 renderer、`index.html` 两个入口都在，才替换 asar。
2. **只做渲染端**：不新增 main / preload IPC，不写文件、不联网、不读会话正文。
3. **本地保持精简**：单文件、无第三方依赖、不搬上游 300KB 观测器、不搬设置面板；
   核心实现约 590 行代码，多出来的是宿主发现与包装/还原的防御分支。
4. **可回滚、可观测**：包装幂等，只还原自己装的那一层；提供状态与一键关闭。
5. **零 UI（方案 A）**：不新增角标或设置面板；用户关闭入口是 DevTools Console 的
   `__zcodeOptimizeOff()`，最终兜底是 `python run.py --restore`。
6. **不做外部工具共存**：只认本仓库的注入和备份。

### 非目标（明确不做）

- 日志泵 / JSONL / `/lagfix report`
- 检查更新 / 面板内重启 ZCode / 值守进程
- 完整设置面板
- 长回合 `content-visibility`
- 翻页降频
- 侧栏开合保护、面板常开保护
- vendor 上游 JS、自动合并上游

---

## 阶段一（M1）：三项缓解，零 UI

### 交付物

| 文件 | 动作 | 说明 |
| --- | --- | --- |
| `zcode-optimize-core.js` | 新增 | 渲染端核心，约 590 行代码 |
| `zcode-model-puller.js` | 已完成 | MutationObserver 改为 300ms 尾随防抖 |
| `inject_tool.py` | 修改 | 注入、校验、备份流程加入第二个前端脚本 |
| `tests/test_core.py` | 修改 | 注入资源与标签的纯函数测试 |
| `tests/optimize_core_smoke.mjs` | 新增 | 纯逻辑冒烟（设置解析、阈值、P95） |
| `README.md` | 修改 | 功能、开关、风险、还原说明 |

### 核心模块设计

**启动**

- IIFE + `window.__ZCODE_OPTIMIZE_CORE__` 防重复加载。
- 设置存 `localStorage["zcode-optimize.settings.v1"]`，默认：

```js
{
  throttleOn: true,
  throttleMs: 120,        // 30–1000
  bigSessionOn: true,
  scrollMaskOn: true
}
```

- `storage` 事件跨窗口同步设置（防回环：只在值变化时应用）。
- 2s 看门狗：找锚点 → 找 store → 幂等应用包装 → 更新状态。连续 5 次异常自禁用并只打印一次。

**宿主发现**

- 锚点：`[data-session-id]`。
- store：从锚点的 React fiber key（`__reactFiber$` / `__reactInternalInstance$`）向上最多 50 层，搜索 `memoizedProps` 与 `memoizedState` 的 hook 链，找同时具备 `subscribe`（函数）和 `state.snapshot.rows` 的对象。
- 搜索预算：最多 6000 个节点、hook 链最多 60 节、全程 try/catch。
- 找不到就静默不启用，只影响优化，不影响模型拉取。

**机制 1：合并刷新**

- 目标：store 自身或原型上的 `subscribe`；只接管 `arguments.length === 1 && typeof cb === "function"`，带 selector 的订阅原样放行。
- 按 store 实例用 `WeakMap` 记时间窗，避免 React 19 每次 commit 重订阅导致窗口归零。
- 120ms 内连续通知合并成一次 trailing 调用；关闭开关时立即 flush 并恢复直通。
- 宿主 listener 异常不向 React 冒泡，每页面只 `console.error` 一次。
- 包装带 `__zoptThrottle = { orig, wrapped }` marker；释放时只在 `target.subscribe === wrapped` 时还原，绝不覆盖宿主的新实现。
- 计数器：`throttleHits`（通知次数）、`throttleFlushes`（实际交付次数）。

**机制 2：大历史保护**

- 目标：`loadAllOlder`（实例或原型）。
- 进入会话时若 `rows.totalCount >= 800` 且 `rows.window.length < totalCount`，直接返回宿主认可的终态：

```js
Promise.resolve({
  status: "not-enough-queries",
  logEpoch: snapshot.logEpoch || "unknown",
  directoryRevision: state.turnNavigatorDirectoryRevision || 0
})
```

- 分享 UI 在场时放行：`[data-testid="conversation-share-popover"]`、`conversation-share-selection-dock`、`conversation-share-confirmation-dock`、`conversation-share-permission-picker`。
- 只改返回值，不删消息、不改顺序、不伪造数据。
- 包装带 `__zoptLoadAll` marker；计数器 `bigBlocked`。

**机制 3：滚动期关遮罩**

- 监听 `document` 的 capture 阶段 `scroll`，只认 `[data-v4-timeline-scroll="true"]`。
- 滚动时给 `documentElement` 加 `data-zopt-scroll="1"`，用 deadline + 单定时器在停滚 180ms 后移除。
- 注入一条样式：

```css
[data-zopt-scroll="1"] [data-v4-timeline-message-layer="true"]{
  -webkit-mask-image:none !important;
  mask-image:none !important;
}
```

- 只覆盖 `mask-image`，不覆盖 `mask` 简写，避免重置宿主的 mask-position/size。

**控制台入口（零 UI 的开关）**

ZCode 保留 DevTools（Ctrl+Shift+I），所以关闭入口放在 Console：

| 入口 | 做什么 | 副作用 | 开销 |
| --- | --- | --- | --- |
| `__zcodeOptimizeStatus()` | 读当前窗口的内存状态：是否挂上、两层包装是否生效、命中/交付/拦截计数、当前设置、找不到宿主的原因 | 无。不写 localStorage、不扫 DOM、不触发布局、不发网络 | O(1)，可反复调用 |
| `__zcodeOptimizeOff()` | 停看门狗、移除滚动监听与 `data-zopt-scroll`、还原 `subscribe` / `loadAllOlder`、把设置写成全关 | 写一次 localStorage；flush 一个挂起通知；**不**自动补拉历史 | 一次性，毫秒级 |
| `__zcodeOptimizeOn()` | 把设置恢复为默认全开，重新找 store 并应用包装 | 写一次 localStorage；下一次 2s 看门狗内生效（也可立即触发） | 一次性，毫秒级 |

- `__zcodeOptimizeOff()` **默认不自动补拉历史**：补拉正是被拦的那个高开销操作。
  如果确实需要让问题导航立刻完整，调用 `__zcodeOptimizeOff({ resumeHistory: true })`，
  它会只对被拦过的那个 store 补调一次 `loadAllOlder()`。
- 设置写入 localStorage 后，其它窗口通过 `storage` 事件收到并同步应用/释放，
  不需要在每个窗口重复敲命令。
- `__zcodeOptimizeTest` 只暴露纯函数（设置合并、P95、大会话判定），供 Node 冒烟，不面向用户。
- README 写明三步操作：完全退出重开 ZCode → Ctrl+Shift+I → Console 里输入命令。

### 注入流程

1. `RENDERER_ASSETS` 增加 `zcode-optimize-core.js`，与模型拉取脚本一起复制并逐个 `node --check`。
2. `index.html` 在 `</body>` 前插入两条缺失的 script 标签（core 为经典脚本，puller 保持 module）。
3. `verify_packed_asar` 增加：两个 renderer 文件存在、`index.html` 两个入口都存在。
4. 任一检查失败 → 放弃替换，原 `app.asar` 不动。
5. 备份/还原逻辑保持不变（只认本仓库的原版备份）。

### 测试与验收

**自动**

- `python -m pytest -q` 全绿。
- `node --check zcode-model-puller.js`、`node --check zcode-optimize-core.js`。
- `node tests/optimize_core_smoke.mjs`：设置合并、数值夹取、P95、大会话判定。

**真机**

- `__zcodeOptimizeStatus()`：`attached=true`、`throttle.applied=true`、`bigGuard.applied=true`。
- 流式输出时 `stats.throttleFlushes < stats.throttleHits`，说明合并生效。
- 进入 800 行以上会话：`stats.bigBlocked > 0`，历史没有被一次性补全。
- 滚动时 `documentElement[data-zopt-scroll]` 出现，停滚约 180ms 后消失。
- `__zcodeOptimizeOff()` 后 `subscribe` / `loadAllOlder` 恢复原始引用，状态显示已关闭。
- ZCode 升级导致锚点/ store 找不到时：状态显示 `missedReason`，无异常，模型拉取按钮不受影响。
- `python run.py --restore` 能回到官方原版。

### 风险与对策

| 风险 | 对策 |
| --- | --- |
| 宿主 fiber / store 结构变化 | fail-open：找不到就不包装；状态暴露 `missedReason` |
| 包装到共享原型影响其它会话 | 时间窗按实例 `WeakMap`；释放只还原自己那层 |
| store 被冻结，marker 写不进 | 回滚包装，不声称已应用 |
| 大历史保护影响分享 | 分享 UI 在场时放行 |
| 合并刷新让界面最多晚 120ms | trailing 必达；关闭开关立即 flush |
| 看门狗本身耗性能 | 2s 一次 `querySelector` + marker 身份检查，不扫 DOM |

### M1 自身的常驻开销

- **看门狗**：每 2s 一次 `querySelector('[data-session-id]')` + marker 身份比较，不做 DOM 遍历。
- **滚动监听**：document capture 阶段一个回调；只在第一次滚动写属性，之后只刷新 deadline，由一个定时器在停滚后移除。
- **合并刷新**：每次通知多两次 `performance.now()` 和一次比较；没有定时器常驻。
- **大历史保护**：只在 `loadAllOlder()` 被调用时判断一次。
- **没有 rAF 循环、没有 longtask observer、没有逐帧工作**（这些是 M2 角标才需要的）。
- `__zcodeOptimizeStatus()` 只读内存快照，不扫 DOM、不触发布局。

---

## 阶段二（M2）：回前台保护 + 极简角标

### 1. 回前台保护

- 监听 `visibilitychange`；从隐藏回到可见且隐藏时长 ≥ 1s 时：
  - 立即 flush 已挂起的通知；
  - 设 `refocusUntil = performance.now() + 700`。
- 二期把生效间隔收敛到 `effectiveThrottleMs()`：基础值 + 各保护来源取最大；
  本期只增加一个来源：`refocusUntil` 期间下限 400ms。
- 不新增包装，不改阶段一逻辑。

### 2. 极简角标

- **固定右下角**，不跟随 composer、不读宿主布局：

```css
position: fixed; right: 16px; bottom: 16px;
width: 10px; height: 10px; border-radius: 50%;
z-index: 2147483000; cursor: default;
```

- 颜色按最近 30s 帧 P95：绿 `<50ms`、黄 `<100ms`、红 `>=100ms`。
- `title` 显示：帧 P95、长任务次数/最长值、合并命中/交付、大历史拦截次数。
- 数据来源：
  - 连续 `requestAnimationFrame` 环形窗口（30s，最多 3600 帧）；
  - `PerformanceObserver("longtask")`；
  - 阶段一的计数器。
- 每秒更新一次样式与 `title`；`document.hidden` 时暂停 rAF 与刷新。
- 设置增加 `badgeOn: true`；`__zcodeOptimizeOff()` 一并移除角标。
- 不做点击展开、不做设置面板；点击只切换 `title` 的详细/简洁文案。

### 验收

- 后台停留 5s 再切回：通知合并且 700ms 内刷新下限为 400ms，无长时间卡顿。
- 角标固定在右下角，滚动、开合侧栏、切会话都不移动。
- 角标颜色随帧 P95 变化；`title` 数字与 `__zcodeOptimizeStatus()` 一致。
- 关闭后角标 DOM 与 rAF 全部移除。

---

## 上游追踪

### 原则

不 vendor、不自动合并。上游 diff 是参考资料，吸收需要人工判断。

### 交付物

1. **`UPSTREAM.md` 台账**
   - 两个上游的仓库、核对到的版本/commit、核对日期；
   - 本地模块 ↔ 上游功能映射；
   - 宿主契约清单（选择器、store 方法、返回值形状）；
   - 吸收记录：日期、上游版本、改了什么、落到本地哪个文件。

2. **`.upstream.json` 基线**

```json
{
  "zcode-model-puller": { "repo": "HHQ-666/zcode-model-puller", "ref": "<commit>", "checked": "2026-11-26" },
  "zcode-lagfix": { "repo": "ck-ys/zcode-lagfix", "ref": "<commit>", "checked": "2026-11-26" }
}
```

3. **`tools/check_upstream.py`**（只读）
   - 标准库 `urllib`，约 100 行；
   - 查最新 release/commit，与基线比较；
   - 只列出关心的文件：
     - lagfix：`plugins/zcode-lagfix/lagfix-observe.js`、`AGENTS.md`、`docs/releases/`、`docs/specs/`
     - model-puller：`*.js`、`*.py`、`README.md`
   - 打印 release notes 摘要；`AGENTS.md` 变化时单独高亮（宿主契约可能变了）；
   - `--ack` 才更新基线，默认只读；
   - 网络错误只提示，不影响仓库。

### 吸收流程

```
上游发版 → python tools/check_upstream.py
        → 看 release notes + 契约文件 diff
        → 是否影响 M1 的三个机制？
           是：改本地对应实现 + 补测试 + 记 UPSTREAM.md
           否：--ack 更新基线
```

对 model-puller 上游，只吸收适配性修复（供应商 URL 归一化、模型元数据字段、配置路径、按钮锚点），不跟 UI。

---

## 实施顺序

1. `UPSTREAM.md` + `.upstream.json` + `tools/check_upstream.py`（独立，先行）。
2. `zcode-optimize-core.js`：骨架、设置、宿主发现、状态入口。
3. 合并刷新。
4. 大历史保护。
5. 滚动期关遮罩。
6. `inject_tool.py` 接入与校验。
7. 测试、README、真机验收。
8. 阶段二：回前台保护 → 极简角标 → 验收。

---

## 完成定义

- 阶段一：官方原版可一键还原；两个前端脚本同进同退；三项机制在真机上可观测、可关闭；无新增 main/preload 依赖。
- 阶段二：回前台保护接入 `effectiveThrottleMs()`；角标固定右下角且可完全移除。
- 上游追踪：台账可读，检查脚本只读且不产生外部副作用。
