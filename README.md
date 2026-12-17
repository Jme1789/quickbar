<img src="assets/logo.svg" width="96" alt="QuickBar 图标：一排巧克力，掰下了一块">

# QuickBar

QuickBar 在 Claude 的输入框上方加一条栏，列出你装过的插件和技能。在栏上选一个插件，这个会话就按它的规则做事。点一个工具，它就附在你的下一条消息上，不用记斜杠命令。

另有 Codex 版和 Antigravity 版。

<img src="assets/bar.png" width="786" alt="三张图。第一张是工作流列表。第二张是选中 clean-code 之后的栏。第三张是展开的工具面板，两个工具已经附在下一条消息上。">

这张图是按桌面端的排版画的，里面的插件是示例。

## 安装

在 Claude 桌面端，打开 **Code** 标签页，点输入框旁边的 **+**，选 **Plugins**，再选 **Add marketplace**，填 `Jme1789/quickbar`。然后选 **Add plugin**，装上 quickbar。

在 Claude Code 终端，分两次发送：

```
/plugin marketplace add Jme1789/quickbar
```
```
/plugin install quickbar@quickbar
```

装 Codex 版，在命令行运行：

```bash
codex plugin marketplace add Jme1789/quickbar
codex plugin add quickbar@quickbar
```

装好后要新开一个会话。Antigravity 版、zip 安装、更新和卸载写在 [INSTALL.md](INSTALL.md)。

## 用法

下面讲 Claude 版。Codex 版的用法在 [codex/README.md](codex/README.md)。

### 选规则

有些插件带一套规则，要 Claude 在整个会话里遵守。两套规则同时加载可能互相矛盾，所以 QuickBar 在一个会话里只加载一套。新会话默认不加载规则。

点栏最左边的名字，从列表里选一个，下一条消息起生效。选 `off` 就关掉。你也可以在消息开头写“用”加上它的名字，例如“用 lowpoly，做一把椅子”，效果和点选一样。

### 点工具

点右边的 `All`，选一个插件，再点它的工具。选中的工具显示在“附在下一条”后面，跟着你的下一条消息发出去，然后清空。

你可以用别的插件的工具，它的规则不会一起加载。

### 起短名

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
