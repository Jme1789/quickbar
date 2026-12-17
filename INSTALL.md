# 安装

先找到你用的应用，照着那一节做。

| 应用 | 装好后在哪里 |
|---|---|
| [Claude 桌面端](#claude-桌面端) | 输入框上方的一条栏 |
| [Claude Code 终端](#claude-code-终端) | 输入框上方的一条栏 |
| [Codex](#codex) | 对话里的指令，Windows 上还有一条悬浮栏 |
| [Antigravity](#antigravity) | 侧边面板 |

## Claude 桌面端

1. 打开 **Code** 标签页。
2. 点输入框旁边的 **+**，选 **Plugins**，再选 **Add marketplace**。
3. 填 `Jme1789/quickbar`。
4. 选 **Add plugin**，装上 `quickbar`。
5. 新开一个会话。输入框上方会出现一条栏，左边写着 `off`，右边写着 `All`。

## Claude Code 终端

在 Claude Code 里分两次发送：

```
/plugin marketplace add Jme1789/quickbar
```
```
/plugin install quickbar@quickbar
```

Claude Code 2.1.275 或更新的版本可以用一行装完：

```
/plugin install quickbar --marketplace Jme1789/quickbar
```

## 用 zip 装

拿到的是 `quickbar-<版本>.zip` 时，用这个办法。

1. 在 Claude 桌面端点 **+**，选 **Plugins**，再选添加插件。
2. 选 **Upload plugin**，上传 zip，不用解压。
3. 新开一个会话。

如果找不到上传按钮，或者传完没有出现，就解压 zip，把下面这段话发给 Claude。路径换成你解压的位置。

```text
把 <解压后的文件夹> 复制到我的 ~/.claude/mods/quickbar。
然后在 ~/.claude/settings.json 的 env 里加上 CLAUDE_CODE_PLUGIN_DIRS，值是那个文件夹的完整路径。
其他设置一个都不要动。
```

## Codex

需要 Node.js 22.18 或更新的版本。

```bash
codex plugin marketplace add Jme1789/quickbar
codex plugin add quickbar@quickbar
```

新开一个对话，发送“QuickBar 面板”，它会给你一个列出全部工具的页面。

Windows 上还可以用悬浮栏，它会贴在 Codex 的输入框旁边：

```powershell
git clone https://github.com/Jme1789/quickbar
cd quickbar
powershell -ExecutionPolicy Bypass -File codex/bar/build.ps1
```

然后双击 `codex/QuickBar.cmd`。操作方法见 [codex/README.md](codex/README.md)。

## Antigravity

需要 Node.js 22.18 或更新的版本。

```bash
git clone https://github.com/Jme1789/quickbar
cd quickbar
npm install --prefix antigravity
node scripts/antigravity.mjs install
```

它会装到 `~/.gemini/config/plugins/quickbar`。重新打开 Antigravity，发送“打开 QuickBar 侧边栏”。

## 更新

| 应用 | 怎么更新 |
|---|---|
| Claude 桌面端 | 在 **Plugins** 里更新 |
| Claude Code 终端 | 发送 `/plugin marketplace update quickbar`，再发送 `/plugin update quickbar@quickbar` |
| Codex | 运行 `codex plugin marketplace upgrade quickbar`，再运行一次 `codex plugin add quickbar@quickbar` |
| Antigravity、悬浮栏 | 运行 `git pull`，再做一遍安装的最后几步 |

## 卸载

| 应用 | 怎么卸载 |
|---|---|
| Claude 桌面端 | 在 **Plugins** 里删掉 QuickBar |
| Claude Code 终端 | 发送 `/plugin uninstall quickbar@quickbar` |
| 让 Claude 复制安装的 | 删掉 `settings.json` 里的 `CLAUDE_CODE_PLUGIN_DIRS` 和 `~/.claude/mods/quickbar` |
| Codex | 运行 `codex plugin remove quickbar@quickbar` |
| Antigravity | 删掉 `~/.gemini/config/plugins/quickbar` |

你自己写的清单在 `~/.claude/quickbar/`，Antigravity 的在 `~/.gemini/config/quickbar/`。卸载不会动它们，不要了可以自己删。
