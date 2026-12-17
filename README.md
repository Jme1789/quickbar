<p align="center">
  <img src="assets/logo.svg" width="96" alt="QuickBar">
</p>

<h1 align="center">QuickBar</h1>

<p align="center">
  给 Claude Code、Codex 和 Antigravity 用的插件管理器。<br>
  装过的插件和技能都在输入框旁边，点一下就能用，不用记命令。
</p>

<p align="center">
  <img src="assets/bar.png" width="786" alt="上面是工作流列表，中间是选好一套规则后的一条栏，下面是展开的工具面板，两个工具已经附在下一条消息上。">
</p>

<p align="center"><sub>示意图，按 Claude 桌面端的排版规则画出。图里的插件是编的。</sub></p>

## 它管什么

- **规则。** 有的插件带着一套一直有效的做事方法。两套同时在场会互相矛盾，所以 QuickBar 让一个会话只用一套，默认一套都不用。
- **工具。** 插件里一次性的命令，例如“查一遍这次改动”。点了哪个，它就跟着你的下一条消息走一次，发完自动清空。

安装、更新和停用别的插件，还是在应用自己的插件页里做。QuickBar 管的是装好之后怎么用。

## 安装

**Claude 桌面端**：在 **Code** 标签页点输入框旁边的 **+**，选 **Plugins**，再选 **Add marketplace**，填 `Jme1789/quickbar`，然后选 **Add plugin**。

**Claude Code 终端**，分两次发送：

```
/plugin marketplace add Jme1789/quickbar
```
```
/plugin install quickbar@quickbar
```

**Codex：**

```bash
codex plugin marketplace add Jme1789/quickbar
codex plugin add quickbar@quickbar
```

装好后新开一个会话。Antigravity、zip 安装、更新和卸载见 **[INSTALL.md](INSTALL.md)**。

## 第一次用

下面说的是 Claude Code 里的栏。

1. 点 `All`，左边是它找到的插件和技能。
2. 点左下角的 **自动整理**。Claude 会给每个工具起短名并分组。每个插件问一次模型，会用掉一点额度，只需要做一次。
3. 点左边的名字，再点一个工具，它会出现在“附在下一条”里。照常写消息发出去就行。

在桌面端，鼠标停在工具上会浮出完整说明。

## 选一套规则

点最左边的名字，从列表里选一个。从下一条消息起，这个会话就按它的规则做事，栏上也只留它的工具。再点一次白色的按钮，或者选 `off`，就关掉。

也可以在消息开头直接写“用 某某，……”。

用着一套规则时，照样可以进 `All` 借别家的工具。工具只管一条消息，不会把别家的规则带进来。

## 改成你自己的

每个工作流是 `~/.claude/quickbar/` 里的一个文本文件。名字、分类、规则、级别、短名和分组都能改，也可以写一个不靠任何插件的工作流，例如建模或写稿。写法见 [docs/workflow-file.md](docs/workflow-file.md)。不想自己写，就让 Claude 照着那份文档替你写。

你写的永远优先，自动整理不会动它。

## 支持哪些应用

| 应用 | 样子 | 状态 |
|---|---|---|
| Claude 桌面端 | 输入框上方的一条栏 | 日常在用 |
| Claude Code 终端、VS Code、手机 | 同上 | 自动测试里能画出来，还没有在真的界面上看过 |
| Codex | 对话里的指令，Windows 上还有悬浮栏 | 日常在用 |
| Antigravity | 侧边面板 | 自动测试通过 |

## 每个文件夹是什么

| 位置 | 内容 |
|---|---|
| `.claude-plugin/` | Claude Code 的插件信息和安装入口 |
| `.agents/plugins/` | Codex 的安装入口 |
| `hooks/` | Claude Code 里的快捷栏本体 |
| `codex/` | Codex 版 |
| `antigravity/` | Antigravity 版 |
| `docs/` | 工作流文件的写法，以及为什么这样设计 |
| `assets/` | 图标和图片 |
| `scripts/` | 测试、打包、安装用的脚本 |
| `tests/` | 测试 |

## 知道这些再用

- 界面目前只有中文。
- 在 Claude 桌面端 19.9903、Claude Code 2.1.345 上做的。更旧的版本可能不显示。
- 它不联网，也不收集任何东西。只有点“自动整理”时，会把工具的名字和说明发给你自己的 Claude。
- 有的插件也会在输入框上方放一条自己的栏，两条会叠在一起。在那个插件里把它的关掉就行，办法看它的说明。
- 有些插件一开场就自己加载规则，和你选的那套可能冲突。处理办法在写法文档的“让插件先别出声”一节。

## 参与开发

```bash
npm test
```

需要 Node.js 24 和 Claude Code，不用登录，也不花额度。其余命令和改代码时的规矩见 [AGENTS.md](AGENTS.md)，设计说明见 [docs/architecture.md](docs/architecture.md)。

## 许可证

[MIT](LICENSE)。谁都可以用和改，只要保留署名。
