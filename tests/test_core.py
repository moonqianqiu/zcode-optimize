# 核心纯函数测试：不访问网络、不依赖本机安装 ZCode、不修改真实 app.asar。
import json
import shutil
import struct
import subprocess

import inject_tool


def _write_asar(path, files, pickle_format=True):
    """生成一个最小可读的 asar，用于验证头部解析与单文件读取。"""
    entries = {}
    payload = b""
    offset = 0
    for rel in sorted(files):
        data = files[rel].encode("utf-8")
        node = entries
        parts = rel.split("/")
        for part in parts[:-1]:
            node = node.setdefault(part, {"files": {}})["files"]
        node[parts[-1]] = {"size": len(data), "offset": str(offset)}
        payload += data
        offset += len(data)

    raw = json.dumps({"files": entries}).encode("utf-8")
    padding = b"\x00" * ((-len(raw)) % 4)
    if pickle_format:
        padded = raw + padding
        block = struct.pack("<II", 4 + len(padded), len(raw)) + padded
    else:
        block = raw + padding
    path.write_bytes(struct.pack("<II", 4, len(block)) + block + payload)
    return 8 + len(block)


def test_read_header_supports_both_layouts(tmp_path):
    files = {"out/main/index.js": "main()"}
    for pickle_format in (True, False):
        path = tmp_path / f"app-{pickle_format}.asar"
        base = _write_asar(path, files, pickle_format=pickle_format)
        header, parsed_base = inject_tool.read_asar_header(path)
        assert parsed_base == base
        assert inject_tool.collect_asar_files(header)["out/main/index.js"]["size"] == len("main()")


def test_read_file_from_asar_uses_correct_base(tmp_path):
    content = "中文内容 abc"
    path = tmp_path / "app.asar"
    _write_asar(path, {"out/renderer/index.html": content})
    assert inject_tool.read_file_from_asar(path, "out/renderer/index.html") == content
    assert inject_tool.read_file_from_asar(path, "out/missing.js") == ""


def test_asar_has_marker(tmp_path):
    clean = tmp_path / "clean.asar"
    injected = tmp_path / "injected.asar"
    _write_asar(clean, {"out/main/index.js": "x"})
    _write_asar(injected, {"out/renderer/zcode-model-puller.js": "x"})
    assert not inject_tool.asar_has_marker(clean)
    assert inject_tool.asar_has_marker(injected)


def test_find_app_dir(tmp_path):
    app = tmp_path / "custom" / "Zcode"
    (app / "resources").mkdir(parents=True)
    (app / "resources" / "app.asar").write_bytes(b"x")

    assert inject_tool.find_app_dir({"ZCODE_APP": str(app)}) == app
    assert inject_tool.find_app_dir({"LOCALAPPDATA": str(tmp_path / "empty")}) is None

    default = tmp_path / "local" / "Programs" / "Zcode"
    (default / "resources").mkdir(parents=True)
    (default / "resources" / "app.asar").write_bytes(b"x")
    assert inject_tool.find_app_dir({"LOCALAPPDATA": str(tmp_path / "local")}) == default


def test_derive_main_anchor():
    ipc_var, anchor = inject_tool.derive_main_anchor("xx.handle(yy.SaveMcpToUserDirectory,()=>{})")
    assert ipc_var == "xx"
    assert anchor == "xx.handle(yy.SaveMcpToUserDirectory"
    assert inject_tool.derive_main_anchor("no anchor") == (None, None)


def test_derive_preload_anchor():
    content = (
        'e.contextBridge.exposeInMainWorld("zcode",{a:1});'
        "a.ipcRenderer.invoke('x');a.ipcRenderer.invoke('y');b.ipcRenderer.invoke('z');"
    )
    bridge_var, ipc_var, anchor = inject_tool.derive_preload_anchor(content)
    assert bridge_var == "e"
    assert ipc_var == "a"
    assert anchor == 'e.contextBridge.exposeInMainWorld("zcode",{'
    assert inject_tool.derive_preload_anchor("nothing") == (None, None, None)


def test_build_patches():
    main_patch = inject_tool.build_main_patch("ipc")
    assert 'ipc.handle("zcode:puller:read-provider-config"' in main_patch
    assert 'ipc.handle("zcode:puller:fetch-models-from-url"' in main_patch
    assert 'ipc.handle("zcode:memory:get-whitelist"' in main_patch
    assert 'ipc.handle("zcode:memory:set-whitelist"' in main_patch
    # 模型元数据随拉取结果一起返回，供前端自动填充上下文/思考档位/能力
    assert "context_window" in main_patch
    assert "reasoning_levels" in main_patch
    assert "meta:meta" in main_patch
    preload_patch = inject_tool.build_preload_patch("ipc")
    assert 'ipc.ipcRenderer.invoke("zcode:puller:write-provider-config"' in preload_patch
    assert 'ipc.ipcRenderer.invoke("zcode:memory:get-whitelist"' in preload_patch
    assert 'ipc.ipcRenderer.invoke("zcode:memory:set-whitelist"' in preload_patch
    assert "readProviderConfigFile" in preload_patch
    assert "revision:n" in preload_patch
    # 读写配置带锁、重试、备份与回读校验
    assert "provider_config.json" in main_patch
    assert ".lock" in main_patch
    assert "conflict:!0" in main_patch
    assert "puller.bak" in main_patch
    assert "memory-whitelist.json" in main_patch


def test_patch_replace_is_idempotent():
    main = 'x.handle(y.SaveMcpToUserDirectory,()=>{});'
    once = inject_tool.patch_main_content(main)
    assert inject_tool.MAIN_PATCH_MARKER in once
    assert inject_tool.patch_main_content(once) == once

    preload = (
        'e.contextBridge.exposeInMainWorld("zcode",{a:1});'
        "a.ipcRenderer.invoke('x');a.ipcRenderer.invoke('y');b.ipcRenderer.invoke('z');"
    )
    patched, ipc_var = inject_tool.patch_preload_content(preload)
    assert ipc_var == "a"
    assert inject_tool.PRELOAD_PATCH_MARKER in patched
    again, _ = inject_tool.patch_preload_content(patched)
    assert again == patched


def test_main_patch_runtime_roundtrip(tmp_path):
    node = shutil.which("node")
    if not node:
        return
    patch_file = tmp_path / "main-patch.js"
    patch_file.write_text(inject_tool.build_main_patch("ipc"), encoding="utf-8")
    home = tmp_path / "home"
    smoke = inject_tool.SCRIPT_DIR / "tests" / "puller_ipc_smoke.mjs"
    res = subprocess.run(
        [node, str(smoke), str(patch_file), str(home)],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60,
    )
    assert res.returncode == 0, res.stderr or res.stdout


def test_puller_scoped_to_custom_provider():
    src = inject_tool.PULLER_JS_FILE.read_text(encoding="utf-8")
    assert "SETTINGS_FORM_SELECTOR" in src
    assert "findFormScope(addModelBtn)" in src
    assert "仅自定义供应商支持自动拉取模型" in src
    assert "commitProviderConfig" in src
    # 压缩阈值按钮与原生按钮同排，顺序：[+ 添加模型] [压缩阈值] [自动拉取模型]
    assert "zcode-context-limit-btn" in src
    assert "addModelBtn.after(contextBtn, pullBtn)" in src
    assert "openContextThresholdModal" in src
    assert "reconcileLimitState" in src
    assert "恢复本供应商" in src


def test_memory_whitelist_wiring():
    src = inject_tool.MEMORY_JS_FILE.read_text(encoding="utf-8")
    assert 'data-testid="settings-memory-switch"' in src
    assert "getMemoryWhitelist" in src
    assert "setMemoryWhitelist" in src
    assert "临时对话始终不启用" in src
    main_patch = inject_tool.build_main_patch("ipc")
    assert "memory-whitelist.json" in main_patch
    assert "recentProjects" in main_patch
    assert "lastWorkspaceSession" in main_patch
    assert "tasks-index.sqlite" in main_patch
    assert "project_roots" in main_patch
    preload_patch = inject_tool.build_preload_patch("ipc")
    assert "getMemoryWhitelist" in preload_patch
    assert "setMemoryWhitelist" in preload_patch


def test_memory_whitelist_ipc_runtime(tmp_path):
    node = shutil.which("node")
    if not node:
        return
    patch_file = tmp_path / "main-patch.js"
    patch_file.write_text(inject_tool.build_main_patch("ipc"), encoding="utf-8")
    home = tmp_path / "home"
    smoke = inject_tool.SCRIPT_DIR / "tests" / "memory_whitelist_smoke.mjs"
    res = subprocess.run(
        [node, str(smoke), str(patch_file), str(home)],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60,
    )
    assert res.returncode == 0, res.stderr or res.stdout


def test_memory_runtime_helper(tmp_path):
    node = shutil.which("node")
    if not node:
        return
    helper = tmp_path / "runtime-helper.js"
    helper.write_text(inject_tool.ZCODE_RUNTIME_HELPER, encoding="utf-8")
    home = tmp_path / "home"
    smoke = inject_tool.SCRIPT_DIR / "tests" / "memory_runtime_smoke.mjs"
    res = subprocess.run(
        [node, str(smoke), str(helper), str(home)],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60,
    )
    assert res.returncode == 0, res.stderr or res.stdout


def test_zcode_runtime_patch():
    sample = (
        '#!/usr/bin/env node\n"use strict";\n'
        'function build(i,c){return {...i.memoryEnabled?{}:{memory:{enabled:!1}},workingDirectory:c.workspacePath}}\n'
    )
    patched = inject_tool.patch_zcode_content(sample)
    assert inject_tool.ZCODE_RUNTIME_MARKER in patched
    assert "__zcodeMemoryWhitelistAllows(c.workspacePath)" in patched
    assert inject_tool.patch_zcode_content(patched) == patched

    try:
        inject_tool.patch_zcode_content('const x = { memoryEnabled: true };')
    except ValueError:
        pass
    else:
        raise AssertionError("缺少记忆开关锚点时应当报错")


def test_context_threshold_math_runtime():
    node = shutil.which("node")
    if not node:
        return
    smoke = inject_tool.SCRIPT_DIR / "tests" / "puller_context_smoke.mjs"
    res = subprocess.run(
        [node, str(smoke), str(inject_tool.PULLER_JS_FILE)],
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60,
    )
    assert res.returncode == 0, res.stderr or res.stdout


def test_cleanup_temp(tmp_path, monkeypatch):
    tmp = tmp_path / "zcode_model_puller"
    monkeypatch.setattr(inject_tool, "TMP_DIR", tmp)
    (tmp / "extract").mkdir(parents=True)
    inject_tool.cleanup_temp()
    assert not tmp.exists()
    inject_tool.cleanup_temp()  # 目录已不存在时不应报错


def test_backup_goes_to_backup_dir(tmp_path, monkeypatch):
    asar = tmp_path / "resources" / "app.asar"
    asar.parent.mkdir()
    bak = tmp_path / ".backup" / "app.asar.original.bak"
    _write_asar(asar, {"out/main/index.js": "x"})

    monkeypatch.setattr(inject_tool, "ASAR_FILE", asar)
    monkeypatch.setattr(inject_tool, "BACKUP_DIR", tmp_path / ".backup")
    monkeypatch.setattr(inject_tool, "ASAR_BAK_FILE", bak)
    monkeypatch.setattr(inject_tool, "UNPACKED_DIR", tmp_path / "resources" / "app.asar.unpacked")
    monkeypatch.setattr(inject_tool, "UNPACKED_BAK_DIR", tmp_path / ".backup" / "app.asar.unpacked.original.bak")

    assert inject_tool.backup_asar() is True
    assert bak.is_file()
    assert not (tmp_path / "resources" / "app.asar.original.bak").exists()
    # 第二次直接复用已有备份
    assert inject_tool.backup_asar() is True

    # 已注入但没有备份：拒绝继续
    _write_asar(asar, {"out/renderer/zcode-model-puller.js": "x"})
    bak.unlink()
    assert inject_tool.backup_asar() is False


def test_renderer_assets_are_wired():
    names = [name for _, name, _ in inject_tool.RENDERER_ASSETS]
    assert names == ["zcode-model-puller.js", "zcode-optimize-core.js", "zcode-memory-whitelist.js"]
    for src, _, _ in inject_tool.RENDERER_ASSETS:
        assert src.is_file()
        assert src.stat().st_size > 0

    tags = inject_tool.SCRIPT_TAGS
    core_tag = next(t for t in tags if "zcode-optimize-core.js" in t)
    puller_tag = next(t for t in tags if "zcode-model-puller.js" in t)
    memory_tag = next(t for t in tags if "zcode-memory-whitelist.js" in t)
    assert 'type="module"' not in core_tag
    assert 'type="module"' in puller_tag
    assert 'type="module"' in memory_tag
    # 经典脚本先执行，module 延后
    assert tags.index(core_tag) < tags.index(puller_tag) < tags.index(memory_tag)
