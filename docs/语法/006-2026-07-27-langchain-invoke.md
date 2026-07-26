---
id: "006"
title: "LangChain invoke()：执行工具与调用模型的边界"
category: "语法"
learned_on: "2026-07-27"
created_at: "2026-07-27T00:00:09+08:00"
project_sources:
  - "src/index.ts: 模型 invoke 与工具 invoke 调用循环（写作时第 68-87 行）"
  - "src/agentTools/text_file_tools.ts: tool() handler 与 schema 定义"
  - "node_modules/@langchain/core/dist/runnables/base.d.ts: Runnable.invoke 抽象签名（写作时第 26 行）"
  - "node_modules/@langchain/core/dist/tools/index.js: StructuredTool.invoke/call 实现（写作时第 81-160 行）"
  - "node_modules/@langchain/core/dist/language_models/chat_models.js: BaseChatModel.invoke 实现（写作时第 82-84 行）"
tags:
  - "langchain"
  - "invoke"
  - "runnable"
  - "tool-calling"
  - "typescript"
---

# LangChain `invoke()`：执行工具与调用模型的边界

## 快速复习

- `invoke(input)` 是 LangChain Runnable 的统一“执行一次”接口：接收一个输入，异步返回一个输出。
- `toolFindResult.invoke(tool_call.args)` 会在本地校验参数并执行工具 handler；它本身不会把结果发送给在线模型。
- `modelWithTools.invoke(messages)` 才会调用聊天模型供应商，把消息数组发送给在线模型并等待回复。
- 当前项目先取得工具原始返回值，再包装成 `ToolMessage` 放入 `messages`；下一轮调用模型时，工具结果才进入模型上下文。
- 因为 `invoke()` 返回 `Promise`，通常需要 `await`；没有 `await` 得到的是尚未完成的 Promise，而不是最终结果。

## 知识来源

**原始问题：**

> `const toolResult = await toolFindResult.invoke(tool_call.args);` 是否是调用 tool、传入参数，然后其返回值通过 `invoke` 发送给在线模型？`invoke` 到底是什么？

后续补充问题：为什么下面这种 Agent 示例在调用工具之后，没有紧接着再写一次 `model.invoke()`？

**项目位置：** `src/index.ts` 的 Agent 循环，写作时第 68-87 行。

**触发困惑：** 项目里工具和模型都使用名为 `invoke()` 的方法，容易误以为每个 `invoke()` 都在访问在线模型。实际上它是一个统一接口名，真正做什么取决于点号左边的对象。

## 核心概念

### 先看点号左边是谁

同样叫 `invoke()`，行为由调用者决定：

```ts
toolFindResult.invoke(tool_call.args);
// 点号左边是工具：执行工具

modelWithTools.invoke(messages);
// 点号左边是聊天模型：调用模型
```

可以类比普通 JavaScript：

```ts
printer.run();
car.run();
```

方法名相同不代表内部行为相同。`printer.run()` 可能启动打印，`car.run()` 可能让汽车行驶。

### Runnable：LangChain 的统一可执行接口

LangChain 将模型、工具、提示模板和组合链等可执行组件抽象为 Runnable。它们共享的核心形式可以简化成：

```ts
abstract invoke(input, options?): Promise<output>;
```

从三个角度理解：

| 阶段 | 含义 |
| --- | --- |
| 输入 | 交给当前组件处理的数据 |
| 处理 | 由点号左边的具体 Runnable 决定 |
| 输出 | 异步返回该组件的执行结果 |

因此，`invoke` 可以直观翻译成：

> 使用这个 Runnable 处理一次输入，并等待一次输出。

它不是 JavaScript 或 TypeScript 关键字，而是 LangChain 类和接口约定的方法名。

### 为什么需要 `await`

`invoke()` 返回 Promise：

```ts
const pending = toolFindResult.invoke(tool_call.args);
// pending 是 Promise，不是最终工具结果

const toolResult = await pending;
// toolResult 才是执行完成后的结果
```

合并写法就是：

```ts
const toolResult = await toolFindResult.invoke(tool_call.args);
```

`await` 会暂停当前 `async` 函数的后续代码，等待 Promise 成功得到结果；如果 Promise 失败，则抛出异常并进入相应的 `catch`。

## 结合项目代码

当前 Agent 循环的关键流程是：

```ts
const response = await modelWithTools.invoke(messages);

for (const tool_call of response.tool_calls) {
    const toolFindResult = tools.find(
        tool => tool.name === tool_call.name
    );

    if (toolFindResult) {
        const toolResult = await toolFindResult.invoke(tool_call.args);

        messages.push(new ToolMessage({
            content: toolResult,
            tool_call_id: tool_call.id ?? tool_call.name,
        }));
    }
}
```

### 第一次：模型的 `invoke()`

```ts
const response = await modelWithTools.invoke(messages);
```

输入：

```ts
messages
```

处理：`ChatOpenAI` 将消息转换为模型请求，通过配置的供应商接口调用在线模型。

输出：模型回复消息。它可能包含普通文本，也可能包含：

```ts
response.tool_calls
```

工具调用只是模型提出的执行请求。此时模型没有亲自访问本地文件系统或执行命令。

### 第二次：工具的 `invoke()`

```ts
const toolResult = await toolFindResult.invoke(tool_call.args);
```

输入：模型生成的参数对象，例如：

```ts
{ dir: "./src" }
```

根据当前 LangChain 版本的本地实现，工具调用大致经过：

```text
tool_call.args
      ↓
使用工具自己的 Zod schema 解析、校验
      ↓
执行 tool(...) 第一个参数中的 handler
      ↓
等待 handler 完成
      ↓
返回工具结果到 toolResult
```

假设找到的是目录工具，它最终执行的业务逻辑类似：

```ts
async ({ dir }) => {
    const files = await fs.readdir(dir);
    return `目录内容:\n${files.map(file => `- ${file}`).join("\n")}`;
}
```

这一阶段发生在运行 Agent 程序的本地 Node.js 进程中，不是在线模型内部。

### 第三步：包装 `ToolMessage`

```ts
messages.push(new ToolMessage({
    content: toolResult,
    tool_call_id: tool_call.id ?? tool_call.name,
}));
```

这一步只是：

1. 把工具原始结果包装成模型能识别的工具消息；
2. 使用 `tool_call_id` 将结果与模型之前的工具请求关联；
3. 把消息加入本地 `messages` 数组。

`messages.push(...)` 仍然没有访问网络，只是在修改本地数组。

### 第四步：下一轮再次调用模型

当前代码位于迭代循环内。下一轮执行：

```ts
const response = await modelWithTools.invoke(messages);
```

这时 `messages` 已经包含 `ToolMessage`，工具结果才随消息一起发送给在线模型。模型读取结果后，可以：

- 直接生成最终回答；
- 根据结果请求调用另一个工具；
- 继续多轮工具调用。

## 补充示例：为什么工具后面没有紧跟 `model.invoke()`

用户提供的示例核心代码如下。为突出调用循环，系统提示词和具体任务文本使用注释省略，其余控制流程保持一致：

```ts
const tools = [
    readFileTool,
    writeFileTool,
    executeCommandTool,
    listDirectoryTool,
];

const modelWithTools = model.bindTools(tools);

async function runAgentWithTools(query, maxIterations = 30) {
    const messages = [
        new SystemMessage(`你是一个项目管理助手，使用工具完成任务。`),
        new HumanMessage(query),
    ];

    for (let i = 0; i < maxIterations; i++) {
        // 每一轮开头都会调用模型
        const response = await modelWithTools.invoke(messages);
        messages.push(response);

        // 模型没有请求工具，说明已得到最终回答
        if (!response.tool_calls || response.tool_calls.length === 0) {
            return response.content;
        }

        // 执行这一轮中模型请求的全部工具
        for (const toolCall of response.tool_calls) {
            const foundTool = tools.find(
                tool => tool.name === toolCall.name
            );

            if (foundTool) {
                const toolResult = await foundTool.invoke(toolCall.args);

                messages.push(new ToolMessage({
                    content: toolResult,
                    tool_call_id: toolCall.id,
                }));
            }
        }

        // 到达这里后，当前循环体结束；程序回到外层 for 的顶部
    }

    return messages[messages.length - 1].content;
}
```

表面上，工具后面确实没有立即出现：

```ts
await modelWithTools.invoke(messages);
```

但第二次模型调用由外层 `for` 循环的下一轮完成。按照时间顺序展开就是：

### 第 1 轮：`i = 0`

```ts
const response = await modelWithTools.invoke(messages);
```

模型看到系统消息和用户消息，返回一个或多个 `tool_calls`。

然后执行工具：

```ts
const toolResult = await foundTool.invoke(toolCall.args);
```

再把工具结果加入本地消息数组：

```ts
messages.push(new ToolMessage({
    content: toolResult,
    tool_call_id: toolCall.id,
}));
```

内层工具循环和当前外层循环体结束后，程序不会退出函数，而是回到：

```ts
for (let i = 0; i < maxIterations; i++)
```

此时 `i` 增加为 `1`。

### 第 2 轮：`i = 1`

程序再次执行循环顶部的同一行：

```ts
const response = await modelWithTools.invoke(messages);
```

但这一次 `messages` 已经比上一轮多了两类内容：

```text
上一轮模型返回的 AIMessage（包含 tool_calls）
工具执行后创建的 ToolMessage（包含 toolResult）
```

因此，虽然源码中只写了一处模型 `invoke()`，这行代码会在不同循环轮次中重复执行。第二轮调用才把第一轮的工具结果发送给在线模型。

可以把它展开成没有循环的等价思路：

```ts
// 第一次模型调用
const firstResponse = await modelWithTools.invoke(messages);
messages.push(firstResponse);

// 本地工具调用
const toolResult = await foundTool.invoke(toolCall.args);
messages.push(new ToolMessage({
    content: toolResult,
    tool_call_id: toolCall.id,
}));

// 第二次模型调用：把工具结果发给模型
const secondResponse = await modelWithTools.invoke(messages);
```

循环写法的优势是：模型可以连续请求多轮工具，而不需要开发者预先写死要调用模型多少次。

### 为什么使用 `modelWithTools.invoke()` 而不是 `model.invoke()`

示例先执行了：

```ts
const modelWithTools = model.bindTools(tools);
```

`modelWithTools` 是已经携带工具定义的模型 Runnable。每一轮都使用：

```ts
modelWithTools.invoke(messages)
```

可以让模型在看到工具结果后，仍然拥有继续请求工具的能力。直接调用原始 `model.invoke(messages)` 通常不会携带通过 `bindTools()` 绑定的工具协议。

### 这个示例的最大迭代边界

如果最后一轮模型仍返回工具调用，程序会执行工具，然后因为达到 `maxIterations` 而离开循环。此时没有下一轮模型调用，也就没有机会把最后一次工具结果转成自然语言最终回答。

原示例最后写的是：

```ts
return messages[messages.length - 1].content;
```

最后一条消息可能是 `ToolMessage`，所以这里返回的可能只是工具原始结果。更明确的处理方式是循环耗尽后报告错误：

```ts
throw new Error(`超过最大迭代次数：${maxIterations}`);
```

另外，示例中的 `toolCall.id` 在类型上可能为 `undefined`。如果使用 TypeScript 严格模式，应继续采用项目中的兜底写法：

```ts
tool_call_id: toolCall.id ?? toolCall.name
```

## 完整调用链

```text
用户消息
   ↓
modelWithTools.invoke(messages)       访问在线模型
   ↓
response.tool_calls                   模型请求调用工具
   ↓
tools.find(...)                       本地查找工具
   ↓
toolFindResult.invoke(tool_call.args) 本地校验并执行工具
   ↓
toolResult                            工具原始结果
   ↓
new ToolMessage(...)                  本地包装结果
   ↓
messages.push(...)                    本地加入消息历史
   ↓
modelWithTools.invoke(messages)       再次访问在线模型
   ↓
模型根据工具结果继续回答
```

所以，对原问题最准确的回答是：

```ts
const toolResult = await toolFindResult.invoke(tool_call.args);
```

负责“调用工具、传入参数、等待并取得结果”；它不负责把结果发送给在线模型。发送发生在下一次：

```ts
modelWithTools.invoke(messages)
```

## `invoke()` 的第二个参数

Runnable 的 `invoke()` 通常还可以接收配置对象：

```ts
await runnable.invoke(input, options);
```

配置可能包含回调、标签、元数据、中止信号或具体模型支持的调用选项。例如概念上：

```ts
await toolFindResult.invoke(tool_call.args, {
    tags: ["agent-tool-call"],
    metadata: {
        toolName: tool_call.name,
    },
});
```

第一个参数是业务输入，第二个参数是这次执行的控制和追踪配置；不要把两者混在一起。

## 工具可以传 `args`，也可以传完整 ToolCall

当前项目传的是：

```ts
await toolFindResult.invoke(tool_call.args);
```

这会取得工具原始结果，因此项目随后手动创建 `ToolMessage`。

LangChain 工具也能够识别完整的工具调用对象：

```ts
await toolFindResult.invoke(tool_call);
```

完整对象除了 `args`，还带有名称和调用 ID。当前版本在具有有效调用 ID 时，可以把工具结果格式化成 `ToolMessage`。但不要把两种风格混用，否则可能重复包装消息。

对初学阶段而言，当前项目的拆开写法更容易看清流程：

```text
invoke(args) 得到原始结果
        ↓
手动 new ToolMessage(...)
```

## `invoke`、`batch` 与 `stream` 的简单区别

LangChain Runnable 常见的执行入口包括：

| 方法 | 适合场景 | 直观含义 |
| --- | --- | --- |
| `invoke(input)` | 单个输入、等待完整输出 | 执行一次 |
| `batch(inputs)` | 多个相互独立的输入 | 批量执行 |
| `stream(input)` | 希望边生成边处理 | 流式执行 |

当前 Agent 需要按消息历史一步步决定是否继续调用工具，所以使用 `invoke()` 最直观。

## 常见错误与注意事项

### 1. 认为所有 `invoke()` 都访问网络

错误判断：

```ts
tool.invoke(args); // 一定发送给在线模型
```

实际情况：是否访问网络由 Runnable 的具体实现决定。文件工具通常只访问本地文件系统；聊天模型才会访问模型供应商。

### 2. 认为模型已经执行了 `tool_calls`

模型只生成请求。宿主程序必须查找工具、执行 `invoke()`，然后把结果作为 `ToolMessage` 返回模型。

### 3. 忘记 `await`

```ts
const toolResult = toolFindResult.invoke(tool_call.args);
```

此时 `toolResult` 是 Promise。若直接把它放入消息，得到的不是最终文本。应写：

```ts
const toolResult = await toolFindResult.invoke(tool_call.args);
```

### 4. 认为 `messages.push()` 会发送消息

```ts
messages.push(toolMessage);
```

它只修改本地数组。必须再次调用模型的 `invoke(messages)` 才会发出请求。

### 5. 忽略工具 schema 校验错误

如果 `tool_call.args` 不符合该工具的 Zod schema，工具的 `invoke()` 会拒绝输入并抛出解析异常。Agent 循环应捕获错误并生成错误 `ToolMessage`，否则一次错误参数可能中断整个 Agent。

### 6. 重复包装 `ToolMessage`

若传入完整 ToolCall 并已经得到 `ToolMessage`，就不要再把这个消息对象当成普通内容放入新的 `ToolMessage`。应先决定使用“原始 args + 手动包装”还是“完整调用对象 + 自动格式化”。

### 7. 当前 `index.ts` 的循环尚未完整闭合

写作时 `src/index.ts` 文件末尾仍缺少闭合大括号。它与 `invoke()` 的概念无关，但会使 TypeScript 首先报告语法错误，影响后续运行验证。本文按要求只写文档，没有修改业务代码。

## 自测问题

1. `toolFindResult.invoke(...)` 和 `modelWithTools.invoke(...)` 分别执行什么？
2. `messages.push(new ToolMessage(...))` 为什么还不算把结果发送给模型？
3. 工具 `invoke()` 在调用 handler 前为什么要执行 schema 校验？
4. 忘记 `await` 时，`toolResult` 实际是什么类型的值？

## 参考资料

- 以当前项目 `src/index.ts`、`src/agentTools/text_file_tools.ts` 为准。
- 以本地安装的 `@langchain/core` Runnable、StructuredTool 和 BaseChatModel 类型声明及实现为准。
- 项目已有笔记：[LangChain tool() 与 Zod Schema：从参数描述到运行时校验](003-2026-07-25-langchain-tool-zod-schema.md)。
- 项目已有笔记：[import type、StructuredToolInterface 与变量可能未定义](005-2026-07-26-type-import-structured-tool-undefined.md)。
