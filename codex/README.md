# QuickBar · Codex 桌面快捷栏

双击 QuickBar.cmd 后回到 Codex 聊天。程序只运行一份。窗口右下角的 All 展开工具，左栏选插件，右栏选分组。滚轮可翻动列表。右边的减号缩成小条，右键可以刷新或退出。QuickBar-Panel.cmd 打开旧的独立网页。

## 操作

1. 点左下角的工作流名称或 off，再点要查看的工作流。完整面板会展开，左栏定位到它。此时草稿保持原样。
2. 点 on 启用没有级别的工作流。带级别的工作流要点一个级别才启用，例如 lite、full、ultra。白色按钮表示草稿已有的选择，再点一次可取消。想沿用当前规则，可跳过这一步。
3. 从分组选择工具。可以单独用工具，也能在保留当前工作流的同时从其他插件挑工具。再点一次移除。滚动后，悬浮说明对应鼠标当前指向的行。
4. 选择期间面板保持展开。点 All、按 Esc 或点回输入框可收起面板。减号可缩成小条。收起会保留已选内容。
5. 输入框竖线后面写任务，确认内容再自己发送。工作流用 --mode，级别用 --level。工具只跟随这条消息。快捷栏显示当前草稿里的选择，无法读取模型已经采用的会话规则。要明确关闭之前已发送的工作流，请在下拉菜单中选 off 并随下一条消息发送。

使用 Windows UI Automation 寻找 OpenAI.Codex 包下的 ProseMirror 聊天输入框，按实际边界定位一个无焦点的独立窗口。窗口会覆盖后方的部分聊天记录。只在点击选择时向当前草稿写入指令。程序没有自动发送、自动启动或修改 Codex 安装包的功能。如快捷栏无法还原指令前缀，先检查输入框内容。只在编辑器可见并且 Codex 位于前台时显示。Codex 更新后控件标识可能变化。

## 文件

- bar/QuickBar.exe 是实际显示快捷栏的程序。bar/QuickBar.cs 负责界面与定位。
- plugins/quickbar/quickbar.mjs bar 读取个人分组和当前 Codex 可用技能，提供界面数据。
- bar/build.ps1 在 bar 目录内执行。使用系统 .NET Framework 4.x 的 x64 编译器。重新编译前先从右键菜单退出快捷栏。
- 在项目根目录运行 `./codex/bar/build.ps1 -Test` 可检查浏览、明确启用、跨插件选择、滚动和窄窗口。使用本机 pstack 和 ponytail 清单，草稿在内存中，截图位于 `out/codex/`。
- bar/Probe.cs 提供显式 --test 测试入口，仅用于测试用的空白聊天草稿。会向草稿临时写入并移除测试指令，保存输入框区域图片。不会发送。
- 本机验证结果位于 %USERPROFILE%\.codex\quickbar 的 bar-test.txt、bar-evolve.png、bar-recall.png、bar-closed.png。