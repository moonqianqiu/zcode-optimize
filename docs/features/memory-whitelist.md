# 记忆白名单

在 ZCode「设置 → 记忆」页增加白名单能力：总开关开启后，只让指定项目使用工作区记忆；临时对话始终不启用。

## 入口与交互

- 记忆页「工作区记忆」总开关下方显示一行「记忆白名单」摘要。
- 摘要行包含「已选 N 个项目」、齿轮图标（管理）和右侧白名单开关。
- 点齿轮打开管理弹窗：
  - 默认显示**名称胶囊**：点击胶囊即选中/取消，选中态浅蓝底 + 小勾；
  - 右上角图标可切换到**详细列表**：显示项目名、路径、是否有记忆、右侧开关；
  - 支持搜索，改动 220ms 防抖自动保存。

## 项目来源

- 项目名和根目录来自 ZCode 的 `%USERPROFILE%\.zcode\v2\tasks-index.sqlite` 的 `projects` / `project_roots`。
- 没有选择源文件夹、ZCode 自动分配 `~/.zcode\workspace\<uuid>` 目录的正式项目也会显示。
- 只有不在 ZCode 项目库里的临时 workspace 路径才会被忽略。
- 显示的是项目名（如 `招标QA系统项目`），不是目录名。

## 默认选中与保存

- 白名单关闭时保持 ZCode 原行为：所有工作区都可使用记忆。
- 首次打开时，已有记忆的项目默认勾选。
- 手动保存后写入 `initialized: true`，之后完全以保存结果为准；手动取消勾选不会被重新选中。
- 状态保存在 `%USERPROFILE%\.zcode\cli\memory-whitelist.json`：

```json
{
  "version": 1,
  "enabled": true,
  "projects": ["D:\\path\\project-a"],
  "initialized": true,
  "updatedAt": 1766400000000
}
```

## 生效范围

- 只影响新会话；已打开的旧会话可能需要重新进入。
- 未勾选的项目和临时对话不注入记忆。
- 总开关关闭时，白名单不生效。
- 运行时在 `resources/glm/zcode.cjs` 的会话配置中按当前 `workspacePath` 判断是否放行记忆。
