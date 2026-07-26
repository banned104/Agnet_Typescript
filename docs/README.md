# 项目学习笔记

这里记录开发本项目时实际遇到的问题、对应代码位置和解决过程中理解的知识。每篇笔记先给出快速复习，再结合项目源码展开，方便以后从问题回到具体上下文。

## 命名规则

```text
NNN-YYYY-MM-DD-ascii-kebab-topic.md
```

- `NNN` 是跨分类共享、只增不改的三位序号。
- 日期是知识产生或问题提出的本地日期。
- 文件按主题归入 `语法/`、`工具/` 等目录。
- topic 使用 ASCII kebab-case，保证链接与跨平台路径稳定。

## 学习目录

| 编号 | 日期 | 分类 | 主题 | 项目来源 |
| --- | --- | --- | --- | --- |
| 001 | 2026-07-19 | 语法 | [Promise.all 并行等待多个异步任务](语法/001-2026-07-19-promise-all.md) | `src/index.ts` |
| 002 | 2026-07-19 | 工具 | [在 pnpm 项目中使用 Vercel Skills CLI](工具/002-2026-07-19-pnpm-dlx-skills-cli.md) | `package.json`、`skills-lock.json` |
| 003 | 2026-07-25 | 语法 | [LangChain tool() 与 Zod Schema：从参数描述到运行时校验](语法/003-2026-07-25-langchain-tool-zod-schema.md) | `src/index.ts`、`src/config/env.ts` |
| 004 | 2026-07-25 | 语法 | [箭头函数与数组 find、map：拆解工具调用循环](语法/004-2026-07-25-arrow-functions-find-map.md) | `src/index.ts` |
| 005 | 2026-07-26 | 语法 | [import type、StructuredToolInterface 与变量可能未定义](语法/005-2026-07-26-type-import-structured-tool-undefined.md) | `src/index.ts`、`tsconfig.json`、`@langchain/core` 类型声明 |
| 006 | 2026-07-27 | 语法 | [LangChain invoke()：执行工具与调用模型的边界](语法/006-2026-07-27-langchain-invoke.md) | `src/index.ts`、`src/agentTools/text_file_tools.ts`、`@langchain/core` |
