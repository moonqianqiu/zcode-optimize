# 📚 文档索引

本目录存放功能细节、使用流程和维护记录；根目录 [`README.md`](../README.md) 只保留项目简介、快速开始和功能导航。

## 功能文档

| 功能 | 说明 | 文档 |
| --- | --- | --- |
| 自动拉取模型 | 自定义供应商一键拉取 `/models`、勾选写回配置 | [模型拉取](features/model-puller.md) |
| 压缩阈值 | 按真实窗口或固定阈值提前触发自动压缩 | [压缩阈值](features/compression-threshold.md) |
| 记忆白名单 | 只让指定项目启用工作区记忆 | [记忆白名单](features/memory-whitelist.md) |
| 卡顿缓解 | 合并高频刷新、拦住大历史一次性补拉 | [卡顿缓解](features/lagfix.md) |

## 使用与维护

| 文档 | 内容 |
| --- | --- |
| [注入、还原与备份](usage/injection.md) | 环境要求、注入/还原流程、备份位置、升级与注意事项 |
| [开发与测试](development.md) | 项目结构、测试命令、文件职责 |
| [上游追踪](upstream.md) | 上游基线、宿主契约、吸收记录 |

## 文档约定

- `README.md`：入口、快速开始、功能导航，不堆细节。
- `docs/features/`：单个功能的完整说明，按功能拆文件。
- `docs/usage/`：安装、注入、还原、备份等操作流程。
- `docs/development.md`：代码结构、测试和日常维护。
- `docs/upstream.md`：上游基线、宿主契约和吸收记录。
