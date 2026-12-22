# 上游追踪台账

本地不 vendor 上游代码。上游的 diff 是参考资料，是否吸收由人判断。

## 当前基线

| 上游 | 用途 | 核对版本 | commit | 日期 |
| --- | --- | --- | --- | --- |
| [HHQ-666/zcode-model-puller](https://github.com/HHQ-666/zcode-model-puller) | Windows 精简版的上游 | `f221eb9` | `f221eb9ad2ec6cff5fb3ac642021717650bd858e` | 2026-11-26 |
| [ck-ys/zcode-lagfix](https://github.com/ck-ys/zcode-lagfix) | 卡顿缓解参考实现 | `0.4.6` | `21399fc3463a74ea4cc60c4c8284411c9c3cf49f` | 2026-12-06 |

基线存在 [`../.upstream.json`](../.upstream.json)。

## 本地 ↔ 上游映射

| 本地 | 来源 / 参考 | 说明 |
| --- | --- | --- |
| `zcode-model-puller.js` | model-puller 上游 | 已大幅改写为 Windows 精简版 + 双模式弹窗；只吸收适配性修复 |
| `zcode-optimize-core.js` | lagfix 的 O2 / O6 | 自研重写：合并刷新、大历史保护 |
| `inject_tool.py` | 自研 | 不含上游的 macOS watchdog、CLI 同步、主进程采集泵 |

## 吸收范围与取舍

只吸收能减少卡顿或降低自身开销的部分，其余即使上游有也不拿。

### 从 zcode-lagfix 吸收

| 上游机制 | 本地实现 |
| --- | --- |
| O2 合并投影通知 | 120ms trailing，按 store 实例计时 |
| O6 大历史保护 | `totalCount >= 800` 且只加载尾部时拦截 `loadAllOlder`；分享触发按钮点击后给 15s 宽限（`shareIntentUntil`） |

### 明确不吸收

| 上游功能 | 不吸收原因 |
| --- | --- |
| 角标 / 设置面板 / 帧统计 / rAF | 常驻 UI 与逐帧开销，不减少卡顿；开关走 Console |
| 日志泵 / JSONL / `/lagfix report` | 需要主进程采集，超出「渲染端、单次注入」定位 |
| 检查更新 / 重启 ZCode / 值守进程 | 运维功能，与完全退出后注入的流程冲突 |
| 多会话 / 定时器 / 切换归因 | 只服务报告，没有消费者 |
| `content-visibility` | 侵入宿主测高，风险大于收益 |
| 滚动期关遮罩 | 4.1.2 宿主已不再给消息层设 `mask-image`（运行期 `getComputedStyle` 全为 none），本项已失效并移除，避免留一个常驻 scroll 监听做无用功；v0.4.6 上游独立确认同一结论，并改为运行期自检自动停用（不按版本号判断） |
| 翻页降频 / 侧栏开合 / 回前台 / 面板常开 | 触发判定脆弱或证据不足 |
| pending + monitor 收尾 | 本工具要求在 ZCode 完全退出后注入，无需异步收尾 |

### 从 zcode-model-puller 吸收

只吸收适配性修复：供应商 URL 归一化、模型元数据字段、配置路径、按钮锚点。UI 大改不跟。

## 宿主契约（上游变更时优先核对）

来源：lagfix `AGENTS.md` §5「宿主契约」。

| 用途 | 选择器 / 接口 | 本地使用处 |
| --- | --- | --- |
| 供应商表单 / 自定义页判定 | `[data-testid="model-provider-base-url-input"]` | 只在自定义供应商页（带 Base URL 输入框）注入拉取按钮；文字兜底也只在表单可见时运行 |
| 原生「添加模型」按钮 | `[data-testid="model-provider-add-model-button"]` | `zcode-model-puller.js` 注入锚点（智谱账号页也会渲染该按钮，因此必须再校验 Base URL 输入框在同一表单内） |
| 会话 pane / 找 store 的锚点 | `[data-session-id]` | `zcode-optimize-core.js` |
| 分享流程 | `[data-testid="conversation-share-*"]` | 大历史保护放行（DOM 在场即放行） |
| 分享触发按钮 | `[data-testid="conversation-share-trigger"]` | 点击后开 15s 宽限，覆盖“点击→分享层挂载”之间先触发的补拉 |
| React fiber | `__reactFiber$` / `__reactInternalInstance$` | 从锚点找 store |
| store 识别 | `subscribe` + `getSnapshot` / `getState` | 从 fiber 搜索 |
| 大历史判定 | `state.snapshot.rows.totalCount` / `.window` | 大历史保护 |
| 补拉终态 | `status: "not-enough-queries" \| "hydrated" \| "stale" \| "retryable-failure"`、`logEpoch`、`directoryRevision` | 大历史保护返回形状（`retryable-failure` 为 4.1.2 新增；只有 `v4-turn-navigator` 消费这组状态，`not-enough-queries` 视作终态停止补拉） |

> v0.4.6 新增的宿主契约（`data-following` 跟随状态、`[data-task-item-key]` 左栏条目、主进程 `app.getVersion()` 版本）都是只读归因项，本地两项机制不使用；上游在 4.1.2 实机核对既有 17 个挂点仍在。
> 2026-12-07 在 4.2.0 上静态复核：上表挂点均在；`loadAllOlder` 形状不变，调用点仍只有 pane 的 `Ao`（分享补齐与 `v4-turn-navigator` 共用，后者仍把 `not-enough-queries` 当终态）；`index.html` 仍有 `</body>`、无 CSP。
> 2026-12-20 在 4.2.1 上静态复核：上表挂点均仍在；`loadAllOlder` 仍保留 `stale` / `not-enough-queries` / `hydrated` / `retryable-failure` 返回形状（新增 `turnNavigatorHydrationTerminal` 记忆化，已补拉终态直接复用，不影响大历史拦截）；智谱账号供应商页同样渲染 `model-provider-add-model-button` 但不渲染 `model-provider-base-url-input`。上游 GitHub API 本次网络不可达，改用 `git ls-remote` 核对两个仓库 HEAD 均与基线一致（lagfix `21399fc` / model-puller `f221eb9`），无新提交需要吸收。
> 2026-12-22 本地新增「压缩阈值」功能：从 `resources/glm/zcode.cjs`（4.2.1）确认自动压缩公式为 `outputReserve = min(maxOutputTokens ?? 32000, max(21000, floor(contextWindow * 0.08)))`、`threshold = contextWindow - outputReserve - 13000`；插件据此从目标阈值反算 `properties.contextWindow`，阈值记录放在渲染端 localStorage，不修改 ZCode 运行时与宿主契约。
> 2026-12-22 本地新增「记忆白名单」：ZCode 4.2.1 的会话配置里记忆开关由 `i.memoryEnabled ? {} : {memory:{enabled:false}}` 决定；插件在 `resources/glm/zcode.cjs` 注入一处判断，改为同时检查当前 `c.workspacePath` 是否命中 `~/.zcode/cli/memory-whitelist.json`。未命中或临时对话传空路径时不注入记忆；白名单关闭/文件不存在时保持原行为。注入工具同步备份和还原 `zcode.cjs`。

## 吸收记录

| 日期 | 上游 | 版本 / commit | 变更 | 本地动作 |
| --- | --- | --- | --- | --- |
| 2026-11-26 | lagfix | `0.4.5` / `520b224` | 建立基线；提取合并刷新、大历史保护、滚动期关遮罩 | 新建 `zcode-optimize-core.js` |
| 2026-11-26 | model-puller | `f221eb9` | 建立基线 | 无 |
| 2026-12-01 | 宿主 ZCode | `4.1.2`（旧备份 4.0.0） | 核对全部宿主契约仍存在；确认 `loadAllOlder` 的真实后台调用方是 `v4-turn-navigator`（`Kvt` 门控，`not-enough-queries` 视作终态），分享走 `shareIntentUntil` 宽限；`loadAllOlder` 返回新增 `retryable-failure`；运行期确认宿主已不再给消息层设 `mask-image` | 补 `shareIntentUntil` 点击宽限（`conversation-share-trigger`，15s）；移除已失效的滚动期关遮罩；更新本台账 |
| 2026-12-06 | lagfix | `0.4.6` / `21399fc` | 遮罩项自检停用（确认消息层无遮罩）、归因可信化（`jump`/`nav`/`self`/`host`，只读）、日志轮转不覆盖、风暴期节流实验（`stormGuardOn`，默认关）；宿主契约补 `data-following` / `[data-task-item-key]` / 主进程版本读取；明确「不加自动补页刹车」且不改 `loadOlder` 触发/页大小/返回值 | 无代码移植：两项机制（合并刷新、大历史保护）未变，新增项均为诊断/日志或依赖长帧观测器的实验，超出精简范围；仅更新台账与基线 |
| 2026-12-20 | 上游 / 宿主 | 两上游 HEAD 未变；宿主 `4.2.1` | 复核模型拉取按钮在智谱账号页也会注入的问题；配置写入与宿主 `provider_config.json.lock` 目录锁/原子写并发时出现 `renameSync` 失败并遗留 tmp；宿主 4.2.1 契约复核通过 | 仅自定义供应商页注入拉取按钮；主进程配置写入改为锁内读-改-写 + revision 冲突重试 + Windows 重命名重试 + `.puller.bak` 备份 + 回读校验；更新台账 |

## 检查方法

```bash
python tools/check_upstream.py          # 只读：看有没有新版本、哪些文件变了
python tools/check_upstream.py --ack    # 人工确认后更新基线
```

脚本只查公开 GitHub API，不自动改代码、不提 PR、不开 issue。
