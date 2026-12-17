# QuickBar

给 AI 编程工具用户的插件管理器，主要的样子是 Claude 输入框上方的一条快捷栏。它管两件事：这个会话按哪一套规则做事，以及下一条消息附上哪些工具。装、更新和停用插件是应用自己的事，它不管。

接手的人先读 [local/HANDOFF.md](local/HANDOFF.md)：现状、这台电脑上的位置、还没做的事。它只留在本机，不进 git。

## 目录

| 位置 | 内容 |
|---|---|
| `.claude-plugin/` | `plugin.json` 是插件信息，`marketplace.json` 让这个仓库能直接被 Claude Code 安装 |
| `.agents/plugins/marketplace.json` | Codex 的安装入口，指向 `codex/plugins/quickbar`。没有它，Codex 会误装 Claude 版 |
| `hooks/` | 快捷栏本体，仓库最外层就是一个 Claude Code 插件 |
| `hooks/flows.ts` | 纯逻辑：读清单、找插件、拼文字。不引用 `claude-code` |
| `hooks/register.tsx` | 和 Claude Code 打交道的部分：读文件、改提示词、画界面 |
| `hooks/types.d.ts` | 会话里记住的几个值，以及它们的类型 |
| `codex/` | Codex 版：一个插件，加一个 Windows 悬浮栏。`codex/plugins/quickbar/flows.ts` 是 `hooks/flows.ts` 的副本，改了要重新复制，测试会核对两份是否相同 |
| `antigravity/` | Antigravity 版，直接引用 `hooks/flows.ts` |
| `README.md`、`INSTALL.md`、`docs/workflow-file.md` | 给使用者看的说明，会打进安装包 |
| `docs/architecture.md` | 为什么这样分，以及以后怎么接别的应用 |
| `assets/` | 图标，以及 README 里的图 |
| `scripts/` | 测试、出图、打包、安装 |
| `tests/` | 测试。`tests/fixtures/` 是假插件和假清单 |
| `local/` | 只留在本机的东西：交接、历史、Claude Code 的接口文档 |

## 命令

不用装依赖，也不用登录。测试用的是本机上的假模型，不花额度。`npm test` 跑 Claude 版和 Antigravity 版的快速测试。

| 命令 | 做什么 |
|---|---|
| `node scripts/dev.mjs test` | 单元测试、类型和清单检查，几秒 |
| `node scripts/dev.mjs session` | 开两个真的 Claude Code 会话，核对每条请求里带了什么：一个是日常使用，一个是照 README 从市场刚装上、没有任何清单的人，约 40 秒 |
| `node scripts/dev.mjs hover` | 用真鼠标从每个列表的最下面移到最上面，核对每一行都显示自己的说明，上方的按钮也点得到，约 1 分钟 |
| `node scripts/dev.mjs picture` | 按桌面端的排版规则画出快捷栏，宽窄各一份，存到 `out/bar.png` |
| `node scripts/dev.mjs all` | 上面四项 |
| `node scripts/dev.mjs cover` | 重画 README 里的图，存到 `assets/bar.png` |
| `node scripts/dev.mjs pack` | 测试通过后做出 `out/quickbar-<版本>.zip`，查一遍有没有密钥和个人信息，再从这个文件装进空环境跑一次 |
| `node scripts/dev.mjs install` | 测试通过后装到 `~/.claude/mods/quickbar`，新会话开始用 |
| `node scripts/antigravity.mjs <test、build 或 install>` | Antigravity 版的测试、打包和安装。`build` 和 `install` 要先运行 `npm install --prefix antigravity` |

程序会自己找 Claude Code。找不到时把 `claude.exe` 的完整路径写进环境变量 `QUICKBAR_CLAUDE`。

## 分支

按 git flow 管理。

| 分支 | 用途 |
|---|---|
| `main` | 已发布的版本。使用者从这里安装，所以不直接在上面提交 |
| `develop` | 下一版的内容 |
| `feature/<名字>` | 一项改动。从 `develop` 分出，做完合回 `develop` |
| `release/<版本>` | 发布前改版本号。从 `develop` 分出，合到 `main` 和 `develop` |
| `hotfix/<版本>` | 修已发布版本的急事。从 `main` 分出，合到 `main` 和 `develop` |

合并用 `git merge --no-ff`，合完删掉分支。每次合到 `main` 都打标签 `v<版本>`。

## 改代码时守住的几条

- 一个会话只有一套规则生效，默认一套都不加载。换一套就整段换掉，旧的不留。
- 工具只跟着下一条消息走一次，发完就清空。
- 快捷栏不能写死某个插件的名字。个人的短名、分组和规则都在 `~/.claude/quickbar/*.json`，不在代码里。
- `flows.ts` 不引用 `claude-code`，这样以后能拿到别的应用里用。
- 测试文件放 `tests/`，不放 `hooks/`，因为打包时会把 `hooks/` 整个放进去。
- 改了行为，就改 `scripts/session.mjs` 里的步骤；改了画面，就看 `out/bar.png`。图只是仿画，最后还要在应用里看一眼。
- 仓库里不放个人的清单、路径和用户名。这些写进 `local/`。

## 桌面端画图的规矩

这些是从桌面端 19.9903 的代码里读出来的，官方文档没有写全。

- 宽度的单位是一个字符宽，高度的单位是一行高。横向间距 1 是一个字符宽，纵向间距 1 是半行。
- 里面放了 `Box` 的按钮不会比内容更窄。想让一列能缩短，就写 `width={0}` 加 `flexGrow`。
- 细线用很矮的 `Box` 画：`height={0.05}`，背景色 `promptBorder`。
- 白色按钮是 `variant="primary"`，灰底是默认样式，`plain` 没有底色。
- 悬浮卡片的写法：一个带 `key` 的 `Box`，里面再放一个 `position="absolute" display="none" hover={{ display: 'flex' }}` 的 `Box`。卡片最宽 360 像素，不能放在按钮里面。
- 卡片总在那个带 `key` 的 `Box` 的正上方，位置没有参数可调，而且鼠标在卡片上也算在 `Box` 上。所以每个工具行的 `Box` 是一条没有宽度、和整个面板一样高的竖线，卡片就落在面板外面，不会压住别的行。改这里之后要跑 `hover`。
- 整条栏最高约 260 像素，再高就在里面滚动。
