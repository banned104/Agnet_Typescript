---
id: "003"
title: "LangChain tool() 与 Zod Schema：从参数描述到运行时校验"
category: "语法"
learned_on: "2026-07-25"
created_at: "2026-07-25T20:59:02+08:00"
project_sources:
  - "src/index.ts: readFileTool 定义及工具调用循环（写作时第 24-119 行）"
  - "src/config/env.ts: EnvSchema 与 safeParse（写作时第 19-34 行）"
  - "package.json: LangChain 与 Zod 依赖版本（写作时第 35-40 行）"
tags:
  - "langchain"
  - "tool-calling"
  - "zod"
  - "schema"
  - "typescript"
---

# LangChain `tool()` 与 Zod Schema：从参数描述到运行时校验

## 快速复习

- `tool(handler, config)` 把一个普通函数包装成模型可调用的工具：第一个参数负责真正执行，第二个参数负责声明工具协议。
- `schema: z.object({ filePath: z.string().describe("要读取的文件路径") })` 表示工具接收的**整个参数**必须是对象，其中必填字段 `filePath` 必须是字符串；它不是只给 TypeScript 看的一条类型注解。
- `z.object({...})` 括号里的对象叫 **shape（形状定义）**；每个属性的值不是示例数据，而是负责验证该属性的子 schema。
- `.describe(...)` 添加给人或模型阅读的元数据，不改变字段类型，也不会把字符串自动转换成文件路径。
- 一条完整链路是：Zod schema 声明参数 → LangChain 把工具说明绑定给模型 → 模型生成 `toolCall.args` → `invoke()` 校验参数 → handler 执行 → `ToolMessage` 返回模型。
- TypeScript 类型只在编译期工作；Zod schema 是运行时对象。`z.infer<typeof schema>` 可以从同一份 schema 推导 TypeScript 类型，避免重复声明。

## 知识来源

**原始问题：**

> 我只知道 `filePath: z.string().describe("要读取的文件路径")` 可以用来描述 tools，但是只是知其然不知其所以然，很有一种盲人摸象的感觉，希望了解 `index.ts` 中 `tool()`、第二个参数中的 `z.object`，以及 Zod 库的全景。

**项目位置：**

- `src/index.ts` 的 `readFileTool`（写作时第 24-53 行）。
- `src/index.ts` 的工具调用循环（写作时第 83-119 行）。
- `src/config/env.ts` 的 `EnvSchema`（写作时第 19-34 行）。
- 项目使用 `@langchain/core ^1.2.3` 和 `zod ^4.4.3`。

**触发困惑：** 单独看 `filePath: z.string().describe(...)`，很容易把它理解成普通对象值、TypeScript 类型声明或只供模型阅读的文字。它实际上同时参与“参数结构声明、运行时校验、类型推导和工具协议生成”，但这几层的职责并不相同。

## 核心概念：先建立全景

```text
开发者写 Zod schema
        ↓
tool(handler, { name, description, schema }) 创建工具
        ↓
model.bindTools(tools) 把工具协议提供给模型
        ↓
模型决定是否调用，并生成 { name, args, id }
        ↓
selectedTool.invoke(toolCall) 校验 toolCall.args
        ↓
handler({ filePath }) 真正读取文件
        ↓
ToolMessage 被放回 messages，模型继续生成最终回答
```

这里有三个世界，必须分开理解：

| 世界 | 项目中的写法 | 什么时候工作 | 主要作用 |
| --- | --- | --- | --- |
| TypeScript 类型 | 推导出的 `{ filePath: string }` | 编译、编辑器检查时 | 帮开发者发现类型错误，运行后会被擦除 |
| Zod schema | `z.object({ filePath: z.string() })` | JavaScript 运行时 | 检查不可信输入，成功后给出可信数据 |
| 工具协议 | `name`、`description`、可表达的 schema 信息 | 模型选择和构造工具调用时 | 告诉模型“有什么工具、何时用、参数怎样填” |

它们相互连接，但不是同一个东西。模型即使看到了 schema，仍可能生成错误参数，所以执行边界仍要校验。

## 结合项目代码：`tool()` 两个参数逐层拆解

项目中的最小完整代码是：

```ts
const readFileTool = tool(
    async ({filePath}) => {
        const content = await fs.readFile(filePath, "utf-8");
        return `content: ${content}`;
    },
    {
        name: "read_file",
        description: "使用此工具读取文件, 当用户要求读取文件/查看代码/分析文件内容时, 请使用此工具",
        schema: z.object({
            filePath: z.string().describe("要读取的文件路径"),
        }),
    }
)
```

### 第一个参数：handler，负责“做事”

```ts
async ({ filePath }) => { /* ... */ }
```

这个回调收到的不是一个字符串，而是一个对象。`{ filePath }` 是对象解构，近似等价于：

```ts
async (args) => {
    const filePath = args.filePath;
}
```

因此当前 `src/index.ts` 第 25 行“参数是一个字符串类型的路径”的注释不准确。准确说法是：

```ts
// 参数是形如 { filePath: string } 的对象；回调异步返回 Promise<string>
```

handler 的输入结构由第二个参数里的 `schema` 约束。handler 返回的字符串会成为工具执行结果，而不是直接成为最终对用户说的话；它还要作为 `ToolMessage` 回到模型上下文。

### 第二个参数：config，负责“声明协议”

```ts
{
    name: "read_file",
    description: "...",
    schema: z.object({...}),
}
```

| 属性 | 回答的问题 | 本项目中的含义 |
| --- | --- | --- |
| `name` | 工具叫什么？ | 模型生成调用时使用 `read_file`；本地也按该名称查找工具 |
| `description` | 什么时候应该用它？ | 告诉模型读取文件、查看代码、分析文件时可选择此工具 |
| `schema` | 调用时参数长什么样？ | 参数必须包含字符串字段 `filePath`，并附带字段说明 |

`description` 描述整个工具，字段上的 `.describe()` 描述某个参数。两者不能互相替代。

## `z.object()` 到底创建了什么

### 它不是数据，而是数据的“检查说明书”

```ts
const ReadFileArgsSchema = z.object({
    filePath: z.string().describe("要读取的文件路径"),
});
```

外层 `z.object(...)` 创建一个对象 schema。传入的：

```ts
{
    filePath: z.string()
}
```

叫 object shape。它的阅读规则是：

1. `filePath`：未来输入对象必须匹配的属性名。
2. `z.string()`：这个属性对应的子 schema，要求运行时值是字符串。
3. `.describe(...)`：给这个子 schema 增加说明元数据。
4. 没有 `.optional()`：所以该属性默认必填。

可以把 schema 主动拿出来验证，而不依赖 LangChain：

```ts
ReadFileArgsSchema.parse({ filePath: "package.json" }); // 成功
ReadFileArgsSchema.parse({ filePath: 123 });            // 抛 ZodError
ReadFileArgsSchema.parse({});                           // 抛 ZodError：缺少必填字段
```

注意，`z.string()` 默认做严格类型检查，不等于 `String(value)`：它不会因为传入 `123` 就自动得到 `"123"`。

### `.describe()` 做什么、不做什么

```ts
z.string().describe("要读取的文件路径")
```

它做的是：给 schema 附加语义说明，让工具协议、文档生成器或开发者有机会读取这段文字。

它不做的是：

- 不检查路径是否存在；
- 不检查是不是绝对路径；
- 不读取文件；
- 不改变 `string` 类型；
- 不保证模型一定填对；
- 不提供目录穿越等安全防护。

如果需要额外规则，应继续组合校验，例如：

```ts
const schema = z.object({
    filePath: z.string().min(1, "文件路径不能为空"),
});
```

至于“文件是否存在”，通常要在 handler 调用文件系统时判断，因为那不是字符串自身能够证明的属性。

## Schema 是一棵树，不是一条孤立语句

理解“全景”的关键，是把 schema 看成由小节点组合起来的一棵树：

```text
ZodObject                         整个工具参数
└── filePath: ZodString           一个字段
    ├── min(1)                    字符串规则（可选）
    └── describe("...")          字段元数据
```

更复杂的工具仍然只是继续组合：

```ts
const SearchArgsSchema = z.object({
    query: z.string().min(1).describe("搜索关键词"),
    limit: z.number().int().positive().default(10)
        .describe("最多返回多少条"),
    extensions: z.array(z.string()).optional()
        .describe("只搜索这些扩展名"),
    mode: z.enum(["literal", "regex"]).default("literal"),
});
```

对应关系是：

| 写法 | 输入含义 |
| --- | --- |
| `z.string()` | 必须是字符串 |
| `z.number()` | 必须是数字 |
| `z.boolean()` | 必须是布尔值 |
| `z.object({...})` | 必须是匹配指定 shape 的对象 |
| `z.array(itemSchema)` | 必须是数组，且每项都匹配 `itemSchema` |
| `z.enum(["a", "b"])` | 只能是列出的字符串之一 |
| `z.union([a, b])` | 匹配 `a` 或 `b` 中至少一个 schema |
| `.optional()` | 可以缺少或为 `undefined` |
| `.nullable()` | 值可以为 `null`，但字段仍可能是必填的 |
| `.nullish()` | 可以为 `null` 或 `undefined` |
| `.default(value)` | 输入为 `undefined` 时提供默认值 |
| `.refine(predicate)` | 添加自定义校验，通常不改变输出值 |
| `.transform(fn)` | 校验后改变输出值，输入类型和输出类型可能不同 |

### `optional`、`nullable` 和 `default` 不相同

```ts
const Example = z.object({
    a: z.string().optional(), // {} 合法，{ a: undefined } 也可被接受
    b: z.string().nullable(), // 必须关注字段存在性；值允许 string 或 null
    c: z.string().default("x"), // 缺少/undefined 时解析结果中得到 "x"
});
```

对工具参数而言，是否 optional 会影响模型看到的“必填字段”概念；default 则还会影响解析后的结果。不要只为了少报错就把所有字段都设成 optional，否则 handler 会被迫处理大量缺失值。

### `refine` 与 `transform` 的边界

```ts
const NonEmptyPath = z.string().refine(
    value => value.trim().length > 0,
    "路径不能为空",
);

const TrimmedPath = z.string().transform(value => value.trim());
```

- `refine` 回答“这个值合不合法？”
- `transform` 回答“合法输入应转换成什么输出？”

包含异步 refine/transform 时，要使用 `parseAsync`/`safeParseAsync`。另外，一些自定义校验和转换很难完整表示为给模型看的 JSON Schema；因此不能认为“Zod 能执行的所有逻辑，模型都能从工具参数声明中看懂”。

## `parse`、`safeParse` 与类型推导

### `parse`：失败时抛异常

```ts
const args = ReadFileArgsSchema.parse(input);
// 运行到这里时，args 已被验证，可以按 { filePath: string } 使用
```

适合：失败应立即进入异常处理流程的边界。

### `safeParse`：失败时返回结果对象

项目的环境变量校验已经展示了这条完整链路：

```ts
const EnvSchema = z.object({
    LLM_BASE_URL: z.string().url(),
    LLM_API_KEY: z.string().min(1, "API key is required"),
});

const parsedEnv = EnvSchema.safeParse(process.env);

if (!parsedEnv.success) {
    console.error(z.prettifyError(parsedEnv.error));
    process.exit(1);
}

parsedEnv.data.LLM_BASE_URL;
```

`safeParse` 不抛出普通校验异常，而是返回一个可判别联合：

```ts
{ success: true, data: 已验证数据 }
// 或
{ success: false, error: ZodError }
```

这就是为什么检查 `success` 后，TypeScript 能知道成功分支里存在 `data`。

### `z.infer`：从运行时 schema 得到编译期类型

```ts
type ReadFileArgs = z.infer<typeof ReadFileArgsSchema>;
// 等价理解：{ filePath: string }
```

这里的 `typeof` 先取得变量 `ReadFileArgsSchema` 的 TypeScript 类型，`z.infer` 再提取该 schema 的输出类型。schema 是唯一事实来源，字段变化后类型会跟着变化。

如果使用了 transform，输入类型和输出类型可能不同：

```ts
const LengthSchema = z.string().transform(value => value.length);

type Input = z.input<typeof LengthSchema>;   // string
type Output = z.output<typeof LengthSchema>; // number
type Inferred = z.infer<typeof LengthSchema>; // number，默认指输出类型
```

## 项目里的工具调用为什么能闭环

### 1. 把工具绑定给模型

```ts
const tools = [readFileTool];
const modelWithTools = model.bindTools(tools);
```

这一步提供工具能力说明。它不会立即读取文件，也不表示每次请求一定调用工具；是否调用由模型结合用户消息、工具名、描述和参数 schema 决定。

### 2. 模型只返回调用请求

```ts
let response = await modelWithTools.invoke(messages);
```

当 `response.tool_calls` 有内容时，模型是在请求宿主程序执行工具。模型自身没有执行本地 `fs.readFile`。

一个调用可直观理解为：

```ts
{
    id: "call_...",
    name: "read_file",
    args: { filePath: "package.json" }
}
```

### 3. 本地按名称找到工具并执行

```ts
const selectedTool = tools.find(t => t.name === toolCall.name);
return await selectedTool.invoke(toolCall);
```

这里才真正跨过执行边界：LangChain 取出调用参数、依照 schema 校验，并在成功时运行 handler。传入完整 `toolCall` 还保留调用 ID，便于把结果对应回原请求。

### 4. 工具结果回到模型

```ts
messages.push(...toolMessages);
response = await modelWithTools.invoke(messages);
```

工具结果不是流程终点。模型看到文件内容或错误信息后，才继续分析并生成最终自然语言回答。

## 如何从零设计一个工具 schema

不要从某一行 Zod 语法开始猜，按下面顺序设计：

1. **handler 真正需要什么输入？** 例如路径、编码、是否允许截断。
2. **整个输入对象长什么样？** 先用普通数据举出合法实例。
3. **每个字段是什么基础类型？** 对应 `z.string()`、`z.number()` 等。
4. **哪些字段必填？** 只有确实可缺失的字段才 `.optional()`。
5. **有哪些运行时约束？** 例如非空、正数、枚举范围。
6. **模型需要哪些语义提示？** 使用字段 `.describe()`；使用工具 `description` 说明调用时机。
7. **哪些规则不能只靠 schema？** 文件权限、路径白名单、网络访问等必须由 handler 继续防护。

例如先写合法输入：

```ts
{
    filePath: "package.json",
    encoding: "utf-8"
}
```

再翻译成 schema：

```ts
const ReadFileArgsSchema = z.object({
    filePath: z.string().min(1).describe("相对于项目根目录的文件路径"),
    encoding: z.enum(["utf-8", "base64"]).default("utf-8")
        .describe("读取文件时使用的编码"),
});
```

最后让 handler 的解构字段与 schema 属性名保持一致。若 schema 写 `path`，handler 却解构 `filePath`，含义再正确也无法配合。

## 常见错误与注意事项

### 1. 把 shape 当成示例数据

```ts
z.object({ filePath: z.string() })
```

里面的 `z.string()` 是验证器，不是 `filePath` 的实际值。实际值会在将来的 `toolCall.args` 中出现。

### 2. 把 `.describe()` 当成校验规则

描述只解释语义；非空要 `.min(1)`，格式限制要相应 schema 方法或 `refine`，文件可访问性要在 handler 中验证。

### 3. 认为 TypeScript 已经保证模型参数安全

模型输出、JSON、环境变量和用户输入都来自运行时。TypeScript 不会在生产运行时替你拒绝 `{ filePath: 123 }`，Zod 才负责这个边界。

### 4. 只绑定工具，不执行工具循环

`bindTools()` 只让模型知道工具。宿主程序仍须读取 `tool_calls`、选择并调用工具、把 `ToolMessage` 送回模型。项目第 83-119 行正是在完成这个循环。

### 5. schema 与 handler 不同步

重命名字段、增加 optional 或 transform 后，应同时检查 handler 看到的是哪个输出类型。最稳妥的方式是复用同一个命名 schema，并用 `z.infer`/`z.input`/`z.output`理解它。

### 6. 把参数校验等同于安全授权

`z.string()` 只能证明“这是字符串”，不能证明路径位于项目目录、用户有权读取、文件不是敏感配置。真实文件工具通常还需要解析绝对路径、限制允许根目录并拒绝敏感目标。

### 7. 忽略 Zod 转工具协议时的表达边界

对象、字符串、数字、数组、枚举等结构容易被工具协议表达；任意 JavaScript `refine`、复杂 transform 和外部状态校验不一定能完整传达给模型。给模型的声明用于引导，运行时解析和 handler 防护才是最终裁决。

## 自测问题

1. 为什么 `async ({ filePath }) => ...` 的参数不是字符串，而是对象？
2. `description` 与 `filePath` 上的 `.describe()` 分别描述什么？
3. TypeScript 类型、Zod schema 和模型工具协议分别在哪个阶段工作？
4. `.optional()`、`.nullable()`、`.default()` 有什么差别？为什么 `.describe()` 不能验证文件存在？

## 参考资料

- 以当前项目 `src/index.ts`、`src/config/env.ts` 和锁定依赖版本的实际用法为准。
- Zod v4 随包 README 与公开类型 API：`parse`、`safeParse`、`z.infer`、`z.input`、`z.output` 及 schema 组合器。
- LangChain `@langchain/core` 的 `tool`、`bindTools`、`invoke` 与 `ToolMessage` 接口，以本项目锁定的 1.2.3 版本为准。
