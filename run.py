#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ZCode「⚡️ 自动拉取模型」按钮 - Windows 注入工具入口

用法：
  python run.py --inject    # 注入按钮
  python run.py --restore   # 还原 ZCode 原版
  python run.py             # 交互菜单
"""

import sys

from inject_tool import install_injection, restore_asar


def main():
    if len(sys.argv) > 1:
        arg = sys.argv[1]
        if arg in ["--inject", "--install", "-i"]:
            return install_injection()
        if arg in ["--restore", "--uninstall", "-r"]:
            return restore_asar()

    while True:
        print("\n" + "=" * 50)
        print("  🛠️  ZCode 自动拉取模型按钮 - 注入工具")
        print("=" * 50)
        print("  [1] 注入「⚡️ 自动拉取模型」按钮")
        print("  [2] 还原 ZCode 原版")
        print("  [0] 退出")
        print("=" * 50)
        choice = input("请选择功能编号 [0-2]: ").strip()

        if choice == "1":
            install_injection()
        elif choice == "2":
            restore_asar()
        elif choice in ["0", "q", "exit"]:
            print("👋 再见！")
            return 0
        else:
            print("❌ 无效选择，请重新输入")


if __name__ == "__main__":
    result = main()
    sys.exit(0 if result is None or result is True else 1)
