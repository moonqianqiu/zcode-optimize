#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ZCode 自定义供应商模型同步（Windows）

- 读取 ~/.zcode/v2/provider_config.json
- 拉取供应商的模型列表并追加到配置中
- 写回前自动备份
"""

import json
import os
import re
import shutil
import time
import urllib.error
import urllib.request
from pathlib import Path

ZCODE_CONFIG_PATH = Path.home() / ".zcode" / "v2" / "provider_config.json"


def load_config():
    if not ZCODE_CONFIG_PATH.exists():
        print(f"❌ 找不到 ZCode 配置文件: {ZCODE_CONFIG_PATH}")
        return None
    try:
        with open(ZCODE_CONFIG_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"❌ 读取配置文件失败: {e}")
        return None


def save_config(config_data):
    try:
        bak_file = ZCODE_CONFIG_PATH.with_name(f"provider_config.json.bak.{int(time.time())}")
        shutil.copy2(ZCODE_CONFIG_PATH, bak_file)
        tmp_file = ZCODE_CONFIG_PATH.with_name(ZCODE_CONFIG_PATH.name + ".puller.tmp")
        with open(tmp_file, "w", encoding="utf-8") as f:
            json.dump(config_data, f, ensure_ascii=False, indent=2)
        os.replace(tmp_file, ZCODE_CONFIG_PATH)
        return True
    except Exception as e:
        print(f"❌ 保存配置文件失败: {e}")
        return False


def candidate_model_urls(base_url):
    """推导 /models 候选地址：兼容 OpenAI、Anthropic、OneAPI、Ollama 等常见写法。"""
    base = (base_url or "").strip().rstrip("/")
    if not base:
        return []

    urls = []

    def add(url):
        if url.endswith("/v1"):
            urls.extend([f"{url}/models", f"{url[:-3]}/models"])
        else:
            urls.extend([f"{url}/v1/models", f"{url}/models"])

    add(base)
    stripped = re.sub(r"/(?:anthropic|chat/completions|messages)$", "", base)
    if stripped != base:
        add(stripped)

    seen, result = set(), []
    for url in urls:
        if url not in seen:
            seen.add(url)
            result.append(url)
    return result


def fetch_models_from_api(base_url, api_key="", timeout=10):
    """请求供应商的模型列表，返回 (成功?, 消息, 模型 ID 列表)。"""
    candidates = candidate_model_urls(base_url)
    if not candidates:
        return False, "Base URL 为空", []

    headers = {"User-Agent": "ZCode/3.12.2", "Accept": "application/json"}
    key = (api_key or "").strip()
    if key:
        headers["Authorization"] = f"Bearer {key}"
        headers["x-api-key"] = key

    last_error = ""
    for url in candidates:
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if not 200 <= resp.status < 300:
                    continue
                data = json.loads(resp.read().decode("utf-8"))

            models_raw = []
            if isinstance(data, list):
                models_raw = data
            elif isinstance(data, dict):
                if isinstance(data.get("data"), list):
                    models_raw = data["data"]
                elif isinstance(data.get("models"), list):
                    models_raw = data["models"]

            model_ids = []
            for item in models_raw:
                if isinstance(item, str):
                    mid = item.strip()
                elif isinstance(item, dict):
                    mid = (item.get("id") or item.get("name") or "").strip()
                else:
                    mid = ""
                if mid and mid not in model_ids:
                    model_ids.append(mid)

            if model_ids:
                model_ids.sort()
                return True, f"成功从 {url} 获取", model_ids
        except urllib.error.HTTPError as e:
            last_error = f"HTTP {e.code}: {e.reason}"
        except Exception as e:
            last_error = str(e)

    err_msg = f"拉取失败: {last_error or '未能解析到有效模型列表'}"
    if "deepseek.com" in (base_url or "") and "/anthropic" in (base_url or ""):
        err_msg += ("\n💡 提示：DeepSeek 官方 API 为 OpenAI 兼容格式，Base URL 建议填写 "
                    "https://api.deepseek.com（请勿加 /anthropic 后缀），并选择 Chat Completions。")
    return False, err_msg, []


def list_providers(config_data):
    """列出配置中的自定义（api-key）供应商。"""
    rules = (config_data.get("config", {})
             .get("providerConfigRules", {})
             .get("providerRules", []))
    custom_list = []
    for rule in rules:
        if not isinstance(rule, dict):
            continue
        pcfg = rule.get("config") or {}
        access = pcfg.get("access") or {}
        api = pcfg.get("api") or {}
        if access.get("type") != "api-key" or not api.get("baseUrl"):
            continue
        custom_list.append(rule)
    return custom_list


def provider_model_ids(pcfg):
    """供应商已声明的全部模型 ID（保持声明顺序）。"""
    ids = []
    for key in ("personalModelIds", "modelOrder"):
        for mid in pcfg.get(key) or []:
            if isinstance(mid, str) and mid.strip() and mid not in ids:
                ids.append(mid)
    return ids


def add_models_to_rule(config_data, rule, new_models):
    """把新模型追加到供应商规则；模型规则条目复制同供应商已有条目，保证结构一致。"""
    pcfg = rule.setdefault("config", {})
    personal = list(pcfg.get("personalModelIds") or [])
    order = list(pcfg.get("modelOrder") or [])
    for mid in new_models:
        if mid not in personal:
            personal.append(mid)
        if mid not in order:
            order.append(mid)
    pcfg["personalModelIds"] = personal
    pcfg["modelOrder"] = order

    mcr = config_data.setdefault("config", {}).setdefault("modelConfigRules", {})
    rules = mcr.setdefault("providerModelRules", [])
    mcr.setdefault("manualProviderModelRules", [])

    siblings = [r for r in rules
                if isinstance(r, dict) and r.get("providerId") == rule.get("providerId") and r.get("config")]
    if not siblings:
        return
    template = json.loads(json.dumps(siblings[-1]["config"]))
    declared = {r.get("modelId") for r in rules
                if isinstance(r, dict) and r.get("providerId") == rule.get("providerId")}
    for mid in new_models:
        if mid in declared:
            continue
        rules.append({
            "modelId": mid,
            "providerId": rule.get("providerId"),
            "config": json.loads(json.dumps(template)),
        })


def sync_cli():
    print("=" * 60)
    print("🤖 ZCode 自定义模型供应商 - 模型自动同步")
    print("=" * 60)

    cfg = load_config()
    if not cfg:
        return

    custom_providers = list_providers(cfg)
    if not custom_providers:
        print("💡 暂未找到自定义供应商，请先在 ZCode 中添加供应商。")
        return

    print(f"\n已找到 {len(custom_providers)} 个自定义供应商：")
    for idx, rule in enumerate(custom_providers, 1):
        pcfg = rule.get("config") or {}
        name = rule.get("providerName") or "未命名"
        base_url = (pcfg.get("api") or {}).get("baseUrl", "-")
        print(f"  [{idx}] {name}")
        print(f"      Base URL: {base_url}")
        print(f"      已有模型数: {len(provider_model_ids(pcfg))}")

    print("\n请选择供应商编号 (a 同步全部, q 退出): ", end="")
    choice = input().strip()
    if choice.lower() == "q":
        return

    if choice.lower() == "a":
        selected_targets = custom_providers
    elif choice.isdigit() and 1 <= int(choice) <= len(custom_providers):
        selected_targets = [custom_providers[int(choice) - 1]]
    else:
        print("❌ 输入无效")
        return

    total_added = 0
    for rule in selected_targets:
        pcfg = rule.get("config") or {}
        name = rule.get("providerName") or "未命名"
        base_url = (pcfg.get("api") or {}).get("baseUrl", "")
        api_key = (pcfg.get("access") or {}).get("apiKey", "")

        print(f"\n🔄 正在拉取「{name}」的模型列表...")
        success, msg, fetched_models = fetch_models_from_api(base_url, api_key)
        if not success:
            print(f"  ❌ {msg}")
            continue

        existing_models = provider_model_ids(pcfg)
        new_models = [m for m in fetched_models if m not in existing_models]
        print(f"  ✅ {msg}，共 {len(fetched_models)} 个模型")
        print(f"     - 已存在: {len(fetched_models) - len(new_models)} 个")
        print(f"     - 新增: {len(new_models)} 个")

        if new_models:
            for m in new_models:
                print(f"    + {m}")
            add_models_to_rule(cfg, rule, new_models)
            total_added += len(new_models)

    if total_added > 0:
        if save_config(cfg):
            print(f"\n🎉 同步成功！新增 {total_added} 个模型并写入配置。")
            print("💡 ZCode 运行中会自动刷新模型列表，无需重启。")
    else:
        print("\n✨ 配置未发生变动。")


if __name__ == "__main__":
    sync_cli()
