# ⚡️ ZCode Optimize（Windows 版）

一次注入（`app.asar` + Agent 运行时 `zcode.cjs`），给 ZCode 增加四件事：

1. **自动拉取模型**：自定义供应商一键拉取 `/models`、勾选后写回配置并刷新界面。
2. **批量调整压缩阈值**：按真实窗口比例或固定阈值设置自动压缩触发点，提前压缩以保护模型注意力。
3. **记忆白名单**：记忆页新增白名单开关，只让指定项目启用工作区记忆，临时对话始终不启用。
4. **长会话卡顿缓解**：合并高频刷新、拦住大历史会话的一次性全量补拉。

<p align="center">
  <img src="./assets/model-list-and-button.png" alt="模型列表与自动拉取按钮" width="80%" />
</p>

> **个人项目，可能缺乏维护。** 这是一个 Windows 下的个人整合版。
> 本项目不保证长期跟进上游更新，Issue / PR 可能很慢。
>
> 如果你只需要其中一项，建议优先使用仍在维护的上游：
> - 模型拉取：[HHQ-666/zcode-model-puller](https://github.com/HHQ-666/zcode-model-puller)
> - 卡顿缓解：[ck-ys/zcode-lagfix](https://github.com/ck-ys/zcode-lagfix)
>
> 模型拉取部分源自 ZCode Model Puller（MIT）；卡顿缓解参考了 zcode-lagfix（MIT），本地为独立精简实现，不 vendor 上游代码。

## 快速开始

**环境**：Windows 10/11、ZCode 桌面版、Python 3.10+、Node.js 18+。

```bat
python run.py --inject    :: 注入（模型拉取 + 压缩阈值 + 记忆白名单 + 卡顿缓解）
python run.py --restore   :: 还原 ZCode 原版
python run.py             :: 交互菜单
```

- 注入/还原前请从托盘完全退出 ZCode。
- 注入流程：备份 → 解包 → 注入 → 重新打包 → 校验 → 替换，需要几分钟。
- 详细流程、备份位置和注意事项见 [注入、还原与备份](docs/usage/injection.md)。
- ZCode 不在默认位置时，用环境变量指定：`set ZCODE_APP=D:\path\to\Zcode`。

## 功能

| 功能 | 说明 | 文档 |
| --- | --- | --- |
| 自动拉取模型 | 从 `/models` 拉取、勾选写回配置并刷新 | [模型拉取](docs/features/model-puller.md) |
| 压缩阈值 | 按真实窗口比例或固定阈值提前触发自动压缩 | [压缩阈值](docs/features/compression-threshold.md) |
| 记忆白名单 | 只让指定项目启用工作区记忆 | [记忆白名单](docs/features/memory-whitelist.md) |
| 卡顿缓解 | 合并刷新、大历史保护，默认全开、零 UI | [卡顿缓解](docs/features/lagfix.md) |

模型拉取按钮顺序为 `[+ 添加模型] [📐 压缩阈值] [⚡️ 自动拉取模型]`，智谱 / 内置账号供应商页不显示这两个按钮。

## 文档

- [文档索引](docs/README.md)
- [注入、还原与备份](docs/usage/injection.md)
- [开发与测试](docs/development.md)
- [上游追踪](docs/upstream.md)

## 注意

- 修改客户端文件存在风险，请确认备份已生成；异常时可 `--restore` 或重装 ZCode。
- 记忆白名单会额外修改 `resources/glm/zcode.cjs`，同一套备份/还原流程会一并处理。
- 仅支持 Windows；macOS 请使用上游版本。
- 供应商配置 `provider_config.json` 的写入带文件锁、`.puller.bak` 备份、重命名重试和回读校验。

## 致谢

- [HHQ-666/zcode-model-puller](https://github.com/HHQ-666/zcode-model-puller)：模型拉取功能的来源。
- [ck-ys/zcode-lagfix](https://github.com/ck-ys/zcode-lagfix)：合并刷新、大历史保护的参考实现。
- 两个上游均为 MIT License，本仓库同样以 MIT 发布。

## License

MIT
