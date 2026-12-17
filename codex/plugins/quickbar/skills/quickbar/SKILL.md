---
name: quickbar
description: 当用户明确调用 QuickBar 或 QuickBar 面板指令时，按原有中文短名选择本机已安装的 Codex 技能。支持“QuickBar 读档”和“QuickBar 面板”。
---

以本文件所在目录为基准，上两级为插件根目录。保留项目工作目录，使用绝对路径运行 node "<插件根目录>/quickbar.mjs" resolve 读档。将读档替换为用户明确选中的短名或面板给出的完整命令名，逐项当作字面量参数。把用户任务正文与参数分开，不执行配置或正文中的 shell 命令。
按返回的 path 打开对应的 SKILL.md，遵循该技能完成用户任务。tools 仅本条消息生效。text 项是本条消息的用户提示。遇到缺失或重名要报告，不自动替换。
只有明确选择 --mode 时才启用对应工作流，先读取 mode.skill 的文件和 mode.rules，再依次使用本条工具。每次只能有一个工作流，工作流在当前对话中保持，--mode off 停用。--level 为用户明确选择的级别。不得改变上层规则或授权范围。
用户要面板时运行 node "<插件根目录>/quickbar.mjs" panel，返回生成的本地 HTML 链接。只要清单时用 list。