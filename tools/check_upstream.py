#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""只读检查两个上游是否有更新。

默认不写任何文件；加 --ack 才把最新 commit 写回 .upstream.json。
不做自动合并、不提 PR、不开 issue。

用法：
  python tools/check_upstream.py
  python tools/check_upstream.py --repo zcode-lagfix
  python tools/check_upstream.py --ack
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASELINE = ROOT / ".upstream.json"
API = "https://api.github.com"
TIMEOUT = 15

UPSTREAMS = {
    "zcode-model-puller": {
        "repo": "HHQ-666/zcode-model-puller",
        "label": "Windows 精简版的上游",
        "paths": ("*.js", "*.py", "README.md"),
    },
    "zcode-lagfix": {
        "repo": "ck-ys/zcode-lagfix",
        "label": "卡顿缓解参考实现",
        "paths": (
            "plugins/zcode-lagfix/lagfix-observe.js",
            "AGENTS.md",
            "docs/releases/",
            "docs/specs/",
        ),
    },
}


class NotFound(Exception):
    pass


def api_get(path: str, token: str | None):
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "zcode-optimize-upstream-check",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(API + path, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            raw = res.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            raise NotFound(path) from exc
        if exc.code == 403:
            raise RuntimeError("GitHub API 限流（403）；稍后重试或设置 GITHUB_TOKEN") from exc
        raise
    try:
        return json.loads(raw)
    except ValueError as exc:
        raise RuntimeError(f"GitHub 返回的不是 JSON（{path}）") from exc


def wanted(name: str, patterns: tuple[str, ...]) -> bool:
    for pat in patterns:
        if pat.startswith("*.") and name.endswith(pat[1:]):
            return True
        if pat.endswith("/") and name.startswith(pat):
            return True
        if name == pat:
            return True
    return False


def print_release(repo: str, token: str | None) -> dict | None:
    try:
        rel = api_get(f"/repos/{repo}/releases/latest", token)
    except NotFound:
        return None
    tag = rel.get("tag_name") or ""
    name = rel.get("name") or ""
    print(f"  最新 release: {tag} {name}".rstrip())
    body = (rel.get("body") or "").strip()
    if body:
        lines = body.splitlines()
        for line in lines[:8]:
            print(f"    {line}")
        if len(lines) > 8:
            print("    …")
    return rel


def check(name: str, cfg: dict, base: dict, token: str | None) -> tuple[bool, dict | None]:
    repo = cfg["repo"]
    print(f"\n== {name}（{repo}）==")
    print(f"  {cfg['label']}")

    try:
        commits = api_get(f"/repos/{repo}/commits?per_page=1", token)
    except (RuntimeError, urllib.error.URLError, TimeoutError) as exc:
        print(f"  ❌ 查询失败: {exc}")
        return False, None

    if not commits:
        print("  ❌ 仓库没有 commit 记录")
        return False, None

    latest = commits[0]
    sha = latest["sha"]
    commit = latest.get("commit") or {}
    subject = (commit.get("message") or "").splitlines()[0]
    when = (commit.get("committer") or {}).get("date", "")
    print(f"  最新 commit: {sha[:12]}  {when}  {subject}")

    old = (base.get(name) or {}).get("ref")
    updated = old != sha
    if not updated:
        print("  ✅ 与基线一致")
    else:
        if old:
            print(f"  基线 commit: {old[:12]}")
            try:
                cmp = api_get(f"/repos/{repo}/compare/{old}...{sha}", token)
                files = [
                    f for f in (cmp.get("files") or [])
                    if wanted(f.get("filename", ""), cfg["paths"])
                ]
                print(f"  关心的变更文件: {len(files)} 个")
                for f in files[:40]:
                    print(
                        f"    {f.get('status', '?'):<8} +{f.get('additions', 0)}"
                        f" -{f.get('deletions', 0)}  {f.get('filename')}"
                    )
                if len(files) > 40:
                    print(f"    … 其余 {len(files) - 40} 个省略")
                if any(f.get("filename") == "AGENTS.md" for f in files):
                    print("  ⚠️ AGENTS.md 有变化：宿主契约可能变了，优先核对 §5")
            except NotFound:
                print("  ⚠️ 无法自动比较（commit 可能被 rebase/强推），请手动看 releases")
            except (RuntimeError, urllib.error.URLError, TimeoutError) as exc:
                print(f"  ⚠️ 比较失败: {exc}")
        else:
            print("  基线为空：先 --ack 建立基线，之后才能比较")

    rel = None
    try:
        rel = print_release(repo, token)
    except (RuntimeError, urllib.error.URLError, TimeoutError) as exc:
        print(f"  ⚠️ release 查询失败: {exc}")

    entry = None
    if updated:
        entry = {"repo": repo, "ref": sha, "checked": date.today().isoformat()}
        if rel and rel.get("tag_name"):
            entry["version"] = rel["tag_name"]
    return True, entry


def main() -> int:
    global TIMEOUT
    parser = argparse.ArgumentParser(description="只读检查上游更新")
    parser.add_argument("--repo", choices=sorted(UPSTREAMS), help="只检查一个上游")
    parser.add_argument("--ack", action="store_true", help="把最新 commit 写回 .upstream.json")
    parser.add_argument("--timeout", type=int, default=TIMEOUT, help="单次请求超时秒数")
    args = parser.parse_args()

    TIMEOUT = args.timeout

    try:
        base = json.loads(BASELINE.read_text("utf-8"))
    except FileNotFoundError:
        base = {}
    except Exception as exc:
        print(f"❌ 读取 {BASELINE} 失败，已中止（不会覆盖）：{exc}")
        return 2
    if not isinstance(base, dict):
        print(f"❌ {BASELINE} 顶层不是 JSON 对象，已中止")
        return 2

    token = os.environ.get("GITHUB_TOKEN")
    names = [args.repo] if args.repo else list(UPSTREAMS)
    updated: dict[str, dict] = {}
    ok = True

    for name in names:
        success, entry = check(name, UPSTREAMS[name], base, token)
        ok = ok and success
        if entry:
            updated[name] = entry

    if args.ack and updated:
        base.update(updated)
        BASELINE.write_text(json.dumps(base, ensure_ascii=False, indent=2) + "\n", "utf-8")
        print(f"\n已更新基线: {BASELINE}")
    elif updated:
        print("\n有更新。核对后运行 --ack 更新基线。")
    else:
        print("\n没有需要更新的基线。")

    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
