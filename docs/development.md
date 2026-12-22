# 开发与测试

## 项目结构

```text
zcode-optimize/
├── run.py                      # 命令行入口
├── start.bat                   # Windows 启动器
├── inject_tool.py              # Windows 注入 / 还原
├── zcode-model-puller.js       # 模型拉取按钮与交互
├── zcode-memory-whitelist.js   # 记忆页白名单卡片
├── zcode-optimize-core.js      # 卡顿缓解核心（渲染端）
├── docs/                       # 文档
│   ├── README.md               # 文档索引
│   ├── features/               # 功能说明
│   ├── usage/                  # 使用与备份
│   └── upstream.md             # 上游台账与宿主契约
├── tests/
│   ├── test_core.py            # 注入与纯函数测试
│   ├── optimize_core_smoke.mjs # 核心纯逻辑冒烟
│   ├── puller_ipc_smoke.mjs    # 主进程配置读写冒烟
│   ├── puller_context_smoke.mjs # 压缩阈值换算与清理冒烟
│   ├── memory_whitelist_smoke.mjs # 记忆白名单 IPC 冒烟
│   └── memory_runtime_smoke.mjs   # 记忆白名单运行时匹配冒烟
├── tools/check_upstream.py     # 只读检查上游更新
└── .upstream.json              # 上游基线
```

## 测试

Node 冒烟：

```bat
node --check zcode-model-puller.js
node --check zcode-memory-whitelist.js
node tests/puller_context_smoke.mjs zcode-model-puller.js
node tests/optimize_core_smoke.mjs
```

主进程/预加载补丁冒烟需要先生成 main patch 文件，再运行：

```bat
python -c "import inject_tool; open('%TEMP%/main-patch.js','w',encoding='utf-8').write(inject_tool.build_main_patch('ipc'))"
node tests/puller_ipc_smoke.mjs "%TEMP%/main-patch.js" "%TEMP%/zcode-test-home"
```

Python 测试：

```bat
python -m pytest tests/test_core.py -q
```

> 本机可能没有 pytest；可用最小夹具直接调用 `tests/test_core.py` 中的 `test_*` 函数。测试不访问网络、不修改真实 `app.asar`。

## 维护约定

- 前端脚本与主进程补丁必须同时通过语法检查；任何一边失败都不能替换 `app.asar`。
- 修改注入锚点（`SaveMcpToUserDirectory`、`contextBridge.exposeInMainWorld`、`zcode.cjs` 记忆开关）后，必须同步更新 `tests/test_core.py`。
- 上游变化记录在 [upstream.md](upstream.md)，不自动合并、不提 PR、不开 issue。
