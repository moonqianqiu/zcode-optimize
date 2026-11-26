# ⚡️ ZCode Optimize（Windows 版）

一次 `app.asar` 注入，给 ZCode 增加两件事：

1. **自动拉取模型**：在自定义供应商里点一下按钮，拉取 `/models`、勾选后写回配置并刷新界面。
2. **长会话卡顿缓解**：合并高频刷新、拦住大历史会话的一次性全量补拉、滚动时临时去掉消息层遮罩。

<p align="center">
  <img src="./assets/model-list-and-button.png" alt="模型列表与自动拉取按钮" width="80%" />
</p>

> **个人项目，可能缺乏维护。** 这是一个 Windows 下的个人整合版，把模型拉取和长会话卡顿缓解放进同一次注入。
> 本项目不保证长期跟进上游更新，Issue / PR 可能很慢。
>
> 如果你只需要其中一项，建议优先使用仍在维护的上游：
> - 模型拉取：[HHQ-666/zcode-model-puller](https://github.com/HHQ-666/zcode-model-puller)
> - 卡顿缓解：[ck-ys/zcode-lagfix](https://github.com/ck-ys/zcode-lagfix)
>
> 模型拉取部分源自 ZCode Model Puller 的 Windows 精简版；卡顿缓解参考了 zcode-lagfix（MIT），
> 本地为自研实现，不 vendor 上游代码。

## 功能

### 模型拉取

- **注入按钮**：在「+ 添加模型」旁新增「⚡️ 自动拉取模型」，样式跟随原生按钮和深浅主题。
- **双模式弹窗**：添加模式默认全不选、只允许勾选新模型；点「刷新已有参数」切到刷新模式，只允许勾选已有模型。
- **快速添加**：自动探测 `/v1/models`、`/models`，区分「已添加 / 新模型」，勾选保存后自动刷新列表。
- **刷新已有参数**：按接口元数据更新上下文窗口、思考档位、模态和工具能力，不增删模型；缺规则时自动补建。
- **无参数模型**：接口没返回参数的新模型仍可添加，只写模型清单，由 ZCode 使用默认值。
- **免 CORS**：拉取和读写配置走 Electron 主进程 IPC。
- **一键还原**：随时恢复官方原版 `app.asar`。

### 卡顿缓解（默认全开，零 UI）

| 机制 | 做什么 | 关闭后 |
| --- | --- | --- |
| 合并刷新 | 把 120ms 内的连续投影通知合并成一次 trailing 刷新，流式输出时不再切碎主线程 | 立即恢复 ZCode 原本的刷新频率 |
| 大历史保护 | 会话超过 800 行且只加载了尾部时，拦住 `loadAllOlder()` 的后台全量补拉 | 恢复原本的一次性全量补拉 |
| 滚动期关遮罩 | 时间线滚动时临时去掉消息层上下渐隐，停滚 180ms 后恢复 | 滚动时照常维护遮罩 |

不读写会话正文、不写文件、不联网、不开 CDP、不新增主进程 IPC。往上滚加载历史不受影响（走 `loadOlder` 单页加载，不拦）。

## 范围与取舍

这是个人使用的精简整合版：只做模型拉取 + 三项卡顿缓解，不做角标、设置面板、日志泵、报告、检查更新、值守进程和实验性缓解。完整对照见 [`UPSTREAM.md`](UPSTREAM.md)。

## 环境要求

- Windows 10/11
- ZCode 桌面版（默认安装在 `%LOCALAPPDATA%\Programs\Zcode`）
- Python 3.10+
- Node.js 18+（提供 `node` / `npx`；首次注入会用 `npx` 下载 `@electron/asar`）

## 使用

```bat
python run.py --inject    :: 注入（模型拉取 + 卡顿缓解）
python run.py --restore   :: 还原 ZCode 原版
python run.py             :: 交互菜单
```

也可以直接双击 `start.bat` 打开菜单；带参数时等价于 `python run.py ...`。

- 注入/还原前请从托盘完全退出 ZCode。
- 注入流程：备份 → 解包 → 注入 → 重新打包 → 校验 → 替换，需要几分钟。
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
//   scrollMask: { attached: true, active: false },
//   settings: { throttleOn: true, throttleMs: 120, bigSessionOn: true, scrollMaskOn: true },
//   missedReason: "" }
```

判断是否在合并：`throttle.hits` 在涨，`throttle.flushes` 明显小于 `hits`。

```js
__zcodeOptimizeOff()                        // 关闭并持久化
__zcodeOptimizeOff({ resumeHistory: true })  // 关闭，并补一次之前被拦的全量历史
__zcodeOptimizeOn()                          // 恢复默认全开
```

- 关闭/开启会写入 localStorage，其它窗口通过 `storage` 事件同步。
- `attached` 表示是否找到会话 store；只开滚动遮罩时它会是 `false`，此时看 `scrollMask.attached`。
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

## ZCode 升级后

升级会整包替换 `app.asar`，两块功能会一起消失。重新执行 `python run.py --inject` 即可；
本版本不包含自动重装守护。

## 备份与还原

首次注入会在工具目录下的 `.backup\` 中生成（不写入 ZCode 安装目录）：

- `.backup\app.asar.original.bak`
- `.backup\app.asar.unpacked.original.bak`

`python run.py --restore` 会把两者恢复为原始状态。删除 `.backup\` 后需先重装或修复 ZCode 才能再次注入。

还原只认本工具的备份，不做第三方注入的识别或共存处理。不要同时安装其他会改 `app.asar` 的插件。

## 项目结构

```text
zcode-optimize/
├── run.py                      # 命令行入口
├── start.bat                   # Windows 启动器
├── inject_tool.py              # Windows 注入 / 还原
├── zcode-model-puller.js       # 模型拉取按钮与交互
├── zcode-optimize-core.js      # 卡顿缓解核心（渲染端）
├── tests/
│   ├── test_core.py            # 注入与纯函数测试
│   └── optimize_core_smoke.mjs # 核心纯逻辑冒烟
├── tools/check_upstream.py     # 只读检查上游更新
└── UPSTREAM.md                 # 上游台账与宿主契约
```

## 上游追踪

- 台账与宿主契约：[`UPSTREAM.md`](UPSTREAM.md)
- 只读检查：`python tools/check_upstream.py`；人工确认后 `--ack` 更新基线。
- 不自动合并、不提 PR、不开 issue。

## 注意

- 修改客户端文件存在风险，请确认备份已生成；异常时可 `--restore` 或重装 ZCode。
- 界面按钮写回 `provider_config.json` 时不会生成时间戳备份，批量操作前建议手动复制一份。
- 仅支持 Windows；macOS 请使用上游版本。
- 供应商配置路径：`%USERPROFILE%\.zcode\v2\provider_config.json`。
- 卡顿缓解依赖 ZCode 内部 DOM 与 store 结构，大版本改版可能需要适配；找不到宿主时只停用优化，不影响客户端本身。

## 致谢

- [HHQ-666/zcode-model-puller](https://github.com/HHQ-666/zcode-model-puller)：模型拉取功能的来源。
- [ck-ys/zcode-lagfix](https://github.com/ck-ys/zcode-lagfix)：合并刷新、大历史保护、滚动期关遮罩的参考实现；本仓库只吸收机制，不复制其代码。
- 两个上游均为 MIT License，本仓库同样以 MIT 发布。

## License

MIT
