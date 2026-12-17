# 快捷栏为什么这样分

## 它管哪两样东西

规则是一直有效的做事方法，例如“只写必要的代码”。两套规则同时在场会互相矛盾，所以一个会话只留一套。

工具是一次性的动作，例如“查一遍这次改动”。它只跟着一条消息走，发完就没了，所以任何时候都能用别的工作流的工具。主行只放当前工作流的工具，别家的要进 `All` 去借。

## 现在的分法

| 部分 | 负责 | 不负责 |
|---|---|---|
| `flows.ts` | 读清单、认插件、拼出要发的文字 | 不碰任何应用的接口 |
| `register.tsx` | 在 Claude Code 里读文件、改提示词、画界面 | 不认识任何一个具体的插件 |
| `~/.claude/quickbar/*.json` | 使用者自己的短名、分组、规则 | 不随仓库发布 |
| 会话状态 | 这个会话选了哪套、哪一级、附了哪些工具 | 不影响别的会话 |

## 自动整理别人的工具：比较过的两种做法

装到别人电脑上时，快捷栏能列出所有插件命令、个人技能和已连接服务的命令，但只是没有分组的长名单。要自动分组和起短名，有两种做法。

**做法一，自动写清单。** 第一次运行时让 Claude 把清单文件写好，之后文件说了算。

```ts
organize(commands: Command[]): Promise<FlowFile[]>  // 写进 ~/.claude/quickbar
load(files: FlowFile[]): Flow[]                     // 只看文件
```

**做法二，分三层叠起来。** 每次先看装了什么，再套上自动整理的结果，最后套上使用者改过的地方。

```ts
foundFlows(commands, known, sorted): Flow[]   // 装了什么，每次现看，不存；整理过的用整理结果
sortedFile(owner, commands, answer): string   // 模型的回答变成 auto/<名字>.json，编出来的命令会被去掉
withCommands(flow, commands): Flow            // 补上完整说明，清单没提到的命令放进 more
```

选了做法二，已经做好。自动整理的文件和使用者写的文件格式相同，只是放在 `auto/` 里。使用者写的永远优先。

原因是，做法一里机器和人写同一个文件，重新整理会冲掉人改过的内容，插件更新后多出来的命令也不会出现。做法二里每样东西只有一个主人：装了什么由 Claude Code 说了算，自动整理的结果由快捷栏管，个人的改动由使用者管。清单里没提到的命令归到 `More`，不会消失。

自动整理只在使用者按下按钮时做，因为每个插件要问一次模型。不按也能用，只是没有短名。哪个技能算“规则”由模型提建议，但默认一套都不加载，使用者在栏上选了才生效。

只靠自动整理的插件，快捷栏不会去碰它的开场白和技能列表。只有使用者亲手写了清单，才会让它安静下来。

## 接别的应用

Claude Code 以外的应用不让别人在输入框上方画东西，至少官方文档没有提到。能接上的是另外三样：工具文件、规则、以及应用允许的面板。

| 应用 | 界面能放哪里 | 规则和工具怎么送进去 | 状态 |
|---|---|---|---|
| Claude 桌面端 | 输入框上方 | 改系统提示词，附在消息后面 | 能用 |
| Claude Code 终端、VS Code、手机 | 输入框上方 | 同上 | 测试里能画出来，没有在真的界面上看过 |
| Antigravity | 侧边面板 | 插件里的 `PreInvocation` 钩子插入一段说明 | 做好了，在 `antigravity/`，自动测试通过 |
| Codex | 对话里的指令，Windows 上还有贴着输入框的悬浮栏 | `SKILL.md` 读取选中的技能，悬浮栏把指令写进输入框草稿 | 能用，在 `codex/` |

三家共用同一份 `flows.ts`。Antigravity 版直接引用 `hooks/flows.ts`，打包时并进去。Codex 安装时只复制自己的文件夹，所以 `codex/plugins/quickbar/` 里放了一份副本。

依据是 2026-12-13 读到的官方文档：

- [Antigravity 的插件](https://antigravity.google/docs/plugins)、[钩子](https://antigravity.google/docs/hooks)、[MCP Apps](https://antigravity.google/docs/mcp-apps)
- [ChatGPT 的插件](https://learn.chatgpt.com/docs/plugins)、[钩子](https://learn.chatgpt.com/docs/hooks)、[界面规范](https://developers.openai.com/plugins/concepts/ui-guidelines.md)
