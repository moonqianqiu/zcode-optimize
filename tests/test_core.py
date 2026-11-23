# 核心纯函数测试：不访问网络、不依赖本机安装 ZCode、不修改真实 app.asar。
import json
import struct

import inject_tool
import zcode_sync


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
    preload_patch = inject_tool.build_preload_patch("ipc")
    assert 'ipc.ipcRenderer.invoke("zcode:puller:write-provider-config"' in preload_patch
    assert "readProviderConfigFile" in preload_patch


def test_candidate_model_urls():
    assert zcode_sync.candidate_model_urls("https://api.example.com") == [
        "https://api.example.com/v1/models",
        "https://api.example.com/models",
    ]
    assert zcode_sync.candidate_model_urls("https://api.example.com/v1/") == [
        "https://api.example.com/v1/models",
        "https://api.example.com/models",
    ]
    assert zcode_sync.candidate_model_urls("https://api.example.com/anthropic") == [
        "https://api.example.com/anthropic/v1/models",
        "https://api.example.com/anthropic/models",
        "https://api.example.com/v1/models",
        "https://api.example.com/models",
    ]
    assert zcode_sync.candidate_model_urls("") == []


def test_provider_model_ids():
    pcfg = {"personalModelIds": ["a", "b", "a", " ", ""], "modelOrder": ["b", "c"]}
    assert zcode_sync.provider_model_ids(pcfg) == ["a", "b", "c"]
    assert zcode_sync.provider_model_ids({}) == []


def test_list_providers():
    config = {
        "config": {
            "providerConfigRules": {
                "providerRules": [
                    {"providerId": "ok", "config": {"access": {"type": "api-key"},
                                                    "api": {"baseUrl": "https://example.com"}}},
                    {"providerId": "oauth", "config": {"access": {"type": "oauth"},
                                                       "api": {"baseUrl": "https://example.com"}}},
                    {"providerId": "nourl", "config": {"access": {"type": "api-key"}, "api": {}}},
                    "not-a-dict",
                ]
            }
        }
    }
    assert [r["providerId"] for r in zcode_sync.list_providers(config)] == ["ok"]


def test_add_models_to_rule():
    rule = {"providerId": "p1", "config": {}}
    config_data = {
        "config": {
            "modelConfigRules": {
                "providerModelRules": [
                    {"providerId": "p1", "modelId": "m0", "config": {"temperature": 0.5}},
                ]
            }
        }
    }
    zcode_sync.add_models_to_rule(config_data, rule, ["m1", "m0"])
    assert rule["config"]["personalModelIds"] == ["m1", "m0"]
    assert rule["config"]["modelOrder"] == ["m1", "m0"]
    rules = config_data["config"]["modelConfigRules"]["providerModelRules"]
    assert len(rules) == 2
    added = [r for r in rules if r["modelId"] == "m1"]
    assert added and added[0]["config"] == {"temperature": 0.5}
    assert added[0]["config"] is not rules[0]["config"]
