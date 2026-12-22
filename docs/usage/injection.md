# 注入、还原与备份

## 环境要求

- Windows 10/11
- ZCode 桌面版（默认安装在 `%LOCALAPPDATA%\Programs\Zcode`）
- Python 3.10+
- Node.js 18+（提供 `node` / `npx`；首次注入会用 `npx` 下载 `@electron/asar`）

## 命令

```bat
python run.py --inject    :: 注入（模型拉取 + 压缩阈值 + 记忆白名单 + 卡顿缓解）
python run.py --restore   :: 还原 ZCode 原版
python run.py             :: 交互菜单
```

也可以直接双击 `start.bat` 打开菜单；带参数时等价于 `python run.py ...`。

## 注入流程

1. 从托盘完全退出 ZCode。
2. 运行 `python run.py --inject`。
3. 流程：备份 → 解包 → 注入 → 重新打包 → 校验 → 替换，需要几分钟。
4. 注入结束后重新打开 ZCode。

注意事项：

- 注入/还原前必须完全退出 ZCode。
- 记忆白名单会额外写入 `resources/glm/zcode.cjs`，同一套备份/还原流程会一并处理。
- 前端脚本和主进程/预加载补丁会一起校验（语法、IPC、资源入口、原生模块 unpacked）后才替换 asar。
- 注入结束后自动清理临时目录 `%TEMP%\zcode_model_puller`。
- ZCode 不在默认位置时，用环境变量指定：`set ZCODE_APP=D:\path\to\Zcode`。
- 修改客户端文件存在风险，批量操作前建议手动复制一份配置。

## 备份与还原

首次注入会在工具目录下的 `.backup\` 中生成（不写入 ZCode 安装目录）：

- `.backup\app.asar.original.bak`
- `.backup\app.asar.unpacked.original.bak`
- `.backup\zcode.cjs.original.bak`（记忆白名单补丁对应的 Agent 运行时备份）

`python run.py --restore` 会把它们恢复为原始状态。删除 `.backup\` 后需先重装或修复 ZCode 才能再次注入。

还原只认本工具的备份，不做第三方注入的识别或共存处理。不要同时安装其他会改 `app.asar` 的插件。

## ZCode 升级后

升级会整包替换 `app.asar` 和 `zcode.cjs`，功能会一起消失。重新执行 `python run.py --inject` 即可；本版本不包含自动重装守护。

## 其他注意

- 仅支持 Windows；macOS 请使用上游版本。
- 供应商配置路径：`%USERPROFILE%\.zcode\v2\provider_config.json`。
- 界面写回 `provider_config.json` 时会取得与 ZCode 相同的 `.lock` 文件锁、写前备份到同目录 `provider_config.json.puller.bak`，并对 Windows 重命名做重试和回读校验。
- 卡顿缓解依赖 ZCode 内部 DOM 与 store 结构，大版本改版可能需要适配；找不到宿主时只停用优化，不影响客户端本身。
