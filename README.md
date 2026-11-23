# ⚡️ ZCode Model Puller（Windows 版）

为 ZCode 自定义供应商注入「⚡️ 自动拉取模型」按钮，或用命令行批量同步模型列表。

> 本分支是上游项目的 **Windows-only 精简版**：移除 macOS 支持与更新守护（watch），只保留注入、还原、CLI 同步和连通测试。

<p align="center">
  <img src="./assets/model-list-and-button.png" alt="模型列表与自动拉取按钮" width="80%" />
</p>

## 功能

- **一键注入**：在「+ 添加模型」旁新增按钮，拉取供应商模型列表，勾选后直接写回配置。
- **命令行同步**：`python run.py --sync`，无需修改客户端。
- **一键还原**：`python run.py --restore`，恢复官方原版 `app.asar`。
- **连通测试**：`python run.py --test`，验证任意 Base URL / API Key。

## 环境要求

- Windows 10/11
- ZCode 桌面版（默认安装在 `%LOCALAPPDATA%\Programs\Zcode`）
- Python 3.10+
- Node.js 18+（提供 `node` / `npx`；首次注入会用 `npx` 下载 `@electron/asar`）

## 使用

```bat
python run.py --sync      :: 命令行同步模型列表
python run.py --inject    :: 注入「自动拉取模型」按钮
python run.py --restore   :: 还原 ZCode 原版
python run.py --test      :: 测试 URL / API Key
python run.py             :: 交互菜单
```

- 注入/还原前请从托盘完全退出 ZCode。
- 注入流程：备份 → 解包 → 注入 → 重新打包 → 校验 → 替换，需要几分钟。
- ZCode 不在默认位置时，用环境变量指定：`set ZCODE_APP=D:\path\to\Zcode`。

## ZCode 升级后

升级会整包替换 `app.asar`，按钮消失属于正常现象。重新执行 `python run.py --inject` 即可；本版本不包含自动重装守护。

## 备份与还原

首次注入会在 `<ZCode 安装目录>\resources\` 下生成：

- `app.asar.original.bak`
- `app.asar.unpacked.original.bak`

`python run.py --restore` 会把两者恢复为原始状态。

## 项目结构

```text
zcode-model-puller/
├── run.py                  # 命令行入口
├── zcode_sync.py           # 配置读写、模型拉取、CLI 同步
├── inject_tool.py          # Windows 注入 / 还原
├── zcode-model-puller.js   # 注入到前端的 UI 脚本
├── tests/test_core.py      # 纯函数测试
└── .github/workflows/      # CI（pytest + node --check）
```

## 注意

- 修改客户端文件存在风险，请确认备份已生成；异常时可 `--restore` 或重装 ZCode。
- 仅支持 Windows；macOS 请使用上游版本。
- 供应商配置路径：`%USERPROFILE%\.zcode\v2\provider_config.json`。

## License

MIT
