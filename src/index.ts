import {providers} from "./config/env.js";
import { ChatOpenAI } from "@langchain/openai";

import 'dotenv/config';
import {tool} from "@langchain/core/tools"
// ![GPT5.6] 引入所有 LangChain 消息的通用父类型 BaseMessage
import { type BaseMessage, HumanMessage, ToolMessage, SystemMessage } from "@langchain/core/messages";
import type {StructuredToolInterface} from "@langchain/core/tools"    // 这里使用type因为这里 StructuredToolInterface 是属于类型空间而不是值空间, 表示整个导入都是类型, 而不是实际的对象比如函数/变量/对象/部分class

import fs from "node:fs/promises";
import {z} from "zod";

import { listAllDirTool, execTool, readTextFileTool, writeFileTOol, startBackgroundProcessTool } from './agentTools/text_file_tools.js'
import chalk from "chalk";

/***********************************************************/
/* 配置API; 定义模型 */
/***********************************************************/
// 此处切换供应商
let env = providers.apiOpenrouter;

const model = new ChatOpenAI({
    modelName: env.model,
    apiKey: env.apiKey,
    configuration: {
        baseURL: env.baseURL
    },
    temperature: 0.0,       // 模型温度, 0.0 表示 deterministic,也就是严格按照指令做 , 1.0 表示 random
});

/***********************************************************/
/* 模型配置工具*/
/***********************************************************/
const tools: StructuredToolInterface[]
        = [ listAllDirTool, execTool, readTextFileTool, writeFileTOol,startBackgroundProcessTool ];
const modelWithTools = model.bindTools(tools);

async function runAgentTools(query : string, maxIteration = 30) {
    const messages : BaseMessage[] = [
        /* 系统提示 */
        new SystemMessage(
            `你是一个AI助手, 请根据用户指令, 使用工具完成工作
                当前工作目录 ${process.cwd()}
                工具：
                    1. read_text_file: 读取文件
                    2. write_text_file: 写入文件
                    3. exec_command: 执行命令（支持 workingDirectory 参数）
                    4. listAllDir: 列出目录
                    5. startBackgroundProcessTool 运行长程后台任务

                    重要规则 - exec_command:
                    - workingDirectory 参数会自动切换到指定目录
                    - 当使用 workingDirectory 时，绝对不要在 command 中使用 cd
                    - 错误示例: { command: "cd react-todo-app && pnpm install", workingDirectory: "react-todo-app" }
                    这是错误的！因为 workingDirectory 已经在 react-todo-app 目录了，再 cd react-todo-app 会找不到目录
                    - 正确示例: { command: "pnpm install", workingDirectory: "react-todo-app" }
                    这样就对了！workingDirectory 已经切换到 react-todo-app，直接执行命令即可
                    - 禁止使用 exec_command 启动长期运行服务器，否则 Agent 会一直等待进程退出。
                    - 启动后台服务器后，记录返回的 PID 和访问地址，然后继续执行后续任务。

                    重要规则 - 创建 Vite 项目：
                    - 所有创建项目的命令必须采用非交互方式执行，禁止等待用户手动选择
                    - 创建 React TypeScript 项目时，必须原样执行：pnpm create vite@latest react-todo-app --template react-ts --no-interactive
                    - 禁止只执行 pnpm create vite
                    - 禁止使用 echo、echo -e 或管道自动填写选项
                    - 禁止省略项目名、--template react-ts 和 --no-interactive
                    - 使用 exec_command 的 workingDirectory 指定父目录，不要在 command 中使用 cd
                    - 如果命令仍要求交互选择，应终止命令并报告错误，不要等待用户输入

                    重要规则 - write_text_file：
                    - 当写入 React 组件文件（如 App.tsx）时，如果存在对应的 CSS 文件（如 App.css），在其他 import 语句后加上这个 css 的导入
                    - 完成之后编写Readme.md, 告诉用户如何启动, 使用 等关键信息;
                    - 如果父目录中存在 package.json，则使用 exec_command 执行 pnpm install --ignore-workspace
            `
        ),
        /* 输入的提示词*/
        new HumanMessage(query)
    ];

    for (let i:number=0; i < maxIteration; i++) {
        console.log(chalk.bgGreen(`🤔正在等待AI思考...`));
        const response = await modelWithTools.invoke(messages);
        messages.push(response);

        // 检查是否有工具调用
        if (!response.tool_calls || response.tool_calls.length === 0) {
            console.log(`AI最终回复: \n ${response.content}`);
            return response.content;
        }



        // AI 有返回工具调用请求, 调用工具执行后 工具返回内容发送给AI
        for (const tool_call of response.tool_calls) {
            const toolFindResult = tools.find(t => t.name === tool_call.name);
            if (toolFindResult) {
                const toolResult = await toolFindResult.invoke(tool_call.args);     // 这里是invoke调用工具, 得到工具返回的结果. 然后在下一轮循环中将这个结果 再调用model.invoke 发送给LLM
                messages.push(new ToolMessage({
                    content: toolResult,
                    tool_call_id: tool_call.id ?? tool_call.name        // 可能没有ID, 所以传递一个name;  如果不这样写会报错;
                }));
            } else {
                throw new Error(`找不到工具: ${tool_call.name}`);
            }
        }
    }

    throw new Error(`达到最大迭代次数${maxIteration}, 仍然没有结果`);
}


const case1 = `创建一个功能丰富的 React TodoList 应用：

    1. 使用 exec_command 创建项目，必须严格使用以下参数，不得改写，不得使用 echo、管道或 cd：
        - command: pnpm create vite@latest react-todo-app --template react-ts --no-interactive
        - workingDirectory: ${process.cwd()}\\temp
    2. 修改 src/App.tsx，实现完整功能的 TodoList：
        - 添加、删除、编辑、标记完成
        - 分类筛选（全部/进行中/已完成）
        - 统计信息显示
        - localStorage 数据持久化
    3. 添加复杂样式：
        - 渐变背景（蓝到紫）
        - 卡片阴影、圆角
        - 悬停效果
    4. 添加动画：
        - 添加/删除时的过渡动画
        - 使用 CSS transitions
    5. 列出目录确认

    注意：使用 pnpm，功能要完整，样式要美观，要有动画效果

    之后在 react-todo-app 项目中：
    1. 使用 pnpm install 安装依赖
    2. 使用 pnpm run dev 启动服务器
`;


try {
    const result = await runAgentTools(case1, 50);
} catch (error) {
    const message = error instanceof Error
        ? error.message
        : String(error);

    console.error(message);
}
