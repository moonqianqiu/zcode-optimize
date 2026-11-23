# ⚡️ ZCode Model Puller（Windows 版）

为 ZCode 自定义供应商注入「⚡️ 自动拉取模型」按钮：点一下拉取供应商的模型列表，勾选后直接写回配置并刷新界面。

<p align="center">
  <img src="./assets/model-list-and-button.png" alt="模型列表与自动拉取按钮" width="80%" />
</p>

## 功能

- **注入按钮**：在「+ 添加模型」旁新增「⚡️ 自动拉取模型」，样式跟随原生按钮和深浅主题。
- **双模式弹窗**：添加模式默认全不选、只允许勾选新模型；点「刷新已有参数」切到刷新模式，只允许勾选已有模型；每次切换都会清空选择。
- **快速添加模型**：点按钮 → 自动拉取供应商 `/models` → 智能区分「已添加 / 新模型」→ 勾选保存 → 自动刷新列表。
- **刷新已有参数**：在刷新模式里勾选模型，底部按钮变为「刷新模型参数」，按接口元数据更新上下文/思考档位/能力，不增删模型；缺少模型规则时自动补建。
- **无参数模型**：接口没返回参数的新模型仍可添加，但只写入模型清单，不创建模型规则，由 ZCode 使用默认值；弹窗会标「新模型 · 无参数」并提示。
- **免 CORS**：拉取和读写配置走 Electron 主进程 IPC，不受浏览器跨域限制。
- **一键还原**：随时恢复官方原版 `app.asar`。

不包含命令行同步等额外功能；所有模型拉取与写回都在注入的界面按钮里完成。

## 环境要求

- Windows 10/11
- ZCode 桌面版（默认安装在 `%LOCALAPPDATA%\Programs\Zcode`）
- Python 3.10+
- Node.js 18+（提供 `node` / `npx`；首次注入会用 `npx` 下载 `@electron/asar`）

## 使用

```bat
python run.py --inject    :: 注入按钮
python run.py --restore   :: 还原 ZCode 原版
python run.py             :: 交互菜单
```

也可以直接双击 `start.bat` 打开菜单；带参数时等价于 `python run.py ...`：

```bat
start.bat --inject
```

- 注入/还原前请从托盘完全退出 ZCode。
- 注入流程：备份 → 解包 → 注入 → 重新打包 → 校验 → 替换，需要几分钟。
- 注入结束后自动清理临时目录 `%TEMP%\zcode_model_puller`（成功或失败都会清理）。
- 交互菜单输入 `q`（不区分大小写）退出。
- ZCode 不在默认位置时，用环境变量指定：`set ZCODE_APP=D:\path\to\Zcode`。

## 按钮工作流程

1. 在设置页找到当前供应商表单，读取 Base URL / API Key。
2. 通过主进程请求模型列表（自动探测 `/v1/models`、`/models` 等地址）。
3. 添加模式下默认全不选，只能勾选新模型；配置里已有的模型禁用勾选。
4. 点「刷新已有参数」切换到刷新模式（选择清空），只能勾选已有且接口返回了元数据的模型；点「返回添加新模型」切回。
5. 添加时写回 `personalModelIds` / `modelOrder`；只有接口返回了参数的模型才创建规则。刷新时只更新已有规则的参数，缺规则会自动补建。
6. 接口提供元数据时同步写入上下文窗口、思考档位、模态和工具能力（兼容 OpenAI、Anthropic、llama.cpp 等常见字段）；自动触发官方刷新。

## ZCode 升级后

升级会整包替换 `app.asar`，按钮消失属于正常现象。重新执行 `python run.py --inject` 即可；本版本不包含自动重装守护。

## 备份与还原

首次注入会在工具目录下的 `.backup\` 中生成（不写入 ZCode 安装目录）：

- `.backup\app.asar.original.bak`
- `.backup\app.asar.unpacked.original.bak`

`python run.py --restore` 会把两者恢复为原始状态。删除 `.backup\` 后需先重装或修复 ZCode 才能再次注入。

## 项目结构

```text
zcode-model-puller/
├── run.py                  # 命令行入口
├── start.bat               # Windows 启动器（双击打开菜单）
├── inject_tool.py          # Windows 注入 / 还原
├── zcode-model-puller.js   # 注入到前端的按钮与交互
├── tests/test_core.py      # 纯函数测试
└── .github/workflows/      # CI（pytest + node --check）
```

## 注意

- 修改客户端文件存在风险，请确认备份已生成；异常时可 `--restore` 或重装 ZCode。
- 界面按钮写回 `provider_config.json` 时不会生成时间戳备份，批量操作前建议手动复制一份。
- 仅支持 Windows；macOS 请使用上游版本。
- 供应商配置路径：`%USERPROFILE%\.zcode\v2\provider_config.json`。

## License

MIT
