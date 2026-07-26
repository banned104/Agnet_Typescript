---
id: "005"
title: "import type、StructuredToolInterface 与变量可能未定义"
category: "语法"
learned_on: "2026-07-26"
created_at: "2026-07-26T23:44:42+08:00"
project_sources:
  - "src/index.ts: 类型导入、tools 通用类型及工具调用判空（写作时第 7-87 行）"
  - "tsconfig.json: strict、verbatimModuleSyntax 与 noUncheckedIndexedAccess（写作时第 2-17 行）"
  - "node_modules/@langchain/core/dist/tools/types.d.ts: StructuredToolInterface（写作时第 143-175 行）"
  - "node_modules/@langchain/core/dist/messages/message.d.ts: 工具调用 id 可选字段（写作时第 121-143 行）"
tags:
  - "typescript"
  - "import-type"
  - "structured-tool-interface"
  - "undefined"
  - "type-narrowing"
---

# `import type`、`StructuredToolInterface` 与变量可能未定义

## 快速复习

- `import type { StructuredToolInterface } ...` 表示只导入 TypeScript 类型；它仅在编译期参与检查，生成 JavaScript 时会被删除。
- 项目启用了 `verbatimModuleSyntax`，因此纯类型必须显式使用 `import type`，或者在混合导入中写成 `{ type BaseMessage, HumanMessage }`。
- `StructuredToolInterface` 是 LangChain 所有结构化工具都能遵守的公共接口；把 `tools` 声明为 `StructuredToolInterface[]`，可以统一存放不同 Zod schema 的工具。
- “变量可能未定义”不是 TypeScript 猜错了，而是在提醒某条真实运行路径可能产生 `undefined`；先判断再使用叫作类型收窄。
- `find()` 返回 `T | undefined`，应使用 `if (!result) throw/continue`；可选的 `tool_call.id` 应检查或用 `tool_call.id ?? tool_call.name` 提供字符串兜底。
- 不要习惯性用 `!` 或 `as` 压制错误；它们通常只让编译器闭嘴，不会消除运行时风险。

## 知识来源

**原始问题：**

> `StructuredToolInterface` 是一种类型，必须在启用 `verbatimModuleSyntax` 时使用仅类型导入。这是什么？希望把 `type` 语法、`StructuredToolInterface` 的知识点，以及“变量可能未定义”的报错写成 Markdown。

**项目位置：**

- `src/index.ts` 第 7-8 行：值导入与仅类型导入。
- `src/index.ts` 第 34-36 行：`StructuredToolInterface[]` 工具数组与 `bindTools()`。
- `src/index.ts` 第 72-87 行：`tool_calls`、`find()` 结果以及 `tool_call.id` 的判空。
- `tsconfig.json` 第 7-10 行：严格类型检查相关配置。

**触发现象：**

1. 普通导入 `StructuredToolInterface` 时出现“必须使用仅类型导入”的错误。
2. 不给异构工具数组公共类型时，`.invoke()` 会因为多个不兼容签名组成联合类型而无法调用。
3. `find()` 结果和 `tool_call.id` 都可能是 `undefined`，不能直接当作确定值使用。

## 核心概念

### TypeScript 同时存在“值空间”和“类型空间”

阅读 TypeScript 时，可以先把名字分成两类：

| 空间 | 例子 | 运行时是否存在 | 用途 |
| --- | --- | --- | --- |
| 值空间 | 函数、变量、对象、部分 class | 存在 | 真正执行、创建对象、计算结果 |
| 类型空间 | `type`、`interface` | 不存在 | 编译时描述值应该长什么样 |

项目中的例子：

```ts
import { tool } from "@langchain/core/tools";
import type { StructuredToolInterface } from "@langchain/core/tools";
```

- `tool` 是可以调用的函数，属于值空间，JavaScript 运行时需要它。
- `StructuredToolInterface` 只用于检查工具对象的结构，属于类型空间，运行时没有这个对象。

可以把两者写在一个导入语句中：

```ts
import {
    tool,
    type StructuredToolInterface,
} from "@langchain/core/tools";
```

项目导入消息类型时已经使用了相同语法：

```ts
import {
    type BaseMessage,
    HumanMessage,
    ToolMessage,
    SystemMessage,
} from "@langchain/core/messages";
```

`BaseMessage` 只用于：

```ts
const messages: BaseMessage[] = [];
```

而 `HumanMessage` 等还要在运行时通过 `new` 创建实例，因此不能写成纯类型导入。

### `verbatimModuleSyntax` 为什么要求显式写 `type`

项目配置是：

```json
{
  "compilerOptions": {
    "verbatimModuleSyntax": true
  }
}
```

`verbatim` 可以理解成“按写下来的模块语法原样处理”。启用后，TypeScript 不再替开发者含糊地猜测某个导入是否应该保留到 JavaScript，而要求明确表达意图：

```ts
import { tool } from "@langchain/core/tools"; // 值导入：生成 JS 时保留
import type { StructuredToolInterface } from "@langchain/core/tools";
// 类型导入：生成 JS 时删除
```

这能避免程序在运行时尝试导入一个实际上不存在的接口，也让模块副作用和最终 JavaScript 更容易预测。

### `type` 关键字常见的三种位置

#### 1. 定义类型别名

```ts
type ToolName = string;

type ToolCall = {
    name: string;
    id?: string;
};
```

这里是在创建自己的类型名称。

#### 2. 整条导入都是类型

```ts
import type { StructuredToolInterface } from "@langchain/core/tools";
```

适合这一条导入中全部成员都是类型。

#### 3. 在混合导入中标记某个成员

```ts
import {
    type BaseMessage,
    HumanMessage,
} from "@langchain/core/messages";
```

这里 `BaseMessage` 是类型，`HumanMessage` 是运行时值。

要注意：`type` 不是把一个运行时对象“转换成类型”，它只是声明或标记编译期类型信息。

## `StructuredToolInterface` 是什么

### 先理解 `interface`

接口描述一个对象至少应该提供哪些属性和方法：

```ts
interface NamedTool {
    name: string;
    invoke(input: unknown): Promise<unknown>;
}
```

任何满足该结构的对象都可以被当作 `NamedTool` 使用。接口不负责创建对象，也不能这样执行：

```ts
new StructuredToolInterface(); // 错误：interface 不是运行时构造函数
```

### LangChain 公共工具接口的作用

当前 LangChain 类型声明中的 `StructuredToolInterface` 包含工具的公共能力，例如：

- `name`：工具名称；
- `schema`：参数 schema；
- `invoke(...)`：校验参数并执行工具；
- 其他 Runnable 和工具配置能力。

项目的四个工具拥有不同参数：

```text
listAllDirTool    → { dir: string }
execTool          → { command: string; workingDirectory?: string }
readTextFileTool  → { filePath: string }
writeFileTOol     → { filePath: string; content: string }
```

如果直接让 TypeScript 推断：

```ts
const tools = [
    listAllDirTool,
    execTool,
    readTextFileTool,
    writeFileTOol,
];
```

元素类型会接近四个具体工具的联合：

```ts
ListDirTool | ExecTool | ReadFileTool | WriteFileTool
```

每种工具的 `invoke()` 参数不同，联合类型上的多个调用签名无法互相兼容，于是可能出现“此表达式不可调用”。

项目现在使用公共接口统一异构集合：

```ts
const tools: StructuredToolInterface[] = [
    listAllDirTool,
    execTool,
    readTextFileTool,
    writeFileTOol,
];
```

这句话的意思不是“四个工具的 schema 变得相同”，而是：

> 在这个动态查找和执行的工具注册表中，只依赖所有结构化工具共同拥有的接口。

代价是放弃一部分“某个具体工具参数必须是哪种 shape”的静态精度。因此运行时仍必须依赖每个工具自己的 Zod schema 校验模型生成的参数。

## “变量可能未定义”到底是什么意思

### `undefined` 是一个真实的运行时值

下面三种情况都会产生 `undefined`：

```ts
const missing = ["a", "b"].find(value => value === "c");
// undefined：没有找到

const item = ["a", "b"][10];
// undefined：索引越界

const call: { id?: string } = {};
const id = call.id;
// undefined：可选属性没有提供
```

如果直接使用：

```ts
missing.toUpperCase();
```

运行时会发生错误，因为 `undefined` 没有 `toUpperCase()` 方法。TypeScript 的报错是在代码运行前提醒这条风险路径。

### 项目中哪些配置让检查更严格

```json
{
  "strict": true,
  "noUncheckedIndexedAccess": true,
  "exactOptionalPropertyTypes": true
}
```

| 配置 | 与当前问题的关系 |
| --- | --- |
| `strict` | 启用包括 `strictNullChecks` 在内的严格检查，不允许随意把 `undefined` 当作 `string` |
| `noUncheckedIndexedAccess` | 对 `array[index]` 等索引访问额外加入 `undefined` |
| `exactOptionalPropertyTypes` | 更精确地区分“属性缺失”和“属性明确赋值为 `undefined`” |

`find()` 的返回类型本来就是 `T | undefined`，即使关闭 `noUncheckedIndexedAccess` 也可能未定义。不要把所有此类错误都归因于同一个配置。

## 结合项目代码

### 1. `response.tool_calls` 可能不存在

```ts
if (!response.tool_calls || response.tool_calls.length === 0) {
    return response.content;
}

for (const tool_call of response.tool_calls) {
    // ...
}
```

输入：`response.tool_calls` 的类型允许没有该属性或没有调用。

处理：先检查“不存在或长度为 0”，并从函数返回。

输出：后面的控制流只能在它存在且非空时到达，因此 TypeScript 将它收窄为可遍历数组。

### 2. `find()` 的结果可能是 `undefined`

```ts
const toolFindResult = tools.find(
    t => t.name === tool_call.name
);

if (toolFindResult) {
    const toolResult = await toolFindResult.invoke(tool_call.args);
}
```

`find()` 的含义是“返回第一个匹配元素；找不到则返回 `undefined`”，所以类型是：

```ts
StructuredToolInterface | undefined
```

`if (toolFindResult)` 是类型守卫。在代码块内，TypeScript 会去掉 `undefined`，剩下：

```ts
StructuredToolInterface
```

更明确的失败处理写法是：

```ts
const toolFindResult = tools.find(
    tool => tool.name === tool_call.name
);

if (!toolFindResult) {
    throw new Error(`未找到工具：${tool_call.name}`);
}

const toolResult = await toolFindResult.invoke(tool_call.args);
```

这种写法叫提前退出，也常称 guard clause。它让后续主流程少一层缩进，并且模型请求未知工具时不会被静默忽略。

### 3. `tool_call.id` 是可选属性

LangChain 的工具调用类型允许：

```ts
id?: string
```

所以读取后的类型是：

```ts
string | undefined
```

而 `ToolMessage` 要求：

```ts
tool_call_id: string
```

项目使用空值合并运算符提供兜底：

```ts
tool_call_id: tool_call.id ?? tool_call.name
```

类型和运行过程是：

```text
tool_call.id: string | undefined
             ↓ 如果是 null/undefined，则取右边
tool_call.id ?? tool_call.name
             ↓
最终结果: string
```

也可以选择严格拒绝缺少 ID 的调用：

```ts
if (tool_call.id === undefined) {
    throw new Error(`工具调用 ${tool_call.name} 缺少 id`);
}

new ToolMessage({
    content: String(toolResult),
    tool_call_id: tool_call.id,
});
```

选“兜底”还是“报错”属于业务决策；关键是必须明确处理 `undefined`。

### 4. 数组索引也可能未定义

由于项目启用了 `noUncheckedIndexedAccess`：

```ts
const firstTool = tools[0];
// StructuredToolInterface | undefined
```

即使开发者现在看见数组里有四项，未来也可能变成空数组。正确处理方式仍是守卫：

```ts
const firstTool = tools[0];

if (!firstTool) {
    throw new Error("没有注册任何工具");
}

await firstTool.invoke(args);
```

## 常用的类型收窄方法

### 真值判断

```ts
if (value) {
    // 排除了 undefined、null、""、0、false 等假值
}
```

适合对象，例如 `toolFindResult`。如果空字符串或数字 0 是合法值，就不要用这种宽泛判断。

### 精确判断 `undefined`

```ts
if (value !== undefined) {
    // 这里只排除 undefined
}
```

适合需要保留 `""`、`0`、`false` 的场景。

### 提前返回或抛错

```ts
if (value === undefined) {
    throw new Error("缺少值");
}

// 此后 value 已被收窄
```

### 使用 `??` 提供默认值

```ts
const id = tool_call.id ?? tool_call.name;
```

只有左边为 `null` 或 `undefined` 时才使用右边。它和 `||` 不完全相同：

```ts
const a = "" ?? "default"; // ""
const b = "" || "default"; // "default"
```

因此，处理“可能未定义”通常优先考虑 `??`。

### 可选链只适合允许跳过操作的情况

```ts
toolFindResult?.invoke(tool_call.args);
```

如果没有工具，这行会静默返回 `undefined`。对 Agent 工具执行而言，未知工具通常应该明确报错或返回错误 ToolMessage，所以可选链未必是合适方案。

## 常见错误与注意事项

### 1. 普通导入纯类型

```ts
import { StructuredToolInterface } from "@langchain/core/tools";
```

在当前 `verbatimModuleSyntax` 配置下会报错。应写为：

```ts
import type { StructuredToolInterface } from "@langchain/core/tools";
```

### 2. 把 interface 当成可以创建的对象

```ts
new StructuredToolInterface();
```

接口编译后不存在。真正的工具对象由 `tool(...)` 等运行时函数创建，接口只检查这些对象是否符合约定。

### 3. 用非空断言隐藏风险

```ts
toolFindResult!.invoke(tool_call.args);
tool_call_id: tool_call.id!
```

`!` 只告诉编译器“相信我”，不会增加运行时检查。如果值真的不存在，程序仍会失败。只有已经由其他可靠不变量保证、但 TypeScript 无法识别时才谨慎使用。

### 4. 用 `as string` 强制转换

```ts
tool_call_id: tool_call.id as string
```

类型断言同样不会把 `undefined` 变成字符串。优先使用守卫或 `??`。

### 5. 误以为 `find()` 一定能找到

即使本地注册了工具，模型也可能返回拼写不同或未知的名称。`find()` 的 `undefined` 分支是真实的协议边界，应明确处理。

### 6. 忽略统一接口带来的静态精度变化

`StructuredToolInterface[]` 解决了异构工具联合类型无法统一调用的问题，但不会证明动态的 `tool_call.args` 一定匹配被找到工具的 schema。最终仍要由该工具的 Zod schema 在运行时校验。

### 7. 当前文件还有独立语法错误

写作时运行 `pnpm exec tsc --noEmit`，当前首先报告：

```text
src/index.ts(93,1): error TS1005: “}” expected
```

这表示 `src/index.ts` 末尾的 `for`、函数等代码块没有全部闭合。语法错误可能使 TypeScript 暂时无法继续报告后面的类型问题；应先数清并补齐代码块的大括号，再检查剩余诊断。本文仅记录该现状，没有修改业务代码。

## 自测问题

1. 为什么 `tool` 使用普通导入，而 `StructuredToolInterface` 使用 `import type`？
2. `StructuredToolInterface[]` 如何解决多个不同 schema 工具组成的联合类型问题？
3. `tools.find(...)` 与 `tools[0]` 为什么都可能得到 `undefined`，它们分别受什么 API 或配置影响？
4. `tool_call.id ?? tool_call.name` 与 `tool_call.id!` 在运行时安全性上有什么区别？

## 参考资料

- 以当前项目 `src/index.ts`、`tsconfig.json` 和本地安装的 `@langchain/core` 类型声明为准。
- TypeScript 编译器配置所对应的语言语义：`strictNullChecks`、`verbatimModuleSyntax`、`noUncheckedIndexedAccess` 与 `exactOptionalPropertyTypes`。
- 项目已有笔记：[箭头函数与数组 find、map：拆解工具调用循环](004-2026-07-25-arrow-functions-find-map.md)。
- 项目已有笔记：[LangChain tool() 与 Zod Schema：从参数描述到运行时校验](003-2026-07-25-langchain-tool-zod-schema.md)。
