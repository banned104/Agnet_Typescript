---
id: "002"
title: "在 pnpm 项目中使用 Vercel Skills CLI"
category: "工具"
learned_on: "2026-07-19"
created_at: "2026-07-20T00:18:31+08:00"
project_sources:
  - "package.json: devEngines.packageManager（写作时第 17-23 行）"
  - "skills-lock.json: 项目级 Skills 安装记录"
tags:
  - "pnpm"
  - "skills-cli"
  - "opencode"
  - "package-manager"
---

# 在 pnpm 项目中使用 Vercel Skills CLI

## 快速复习

- `npx` 属于 npm；当前项目通过 `devEngines` 指定 pnpm，因此运行 `npx skills` 会触发 `EBADDEVENGINES`。
- pnpm 中与 `npx skills ...` 对应的一次性命令是 `pnpm dlx skills ...`。
- `pnpm dlx` 临时下载并运行包；`pnpm exec` 只执行已经安装在当前项目依赖中的命令。
- 安装 OpenCode 项目级 Skill 可使用 `pnpm dlx skills add <source> --skill <name> --agent opencode`。
- 项目级安装会随仓库共享；添加 `--global` 才是用户级安装。

## 知识来源

**原始现象：**

```text
npm error code EBADDEVENGINES
npm error Invalid name "pnpm" does not match "npm" for "packageManager"
current:  { name: "npm", version: "11.17.0" }
required: { name: "pnpm", version: "^11.13.1" }
```

**原始问题：**

> `npx skills` 是 Vercel 公司的安装 Skills 的包，在 pnpm 下怎么用？

**项目位置：** `package.json` 的 `devEngines.packageManager`，写作时第 17-23 行。

## 核心概念

### 为什么 npx 被拒绝

当前项目声明了开发时使用的包管理器：

```json
{
  "devEngines": {
    "packageManager": {
      "name": "pnpm",
      "version": "^11.13.1",
      "onFail": "download"
    }
  }
}
```

`npx` 实际由 npm 提供。执行下面的命令时：

```powershell
npx skills
```

npm 会先读取当前目录的 `package.json`，发现项目要求 `pnpm ^11.13.1`，但当前执行者是 npm，于是在 Skills CLI 启动前就报出 `EBADDEVENGINES`。

因此这不是 `skills` 包本身安装失败，也不是 API 或网络问题，而是项目主动阻止混用包管理器。

## pnpm 下的对应命令

Vercel 官方文档以 npm 用户为主，所以示例写成：

```powershell
npx skills <command>
```

在当前项目中，替换为：

```powershell
pnpm dlx skills <command>
```

常用命令对应关系如下：

| 目的 | npm 示例 | 当前项目使用 |
| --- | --- | --- |
| 查看帮助 | `npx skills` | `pnpm dlx skills` |
| 搜索 Skill | `npx skills find typescript` | `pnpm dlx skills find typescript` |
| 查看仓库内容 | `npx skills add owner/repo --list` | `pnpm dlx skills add owner/repo --list` |
| 安装 Skill | `npx skills add owner/repo` | `pnpm dlx skills add owner/repo` |
| 查看已安装项 | `npx skills list` | `pnpm dlx skills list` |
| 更新 Skill | `npx skills update` | `pnpm dlx skills update` |
| 删除 Skill | `npx skills remove name` | `pnpm dlx skills remove name` |
| 初始化 Skill | `npx skills init my-skill` | `pnpm dlx skills init my-skill` |

## pnpm dlx 与 pnpm exec

### pnpm dlx：临时下载后运行

```powershell
pnpm dlx skills find typescript
```

适合偶尔使用 CLI。`skills` 不需要出现在当前项目的 `package.json` 中，pnpm 会把它下载到临时环境并运行对应二进制文件。

需要固定使用最新版时可以显式写：

```powershell
pnpm dlx skills@latest find typescript
```

### pnpm exec：运行项目已经安装的命令

如果先把 CLI 安装成开发依赖：

```powershell
pnpm add --save-dev skills
```

之后才可以使用：

```powershell
pnpm exec skills find typescript
```

当前项目不需要长期依赖 Skills CLI，因此使用 `pnpm dlx` 更合适，也不会因为一个偶尔使用的管理工具改变应用依赖。

## 安装 OpenCode Skill

### 项目级安装

```powershell
pnpm dlx skills add https://github.com/anthropics/skills --skill skill-creator --agent opencode --copy --yes
```

参数含义：

| 参数 | 作用 |
| --- | --- |
| `add <source>` | 从 GitHub 仓库发现并安装 Skills |
| `--skill skill-creator` | 只选择指定 Skill |
| `--agent opencode` | 安装给 OpenCode |
| `--copy` | 复制文件，避免 Windows 符号链接权限问题 |
| `--yes` | 跳过交互确认，适合明确知道安装内容时使用 |

本项目执行后的主要结果是：

```text
.agents/skills/skill-creator/
skills-lock.json
```

`skills-lock.json` 记录安装来源和版本，作用类似 Skills 的项目锁文件。

### 全局安装

如果希望所有项目都可以使用，增加 `--global`：

```powershell
pnpm dlx skills add https://github.com/anthropics/skills --skill skill-creator --agent opencode --global --copy --yes
```

本项目使用项目级安装，因为文档 Skill 的目录分类、编号和模板属于当前仓库约定，应当跟随仓库一起共享。

## 本次实际执行结果

本项目使用下面的命令安装了 `skill-creator`：

```powershell
pnpm dlx skills add https://github.com/anthropics/skills --skill skill-creator --agent opencode --copy --yes
```

CLI 成功发现 Anthropic 仓库中的 Skills，只安装了 `skill-creator`，并报告：

```text
Gen: Safe
Socket: 0 alerts
Snyk: Low Risk
```

之后在 `.agents/skills` 目录使用以下命令初始化本项目的文档 Skill：

```powershell
pnpm dlx skills init project-learning-docs
```

## 常见错误与注意事项

### 在 pnpm 项目中继续使用 npx

只要当前 `package.json` 继续要求 pnpm，npm 11 就可能在命令真正执行前抛出 `EBADDEVENGINES`。直接使用 `pnpm dlx`，不要为了运行一次 CLI 删除项目约束。

### 混淆 dlx 和 exec

未安装本地依赖时执行：

```powershell
pnpm exec skills
```

通常会提示找不到命令。需要临时下载时应使用 `pnpm dlx skills`。

### 混用锁文件

项目已经使用 `pnpm-lock.yaml`，不应再用 npm 安装依赖并生成 `package-lock.json`。混用锁文件可能导致本地、CI 和其他开发者安装出不同依赖树。

### 安装后当前会话未出现新 Skill

OpenCode 在启动时加载 Skill。新建或修改 Skill 后，应退出并重新启动 OpenCode；当前已经运行的会话通常不会热加载配置期文件。

### 安装第三方 Skill 前先审查

Skill 会给代理提供操作说明，可能包含脚本或命令。安装前应查看来源、内容和安全报告，不要仅根据名称信任未知仓库。

## 自测问题

1. 为什么当前项目执行 `npx skills` 时，Skills CLI 还没启动就报错？
2. `pnpm dlx skills` 和 `pnpm exec skills` 分别适合什么情况？
3. 怎样只给 OpenCode 安装某个指定 Skill？
4. 为什么本项目的文档 Skill 更适合项目级而不是全局安装？

## 参考资料

- [Vercel Labs：Skills CLI](https://github.com/vercel-labs/skills)
- [Skills CLI 官方文档](https://skills.sh/docs/cli)
- [Anthropic skill-creator](https://skills.sh/anthropics/skills/skill-creator)
- 当前项目 `package.json`、`skills-lock.json` 和实际命令输出。
