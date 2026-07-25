---
id: "004"
title: "箭头函数与数组 find、map：拆解工具调用循环"
category: "语法"
learned_on: "2026-07-25"
created_at: "2026-07-25T21:25:41+08:00"
project_sources:
  - "src/index.ts: response.tool_calls.map 与 tools.find（写作时第 85-115 行）"
tags:
  - "typescript"
  - "javascript"
  - "arrow-function"
  - "array-find"
  - "array-map"
---

# 箭头函数与数组 `find`、`map`：拆解工具调用循环

## 快速复习

- `t => t.name === toolCall.name` 是箭头函数：接收参数 `t`，返回比较结果 `true` 或 `false`；`t` 只是开发者随意取的参数名。
- `tools.find(predicate)` 逐个检查工具，返回第一个让 `predicate` 得到 `true` 的工具；找不到则返回 `undefined`。
- `response.tool_calls.map(callback)` 对每个工具调用执行一次 callback，并把每次返回值组成一个新数组；它不会修改原数组。
- `map(async (...) => ...)` 得到的是 `Promise[]`，所以项目外层使用 `await Promise.all(...)`，最终得到全部工具执行结果。
- `find` 是“从数组中找一个元素”，`map` 是“把数组中的每个元素转换成另一个值”。

## 知识来源

**原始问题：**

> `const selectedTool = tools.find(t => t.name === toolCall.name);` 这是 `t =>` 是什么意思？还有 `response.tool_calls.map(` 是什么意思？

**项目位置：** `src/index.ts` 的工具调用循环，写作时第 85-115 行；核心是第 91 行的 `map()` 与第 94 行的 `find()`。

**触发困惑：** 这段代码同时嵌套了数组方法、箭头函数、异步函数和外层变量。只按字符从左往右读，很容易误以为 `t =>` 是某种特殊运算，或者分不清 `find` 与 `map` 分别在遍历哪个数组。

## 核心概念

### 箭头函数的基本结构

```ts
参数 => 返回值
```

例如：

```ts
const double = n => n * 2;
```

它近似等价于：

```ts
const double = function (n) {
    return n * 2;
};
```

所以：

```ts
t => t.name === toolCall.name
```

近似等价于：

```ts
function (t) {
    return t.name === toolCall.name;
}
```

逐个符号看：

| 部分 | 含义 |
| --- | --- |
| `t` | 当前传入函数的参数；这里代表当前检查到的一个工具 |
| `=>` | 定义箭头函数，左边是参数，右边是函数体 |
| `t.name` | 读取当前工具的名称 |
| `===` | 严格相等比较，结果是布尔值 |
| `toolCall.name` | 模型当前请求调用的工具名称 |

`t` 没有特殊含义，也不是 TypeScript 关键字。可以改成更容易理解的名字：

```ts
tools.find(currentTool => currentTool.name === toolCall.name)
```

这与原代码功能相同。`t` 通常只是 `tool` 的简写。

### 省略括号与 `return`

只有一个参数时，参数括号可以省略：

```ts
t => t.name
(t) => t.name
```

这两种写法等价。

箭头右边只有一个表达式时，大括号和 `return` 可以省略：

```ts
t => t.name === toolCall.name
```

等价于：

```ts
t => {
    return t.name === toolCall.name;
}
```

但一旦写了大括号，若需要返回值就必须显式写 `return`：

```ts
t => {
    t.name === toolCall.name; // 没有 return，函数返回 undefined
}
```

## 结合项目代码

项目代码的主体是：

```ts
const toolMessages = await Promise.all(
    response.tool_calls.map(async (toolCall) => {
        const selectedTool = tools.find(t => t.name === toolCall.name);

        if (!selectedTool) {
            throw new Error(`未找到工具 ${toolCall.name}`);
        }

        return await selectedTool.invoke(toolCall);
    })
);
```

这里其实有两层遍历：

```text
response.tool_calls.map(...)       外层：遍历模型请求的每个工具调用
└── tools.find(...)                内层：从本地工具列表找名称匹配的工具
```

### 外层：`response.tool_calls.map(...)`

假设模型一次返回两个工具调用：

```ts
response.tool_calls = [
    { name: "read_file", args: { filePath: "package.json" } },
    { name: "read_file", args: { filePath: "tsconfig.json" } },
];
```

调用：

```ts
response.tool_calls.map(async (toolCall) => {
    // ...
})
```

可以按下面三步理解：

1. `response.tool_calls` 是一个数组。
2. `.map(...)` 接收一个回调函数。
3. 数组有几个元素，回调通常就执行几次；每次当前元素被放进参数 `toolCall`。

第一次执行时：

```ts
toolCall = {
    name: "read_file",
    args: { filePath: "package.json" },
};
```

第二次执行时：

```ts
toolCall = {
    name: "read_file",
    args: { filePath: "tsconfig.json" },
};
```

每次回调的返回值都会被放进一个新数组。普通同步示例：

```ts
const numbers = [1, 2, 3];
const doubled = numbers.map(n => n * 2);

// doubled 是 [2, 4, 6]
// numbers 仍然是 [1, 2, 3]
```

因此 `map` 的抽象类型可以理解为：

```ts
T[] --使用 (T => U) 转换--> U[]
```

输入数组中的每个 `T` 被回调转换为一个 `U`，最终得到 `U[]`。

### 内层：`tools.find(...)`

项目中本地工具数组是：

```ts
const tools = [readFileTool];
```

查找代码是：

```ts
const selectedTool = tools.find(t => t.name === toolCall.name);
```

`find` 会按顺序执行判断函数：

```ts
t => t.name === toolCall.name
```

如果当前 `t.name` 与模型请求的 `toolCall.name` 相同，判断结果就是 `true`，`find` 立即返回当前工具。

可以把它翻译成口语：

> 请在 `tools` 数组中，找到第一个名称等于当前 `toolCall.name` 的工具，并将它保存到 `selectedTool`。

它也可以展开成 `for...of`：

```ts
let selectedTool;

for (const currentTool of tools) {
    if (currentTool.name === toolCall.name) {
        selectedTool = currentTool;
        break;
    }
}
```

`find` 找不到时不会抛错，而是返回 `undefined`，因此项目紧接着检查：

```ts
if (!selectedTool) {
    throw new Error(`未找到工具 ${toolCall.name}`);
}
```

这不只是运行时保护，也帮助 TypeScript 确定后面的 `selectedTool` 已经不是 `undefined`。

## 为什么 `map` 外面还要 `Promise.all`

项目传给 `map` 的是异步箭头函数：

```ts
async (toolCall) => {
    return await selectedTool.invoke(toolCall);
}
```

`async` 函数一定返回 Promise。因此，如果有两个工具调用，`map` 的直接结果类似：

```ts
[
    Promise<ToolMessage>,
    Promise<ToolMessage>,
]
```

也就是：

```ts
Promise<ToolMessage>[]
```

它不是 `ToolMessage[]`。外层：

```ts
await Promise.all(promises)
```

等待所有 Promise 完成，才得到：

```ts
ToolMessage[]
```

所以整段类型变化可以理解为：

```text
ToolCall[]
   ↓ map(async toolCall => ...)
Promise<ToolMessage>[]
   ↓ Promise.all(...)
Promise<ToolMessage[]>
   ↓ await
ToolMessage[]
```

这也是为什么项目最终可以执行：

```ts
messages.push(...toolMessages);
```

## `find` 和 `map` 的区别

| 对比项 | `find` | `map` |
| --- | --- | --- |
| 目标 | 找到一个符合条件的元素 | 转换每一个元素 |
| 回调应返回 | `true` 或 `false` | 转换后的任意值 |
| 回调次数 | 找到后立即停止，最多遍历全数组 | 通常对每个元素执行一次 |
| 最终返回 | 一个元素或 `undefined` | 一个与原数组等长的新数组 |
| 本项目用途 | 找到名称匹配的本地工具 | 为每个 tool call 创建一个执行任务 |

另一个容易混淆的方法是 `filter`：

```ts
const matches = tools.filter(t => t.name === toolCall.name);
```

`filter` 返回所有匹配项组成的数组；而 `find` 只返回第一个匹配元素。工具名称预期唯一，因此项目使用 `find` 更合适。

## 从最内层向外阅读复杂表达式

遇到嵌套代码，不必强迫自己一次看懂整行。可以按下面顺序拆解：

### 第一步：给箭头函数补全名字

```ts
const hasSameName = (currentTool) => {
    return currentTool.name === toolCall.name;
};
```

### 第二步：单独执行 `find`

```ts
const selectedTool = tools.find(hasSameName);
```

### 第三步：把一次 tool call 的处理抽成函数

```ts
async function executeToolCall(toolCall) {
    const selectedTool = tools.find(
        currentTool => currentTool.name === toolCall.name
    );

    if (!selectedTool) {
        throw new Error(`未找到工具 ${toolCall.name}`);
    }

    return await selectedTool.invoke(toolCall);
}
```

### 第四步：让 `map` 处理所有调用

```ts
const pendingToolMessages = response.tool_calls.map(executeToolCall);
```

### 第五步：等待全部完成

```ts
const toolMessages = await Promise.all(pendingToolMessages);
```

这五步与原来的嵌套表达式表达同一个核心流程，但更适合初学时逐层调试。

## 常见错误与注意事项

### 1. 把 `=>` 当成比较运算符

`=>` 用于创建箭头函数；比较是 `===`。下面一行同时包含两者：

```ts
t => t.name === toolCall.name
```

### 2. 认为 `t` 必须叫 `t`

参数名由开发者决定。`tool`、`currentTool` 或 `candidate` 都可以，只要函数体同步修改。对初学者而言，清晰名称通常比单字母更容易阅读。

### 3. 在带大括号的箭头函数里漏写 `return`

```ts
tools.find(t => {
    t.name === toolCall.name;
});
```

这里判断函数每次都返回 `undefined`，`find` 将找不到元素。应写成：

```ts
tools.find(t => {
    return t.name === toolCall.name;
});
```

### 4. 认为 `map` 会修改原数组

`map` 创建并返回新数组。如果不接收它的返回值，转换结果就会被丢弃。

### 5. 对 `async map` 只写一个 `await`

```ts
const results = await items.map(async item => doSomething(item));
```

`await` 一个普通数组不会等待数组内部的 Promise。正确写法是：

```ts
const results = await Promise.all(
    items.map(async item => doSomething(item))
);
```

### 6. 忘记处理 `find` 的 `undefined`

只有能确定数组一定存在匹配项时才能直接使用结果。当前项目面对模型生成的工具名称，必须保留找不到工具的错误分支。

### 7. 忽略箭头函数对外层变量的读取

内层判断函数的参数只有 `t`，但它还能读取外层当前的 `toolCall`：

```ts
t => t.name === toolCall.name
```

这种读取外层作用域变量的能力称为闭包。每次外层 `map` 回调执行时，内层 `find` 都会使用那一次对应的 `toolCall`。

## 自测问题

1. 能否把 `t => t.name === toolCall.name` 改写成普通 `function`？
2. `find` 找不到元素时返回什么？为什么项目需要 `if (!selectedTool)`？
3. `map(async ...)` 的直接结果为什么是 `Promise[]` 而不是执行结果数组？
4. 当前代码中，外层 `map` 和内层 `find` 分别遍历哪个数组？

## 参考资料

- 以当前项目 `src/index.ts` 的工具调用循环为准。
- ECMAScript/TypeScript 标准数组语义：`Array.prototype.find`、`Array.prototype.map` 与箭头函数表达式。
- 项目已有笔记：[Promise.all 并行等待多个异步任务](001-2026-07-19-promise-all.md)。
