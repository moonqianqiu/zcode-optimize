# 上游追踪台账

本地不 vendor 上游代码。上游的 diff 是参考资料，是否吸收由人判断。

## 当前基线

| 上游 | 用途 | 核对版本 | commit | 日期 |
| --- | --- | --- | --- | --- |
| [HHQ-666/zcode-model-puller](https://github.com/HHQ-666/zcode-model-puller) | Windows 精简版的上游 | `f221eb9` | `f221eb9ad2ec6cff5fb3ac642021717650bd858e` | 2026-11-26 |
| [ck-ys/zcode-lagfix](https://github.com/ck-ys/zcode-lagfix) | 卡顿缓解参考实现 | `0.4.5` | `520b224f746583808b5f183ef4b6c990cbea024a` | 2026-11-26 |

基线存在 [`.upstream.json`](.upstream.json)。

## 本地 ↔ 上游映射

| 本地 | 来源 / 参考 | 说明 |
| --- | --- | --- |
| `zcode-model-puller.js` | model-puller 上游 | 已大幅改写为 Windows 精简版 + 双模式弹窗；只吸收适配性修复 |
| `zcode-optimize-core.js` | lagfix 的 O2 / O6 / O7 | 自研重写：合并刷新、大历史保护、滚动期关遮罩 |
| `inject_tool.py` | 自研 | 不含上游的 macOS watchdog、CLI 同步、主进程采集泵 |

## 宿主契约（上游变更时优先核对）

来源：lagfix `AGENTS.md` §5「宿主契约」。

| 用途 | 选择器 / 接口 | 本地使用处 |
| --- | --- | --- |
| 会话 pane / 找 store 的锚点 | `[data-session-id]` | `zcode-optimize-core.js` |
| 时间线滚动容器 | `[data-v4-timeline-scroll="true"]` | 滚动期关遮罩 |
| 消息层（遮罩） | `[data-v4-timeline-message-layer="true"]` | 滚动期关遮罩 |
| 分享流程 | `[data-testid="conversation-share-*"]` | 大历史保护放行 |
| React fiber | `__reactFiber$` / `__reactInternalInstance$` | 从锚点找 store |
| store 识别 | `subscribe` + `getSnapshot` / `getState` | 从 fiber 搜索 |
| 大历史判定 | `state.snapshot.rows.totalCount` / `.window` | 大历史保护 |
| 补拉终态 | `status: "not-enough-queries"`、`logEpoch`、`directoryRevision` | 大历史保护返回形状 |

## 吸收记录

| 日期 | 上游 | 版本 / commit | 变更 | 本地动作 |
| --- | --- | --- | --- | --- |
| 2026-11-26 | lagfix | `0.4.5` / `520b224` | 建立基线；提取合并刷新、大历史保护、滚动期关遮罩 | 新建 `zcode-optimize-core.js` |
| 2026-11-26 | model-puller | `f221eb9` | 建立基线 | 无 |

## 检查方法

```bash
python tools/check_upstream.py          # 只读：看有没有新版本、哪些文件变了
python tools/check_upstream.py --ack    # 人工确认后更新基线
```

脚本只查公开 GitHub API，不自动改代码、不提 PR、不开 issue。
