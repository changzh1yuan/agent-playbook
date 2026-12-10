# agent-playbook

一个仓库，记录我正在使用的全部 Agent skill。

## 方向

把散落在各处的 skill 收成一个入口：通用的工作方法开源出去，个人的项目约定留在本地。仓库按"这套 skill 想解决什么问题"组织，而不是按来源或作者。

```
skills/      通用 skill，任何人可用，开源
personal/    个人定制（项目路径、分支命名、业务约定），不入库
```

`personal/` 在 `.gitignore` 里，只存在于本机；想分享某个个人 skill 时，把它去敏后挪到 `skills/` 再提交。

## skills/ 里有什么

| skill | 用途 | 来源 |
|---|---|---|
| `surgical-development` | 目标明确的单一改动：最小完整实现、按风险验证、改完即停 | 自建，MIT |
| `in-your-own-words` | 动手前用自己的话复述用户目标和问题，核对理解 | [pstack](https://github.com/cursor/plugins/tree/main/pstack)，MIT |
| `bro` | 把上一条回复用大白话重说一遍，去黑话 | pstack，MIT |
| `show-me-your-work` | 长任务留可审计的 TSV 决策日志，收尾时对照会话自审 + 跨模型复核 | pstack（已适配 DSH），MIT |
| `pdf` | 读取、生成、审查 PDF，渲染后做版面检查 | [anthropics/skills](https://github.com/anthropics/skills)，Apache-2.0 |
| `skill-creator` | 新建、改进、评测 skill | anthropics/skills，Apache-2.0 |

三个 pstack 技能的版权声明见各自目录；`surgical-development` 的第三方声明见其 `THIRD_PARTY_NOTICES.md`。

## 安装

每个 skill 一个目录，入口都是 `SKILL.md`，符合 [Agent Skills](https://agentskills.io) 规范，可直接用 skills CLI 装：

```bash
npx skills add <owner>/agent-playbook --skill surgical-development
npx skills add <owner>/agent-playbook --skill in-your-own-words
```

或者把 `skills/<name>` 软链/复制到 Agent 的技能目录（`~/.claude/skills`、`~/.dsh/skills`、`~/.agents/skills` 等）。

## 本机怎么接到 Magpie

我本机用 [Magpie](https://github.com/yetone/magpie) 统一分发：Library 里的每个 skill 都是指向这个仓库对应目录的软链，`magpie library sync` 一次写进所有 Agent。`personal/` 下的 skill 同样走这条路，只是不进 Git。

## 维护约定

- 一个 skill 一个一级目录，SKILL.md 控制在 500 行内，超了往 `references/` 拆；脚本放 `scripts/`。
- 改 skill 的流程：先在这里改，再 `magpie library sync`，用 skill-creator 的评测方法验证后再提交。
- 第三方 skill 保留原 LICENSE 和版权行；本地改动在 SKILL.md 顶部或 README 里注明。

## License

`skills/` 下各 skill 按其自带许可证；自建部分为 MIT。
