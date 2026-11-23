#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ZCode 模型自动拉取工具（Windows 版）入口

用法：
  python run.py --sync      # 命令行同步自定义供应商的模型列表
  python run.py --inject    # 注入「⚡️ 自动拉取模型」按钮
  python run.py --restore   # 还原 ZCode 原版
  python run.py --test      # 测试任意 Base URL / API Key
  python run.py             # 交互菜单
"""

import sys

from zcode_sync import sync_cli, fetch_models_from_api
from inject_tool import install_injection, restore_asar


def test_url_key_interactive():
    print("\n--- 🧪 自定义 URL / API Key 连通测试 ---")
    url = input("请输入 Base URL (例如 https://line.kukewang.com/v1): ").strip()
    if not url:
        print("❌ URL 不能为空")
        return
    key = input("请输入 API Key (没有可直接回车): ").strip()

    print("\n🔄 正在获取模型列表...")
    success, msg, models = fetch_models_from_api(url, key)
    if not success:
        print(f"❌ {msg}")
        return
    print(f"✅ {msg}")
    print(f"共获取到 {len(models)} 个可用模型：")
    for idx, m in enumerate(models, 1):
        print(f"  [{idx:02d}] {m}")


def main():
    if len(sys.argv) > 1:
        arg = sys.argv[1]
        if arg in ["--inject", "--install", "-i"]:
            return install_injection()
        if arg in ["--restore", "--uninstall", "-r"]:
            return restore_asar()
        if arg in ["--sync", "-s"]:
            return sync_cli()
        if arg in ["--test", "-t"]:
            return test_url_key_interactive()

    while True:
        print("\n" + "=" * 50)
        print("  🛠️  ZCode 自定义供应商模型增强工具箱")
        print("=" * 50)
        print("  [1] 注入「⚡️ 自动拉取模型」按钮到 ZCode 界面")
        print("  [2] 命令行同步：读取供应商并更新模型列表")
        print("  [3] 测试任意 URL 和 API Key")
        print("  [4] 还原 ZCode 原版")
        print("  [0] 退出")
        print("=" * 50)
        choice = input("请选择功能编号 [0-4]: ").strip()

        if choice == "1":
            install_injection()
        elif choice == "2":
            sync_cli()
        elif choice == "3":
            test_url_key_interactive()
        elif choice == "4":
            restore_asar()
        elif choice in ["0", "q", "exit"]:
            print("👋 再见！")
            return 0
        else:
            print("❌ 无效选择，请重新输入")


if __name__ == "__main__":
    result = main()
    sys.exit(0 if result is None or result is True else 1)
