# ⚡️ ZCode Optimize（Windows 版）

一次注入（`app.asar` + Agent 运行时 `zcode.cjs`），给 ZCode 增加四件事：

1. **自动拉取模型**：在自定义供应商里点一下按钮，拉取 `/models`、勾选后写回配置并刷新界面。
2. **批量调整压缩阈值**：按真实窗口比例或固定阈值设置自动压缩触发点，提前压缩以保护模型注意力。
3. **记忆白名单**：记忆页新增白名单开关，只让指定项目启用工作区记忆，临时对话始终不启用。
4. **长会话卡顿缓解**：合并高频刷新、拦住大历史会话的一次性全量补拉。

<p align="center">
  <img src="./assets/model-list-and-button.png" alt="模型列表与自动拉取按钮" width="80%" />
</p>

> **个人项目，可能缺乏维护。** 这是一个 Windows 下的个人整合版，把模型拉取、压缩阈值、记忆白名单和长会话卡顿缓解放进同一次注入。
> 本项目不保证长期跟进上游更新，Issue / PR 可能很慢。
>
> 如果你只需要其中一项，建议优先使用仍在维护的上游：
> - 模型拉取：[HHQ-666/zcode-model-puller](https://github.com/HHQ-666/zcode-model-puller)
> - 卡顿缓解：[ck-ys/zcode-lagfix](https://github.com/ck-ys/zcode-lagfix)
>
> 模型拉取部分源自 ZCode Model Puller （MIT）；卡顿缓解参考了 zcode-lagfix（MIT），
> 本地为独立精简实现，不 vendor 上游代码。

## 功能

### 模型拉取

- **注入按钮**：在自定义供应商的「+ 添加模型」旁新增「📐 压缩阈值」与「⚡️ 自动拉取模型」，顺序为「+ 添加模型 / 压缩阈值 / 自动拉取模型」，样式跟随原生按钮和深浅主题；智谱 / 内置账号供应商页不显示这两个按钮。
- **压缩阈值**：点击「📐 压缩阈值」可按真实窗口比例（40% / 50% / 60% / 70% / 80%）或固定阈值（128k / 200k / 256k / 272k）批量调整模型的自动压缩触发点；插件按 ZCode 公式反算并写入模型上下文窗口，支持单模型恢复与本供应商全部恢复。
- **双模式弹窗**：添加模式默认全不选、只允许勾选新模型；点「刷新已有参数」切到刷新模式，只允许勾选已有模型。
- **快速添加**：自动探测 `/v1/models`、`/models`，区分「已添加 / 新模型」，勾选保存后自动刷新列表。
- **刷新已有参数**：按接口元数据更新上下文窗口、思考档位、模态和工具能力，不增删模型；缺规则时自动补建。
- **无参数模型**：接口没返回参数的新模型仍可添加，只写模型清单，由 ZCode 使用默认值。
- **免 CORS**：拉取和读写配置走 Electron 主进程 IPC。
- **一键还原**：随时恢复官方原版 `app.asar`。

### 记忆白名单

- 在「设置 → 记忆」的工作区记忆开关下方新增一行「记忆白名单」摘要；开启后点「管理」在弹窗里勾选最近项目和已有记忆项目，支持搜索。弹窗默认显示名称胶囊，点右上角图标可切换到详细列表。
- 临时工作区（`~/.zcode\workspace` 下的路径）不会出现在列表中。
- 白名单保存在 `%USERPROFILE%\.zcode\cli\memory-whitelist.json`（只有开关和项目路径，不存记忆正文）。
- 首次打开时已有记忆的项目默认勾选；之后保存过手动选择就以保存结果为准。
- 未勾选的项目、临时对话始终不启用记忆；总开关关闭时白名单不生效，保持 ZCode 原行为。
- 开启白名单后，注入到 Agent 运行时 `resources/glm/zcode.cjs` 的一处判断会按当前工作区路径拦截记忆配置；新增/删除项目不会改动项目目录里的文件。
- 新增会话生效；已打开的旧会话可能需要重新进入。

### 卡顿缓解（默认全开，零 UI）

| 机制 | 做什么 | 关闭后 |
| --- | --- | --- |
| 合并刷新 | 把 120ms 内的连续投影通知合并成一次 trailing 刷新，流式输出时不再切碎主线程 | 立即恢复 ZCode 原本的刷新频率 |
| 大历史保护 | 会话超过 800 行且只加载了尾部时，拦住 `loadAllOlder()` 的后台全量补拉（问题导航的自动补齐） | 恢复原本的一次性全量补拉 |

不读写会话正文、不写文件、不联网、不开 CDP、不新增主进程 IPC。往上滚加载历史不受影响（走 `loadOlder` 单页加载，不拦）；打开分享会先给 15s 宽限，保证分享能补齐完整目录。

## 范围与取舍

这是个人使用的精简整合版：做模型拉取、压缩阈值、记忆白名单 + 两项卡顿缓解，不做角标、设置面板、滚动遮罩、日志泵、报告、检查更新、值守进程和实验性缓解。完整对照见 [`UPSTREAM.md`](UPSTREAM.md)。

## 环境要求

- Windows 10/11
- ZCode 桌面版（默认安装在 `%LOCALAPPDATA%\Programs\Zcode`）
- Python 3.10+
- Node.js 18+（提供 `node` / `npx`；首次注入会用 `npx` 下载 `@electron/asar`）

## 使用

```bat
python run.py --inject    :: 注入（模型拉取 + 压缩阈值 + 记忆白名单 + 卡顿缓解）
python run.py --restore   :: 还原 ZCode 原版
python run.py             :: 交互菜单
```

也可以直接双击 `start.bat` 打开菜单；带参数时等价于 `python run.py ...`。

- 注入/还原前请从托盘完全退出 ZCode。
- 注入流程：备份 → 解包 → 注入 → 重新打包 → 校验 → 替换，需要几分钟。
- 记忆白名单会额外写入 `resources/glm/zcode.cjs`，同一套备份/还原流程会一并处理。
- 两个前端脚本同进同退：都通过语法检查、都写进 renderer、`index.html` 两个入口都在，才替换 asar。
- 注入结束后自动清理临时目录 `%TEMP%\zcode_model_puller`。
- ZCode 不在默认位置时，用环境变量指定：`set ZCODE_APP=D:\path\to\Zcode`。

## 卡顿缓解：验证与开关

注入并完全重开 ZCode 后，默认已经生效。需要确认或临时关闭时，用 ZCode 的 DevTools
（`Ctrl+Shift+I`）打开 Console：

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

## 按钮工作流程

1. 在设置页找到当前供应商表单，读取 Base URL / API Key。
2. 通过主进程请求模型列表（自动探测 `/v1/models`、`/models` 等地址）。
3. 添加模式下默认全不选，只能勾选新模型；配置里已有的模型禁用勾选。
4. 点「刷新已有参数」切换到刷新模式，只能勾选已有且接口返回了元数据的模型。
5. 添加时写回 `personalModelIds` / `modelOrder`；只有接口返回了参数的模型才创建规则。
6. 接口提供元数据时同步写入上下文窗口、思考档位、模态和工具能力；自动触发官方刷新。
7. 刷新已有参数时会保留已设置的压缩阈值；若模型真实窗口变化导致阈值失效，则自动移除该上限。

### 压缩阈值

- ZCode 的自动压缩触发点由 `contextWindow` 与 `maxOutputTokens` 计算：`阈值 = 窗口 - 输出预留 - 13k 缓冲`。弹窗里选的是目标压缩阈值，保存时自动反算并写入 `properties.contextWindow`。
- 列表实时预览「真实窗口 / 当前阈值 / 调整后窗口 → 新阈值」；固定阈值只降不升，超过原窗口或不会更早触发时自动跳过并提示。
- 阈值记录保存在渲染端 localStorage（仅记录当前有上限的模型）；模型或供应商被删除后，下次打开弹窗、拉取或调整时会自动清理多余记录。
- 支持单模型「恢复」和「恢复本供应商」，恢复值来自记录的真实窗口，并在一次配置写入中完成。

## ZCode 升级后

升级会整包替换 `app.asar`，两块功能会一起消失。重新执行 `python run.py --inject` 即可；
本版本不包含自动重装守护。

## 备份与还原

首次注入会在工具目录下的 `.backup\` 中生成（不写入 ZCode 安装目录）：

- `.backup\app.asar.original.bak`
- `.backup\app.asar.unpacked.original.bak`
- `.backup\zcode.cjs.original.bak`（记忆白名单补丁对应的 Agent 运行时备份）

`python run.py --restore` 会把它们恢复为原始状态。删除 `.backup\` 后需先重装或修复 ZCode 才能再次注入。

还原只认本工具的备份，不做第三方注入的识别或共存处理。不要同时安装其他会改 `app.asar` 的插件。

## 项目结构

```text
zcode-optimize/
├── run.py                      # 命令行入口
├── start.bat                   # Windows 启动器
├── inject_tool.py              # Windows 注入 / 还原
├── zcode-model-puller.js       # 模型拉取按钮与交互
├── zcode-memory-whitelist.js   # 记忆页白名单卡片
├── zcode-optimize-core.js      # 卡顿缓解核心（渲染端）
├── tests/
│   ├── test_core.py            # 注入与纯函数测试
│   ├── optimize_core_smoke.mjs # 核心纯逻辑冒烟
│   ├── puller_ipc_smoke.mjs    # 主进程配置读写冒烟
│   ├── puller_context_smoke.mjs # 压缩阈值换算与清理冒烟
│   ├── memory_whitelist_smoke.mjs # 记忆白名单 IPC 冒烟
│   └── memory_runtime_smoke.mjs   # 记忆白名单运行时匹配冒烟
├── tools/check_upstream.py     # 只读检查上游更新
└── UPSTREAM.md                 # 上游台账与宿主契约
```

## 上游追踪

- 台账与宿主契约：[`UPSTREAM.md`](UPSTREAM.md)
- 只读检查：`python tools/check_upstream.py`；人工确认后 `--ack` 更新基线。
- 不自动合并、不提 PR、不开 issue。

## 注意

- 修改客户端文件存在风险，请确认备份已生成；异常时可 `--restore` 或重装 ZCode。
- 界面按钮写回 `provider_config.json` 时：会先取得与 ZCode 相同的 `.lock` 文件锁、写前备份到同目录 `provider_config.json.puller.bak`，并在 Windows 上对重命名做重试和回读校验，避免与官方保存并发时写丢；批量操作前仍建议手动复制一份。
- 仅支持 Windows；macOS 请使用上游版本。
- 供应商配置路径：`%USERPROFILE%\.zcode\v2\provider_config.json`。
- 卡顿缓解依赖 ZCode 内部 DOM 与 store 结构，大版本改版可能需要适配；找不到宿主时只停用优化，不影响客户端本身。

## 致谢

- [HHQ-666/zcode-model-puller](https://github.com/HHQ-666/zcode-model-puller)：模型拉取功能的来源。
- [ck-ys/zcode-lagfix](https://github.com/ck-ys/zcode-lagfix)：合并刷新、大历史保护的参考实现。
- 两个上游均为 MIT License，本仓库同样以 MIT 发布。

## License

MIT
