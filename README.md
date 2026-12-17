<p align="center">
  <img src="assets/logo.svg" width="150" alt="QuickBar 图标：一排巧克力，掰下了一块">
</p>

<h1 align="center">QuickBar</h1>

<p align="center">
  <strong>插件越装越多？斜杠命令记不住？几套规则还会互相冲突？</strong><br>
  QuickBar 在 Claude 的输入框上方添加快捷栏，工具点一下就能用，规则一个会话只开一套。
</p>

<p align="center">
  <a href="https://github.com/Jme1789/quickbar/tags"><img src="https://img.shields.io/github/v/tag/Jme1789/quickbar?style=flat-square&color=E5386D&label=version" alt="版本"></a>
  <a href="https://github.com/Jme1789/quickbar/actions/workflows/test.yml"><img src="https://img.shields.io/github/actions/workflow/status/Jme1789/quickbar/test.yml?branch=main&style=flat-square&label=tests" alt="测试结果"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-74371D?style=flat-square" alt="MIT 许可证"></a>
</p>

<p align="center">
  <a href="#安装">安装</a> &nbsp;&nbsp; <a href="#用法">用法</a> &nbsp;&nbsp; <a href="#已知的限制">已知的限制</a> &nbsp;&nbsp; <a href="INSTALL.md">更新和卸载</a>
</p>

<p align="center">
  <img src="assets/hero.png" width="880" alt="Claude 的输入框，上方是 QuickBar。clean-code 的规则已经启用，查改动和补测试两个工具附在下一条消息上。">
</p>

<p align="center">
  <sub>本页的图按 Claude 桌面端的排版画出，里面的插件是示例。</sub>
</p>

在栏上选一个插件，这个会话就按它的规则做事。点一个工具，它就附在你的下一条消息上。

## 安装

| 应用 | 装好后在哪里 |
|---|---|
| Claude 桌面端、Claude Code 终端 | 输入框上方的一条栏 |
| Codex | 对话里的指令，Windows 上还有一条悬浮栏 |
| Antigravity | 侧边面板，装法见 [INSTALL.md](INSTALL.md#antigravity) |

**Claude 桌面端。** 打开 **Code** 标签页，点输入框旁边的 **+**，选 **Plugins**，再选 **Add marketplace**，填 `Jme1789/quickbar`。然后选 **Add plugin**，装上 quickbar。

**Claude Code 终端。** 分两次发送：

```
/plugin marketplace add Jme1789/quickbar
```
```
/plugin install quickbar@quickbar
```

**Codex。** 在命令行运行：

```bash
codex plugin marketplace add Jme1789/quickbar
codex plugin add quickbar@quickbar
```

装好后要新开一个会话。zip 安装、更新和卸载写在 [INSTALL.md](INSTALL.md)。

## 用法

下面讲 Claude 版。Codex 版的用法在 [codex/README.md](codex/README.md)。

### 选规则

<p align="center">
  <img src="assets/rules.png" width="778" alt="点开最左边的名字，列表里有 clean-code、lowpoly、writer 和 off。">
</p>

有些插件带一套规则，要 Claude 在整个会话里遵守。两套规则同时加载可能互相矛盾，所以 QuickBar 在一个会话里只加载一套。新会话默认不加载规则。

点栏最左边的名字，从列表里选一个，下一条消息起生效。选 `off` 就关掉。你也可以在消息开头写“用”加上它的名字，例如“用 lowpoly，做一把椅子”，效果和点选一样。

### 点工具

<p align="center">
  <img src="assets/tools.png" width="778" alt="会话用着 clean-code 的规则，在 All 里点了 writer 的改通顺，它附在下一条消息上。">
</p>

点右边的 `All`，选一个插件，再点它的工具。选中的工具显示在“附在下一条”后面，跟着你的下一条消息发出去，然后清空。

你可以用别的插件的工具，它的规则不会一起加载。上图的会话用着 clean-code 的规则，点的是 writer 的工具。

### 起短名

<p align="center">
  <img src="assets/sort.png" width="778" alt="整理前只有斜杠命令和英文说明，整理后有中文短名、中文说明和分组。">
</p>

刚装好时，工具只显示斜杠命令。点 `All` 左下角的“自动整理”，Claude 会给工具起中文短名，再分组。每个插件调用一次模型，用的是你自己的额度。

想自己改名字、分组和规则，就编辑 `~/.claude/quickbar/` 里的 JSON 文件。你也可以在那里写一个不依赖插件的工作流。格式见 [docs/workflow-file.md](docs/workflow-file.md)。

## 已知的限制

- 界面只有中文。
- 开发时用的是 Claude 桌面端 19.9903 和 Claude Code 2.1.345，没有试过更旧的版本。
- 在终端、VS Code 和手机上的显示，只用自动测试检查过。
- Codex 的悬浮栏只支持 Windows。
- QuickBar 不安装、更新或停用别的插件，这些在 Claude 的插件页里做。
- 有的插件也在输入框上方显示一条栏，两条会叠在一起。你可以在那个插件里关掉它的栏。
- 有的插件在会话开始时自己加载规则，可能和你选的规则矛盾。[docs/workflow-file.md](docs/workflow-file.md) 的最后一节讲怎么拦下它。

QuickBar 不收集数据。点“自动整理”时，它把工具的名字和说明发给 Claude，其余时候不联网。

## 开发

运行测试需要 Node.js 24 和 Claude Code，不用登录。

```bash
npm test
```

目录说明、其他命令和分支规则在 [AGENTS.md](AGENTS.md)，设计上的取舍在 [docs/architecture.md](docs/architecture.md)。

## 许可证

[MIT](LICENSE)
