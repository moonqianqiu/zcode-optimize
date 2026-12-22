#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ZCode Optimize - Windows 注入工具入口

用法：
  python run.py --inject    # 注入模型拉取 + 压缩阈值 + 记忆白名单 + 卡顿缓解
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
        print("  🛠️  ZCode Optimize - Windows 注入工具")
        print("=" * 50)
        print("  [1] 注入模型拉取 + 压缩阈值 + 记忆白名单 + 卡顿缓解")
        print("  [2] 还原 ZCode 原版")
        print("  [q] 退出")
        print("=" * 50)
        choice = input("请选择功能编号 [1/2/q]: ").strip().lower()

        if choice == "1":
            install_injection()
        elif choice == "2":
            restore_asar()
        elif choice == "q":
            print("👋 再见！")
            return 0
        else:
            print("❌ 无效选择，请重新输入")


if __name__ == "__main__":
    result = main()
    sys.exit(1 if result is False else 0)
