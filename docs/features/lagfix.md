# 卡顿缓解

默认全开，无 UI。目标是减少流式输出时的刷新切碎，以及避免大历史会话的一次性全量补拉。

## 机制

| 机制 | 做什么 | 关闭后 |
| --- | --- | --- |
| 合并刷新 | 把 120ms 内的连续投影通知合并成一次 trailing 刷新，流式输出时不再切碎主线程 | 立即恢复 ZCode 原本的刷新频率 |
| 大历史保护 | 会话超过 800 行且只加载了尾部时，拦住 `loadAllOlder()` 的后台全量补拉（问题导航的自动补齐） | 恢复原本的一次性全量补拉 |

不读写会话正文、不写文件、不联网、不开 CDP、不新增主进程 IPC。往上滚加载历史不受影响（走 `loadOlder` 单页加载，不拦）；打开分享会先给 15s 宽限，保证分享能补齐完整目录。

## 验证与开关

注入并完全重开 ZCode 后，默认已经生效。用 ZCode DevTools（`Ctrl+Shift+I`）打开 Console：

```js
__zcodeOptimizeStatus()
// { attached: true, storeFound: true,
//   throttle: { applied: true, hits: 1240, flushes: 311 },
//   bigGuard: { applied: true, blocked: 1 },
//   settings: { throttleOn: true, throttleMs: 120, bigSessionOn: true },
//   missedReason: "" }
```

判断是否在合并：`throttle.hits` 在涨，`throttle.flushes` 明显小于 `hits`。

```js
__zcodeOptimizeOff()                        // 关闭并持久化
__zcodeOptimizeOff({ resumeHistory: true })  // 关闭，并补一次之前被拦的全量历史
__zcodeOptimizeOn()                          // 恢复默认全开
```

- 关闭/开启会写入 localStorage，其它窗口通过 `storage` 事件同步。
- `attached` 表示是否找到会话 store（`storeFound` 表示是否成功定位到 store 实例）。
- 设置键：`zcode-optimize.settings.v1`；`throttleMs` 可调 30–1000。
- 普通用户不需要打开 DevTools：`python run.py --restore` 是最终兜底。
- ZCode 升级导致锚点变化时，`status()` 会显示 `missedReason`，不会报错，也不影响模型拉取。
