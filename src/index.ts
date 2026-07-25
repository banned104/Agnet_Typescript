import {providers} from "./config/env.js";
import { ChatOpenAI } from "@langchain/openai";

import 'dotenv/config';
import {tool} from "@langchain/core/tools"
// ![GPT5.6] 引入所有 LangChain 消息的通用父类型 BaseMessage
import { type BaseMessage, HumanMessage, ToolMessage, SystemMessage } from "@langchain/core/messages";
import fs from "node:fs/promises";
import {z} from "zod";

/***********************************************************/
/* 配置API */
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
/* 编写工具 */
/***********************************************************/
const readFileTool = tool(
    // tool 函数的第一个参数是一个异步函数, 这个函数的参数是一个字符串类型的路径, 返回值是一个 Promise<string>
    async ({filePath}) => {
        const content = await fs.readFile(filePath, "utf-8");
        // 返回内容太多 可以注释掉 
        // console.log(`Read file ${filePath}\n${content}`);
        return `content: ${content}`;
    },
    // tool 函数的第二个参数是一个对象, 对象的属性有 name, description, schema
    // schema 使用 zod 包来描述, 就是传入一个Object, 里面的filePath 是一个字符串, 表示文件的路径
    {
        name: "read_file",
        description: "使用此工具读取文件, 当用户要求读取文件/查看代码/分析文件内容时, 请使用此工具",

        // schema 含义是 参数的类型和描述, !!定义第一个参数(也就是async函数)的输入!!  这里使用 zod 库来定义参数的类型和描述
        // 也就是 object() 这个括号内的内容会传递给第一个函数参数
        // 也就是传递 { filePath: "filePath" }, 花括号是一个类 , 这个对象里有一个属性叫filePath
        // 所以第一个函数参数的类型是 { filePath: string }, 也就是一个对象, 对象里有一个也有一个属性叫filePath, 类型是string

        // z.object 是 zod 库中的一个函数, 用来定义和校验 "对象结构" 的函数, 

        // 也就是定义一个对象的属性和类型, 这里定义了一个对象, 对象有一个属性 filePath, 类型是 string, 并且有一个描述 "要读取的文件路径"

        // 合法参数: { filePath: "filePath" }, 不合法参数: { filePath: 123 }, { filePath: true }, { filePath: undefined }, 
        // *解析看docs文件夹中的003
        schema: z.object({
            // describe 含义是 参数的描述, 这里描述的是要读取的文件路径
            filePath: z.string().describe("要读取的文件路径"),
            file_count: z.number().describe("要读取的文件数量").optional(),     // optional() 是 zod 库中的一个函数, 用来定义一个参数是可选的
        }),
    }
)


/***********************************************************/
/* 工具绑定模型并发送Request */
/***********************************************************/
const tools = [readFileTool];                           // 显式声明通用工具数组，使其可以同时存放 read_file 工具  
const modelWithTools = model.bindTools(tools);          // 
// ![GPT5.6] 显式声明通用消息数组，使其可以同时存放 system、human、ai 和 tool 消息
const messages: BaseMessage[] = [
    new SystemMessage(`
        你是一个助手, 可以使用工具读取文件, 解释文件;

        工作流程:
            1. 用户要求读取文件时, 调用 read_file 工具读取文件内容;
            2. 等待工具返回内容;
            3. 分析文件内容, 给出总结;
    `),

    new HumanMessage("请使用 read_file 工具读取 项目中package.json 文件的内容, 并且分析文件内容, 给新手讲解Typescript的关于 Package.json 的基础"),
];


// 以上的代码 到这里发送给模型执行; 模型会返回工具调用请求, 
// 直接输出 response而不是 response.content, 因为 response.content 没有内容, 模型之返回了 工具调用请求, 没有输出对话
let response = await modelWithTools.invoke(messages);
// console.log(response)



/***********************************************************/
/* 根据模型的回复进行工具调用 */
/***********************************************************/

// 这里出现了一个问题, Messages数组最初只有系统消息和用户消息, 还需要引入 BaseMessage, 并且将Messages数组指定为这个类型
// 否则无法将ToolMessage压入Messages
// 为什么要把返回的Message压入Messages数组中? 
messages.push(response);

// 根据模型返回的 (多个)工具调用请求, 进行工具调用
while (response.tool_calls && response.tool_calls.length > 0) {
    console.log(`检测到 ${response.tool_calls.length} 个工具调用请求`);

    // 执行所有工具调用 并且 收集工具执行后返回的 ToolMessage
    // Promise.all 返回一个 Promise, 该 Promise 在所有给定的 Promise 都完成时完成, 或者其中一个 Promise 失败时失败
    const toolMessages = await Promise.all(
        response.tool_calls.map(async (toolCall) => {
            // 查找工具
            // ![GPT5.6] 使用 selectedTool 避免与导入的 tool 创建函数重名
            const selectedTool = tools.find(t => t.name === toolCall.name);
            if (!selectedTool) {
                // ![GPT5.6] 抛出异常后，TypeScript 可以确定后面的 selectedTool 不会是 undefined
                throw new Error(`未找到工具 ${toolCall.name}`);
            }

            console.log(`调用工具 ${toolCall.name} 执行, 参数: ${JSON.stringify(toolCall.args)}`);
            try {
                // ![GPT5.6] 传入完整 toolCall，由 LangChain 校验 args 并自动生成 ToolMessage
                return await selectedTool.invoke(toolCall);
            } catch (error) {
                // ![GPT5.6] 将工具异常转换成模型能够接收的错误 ToolMessage
                const message = error instanceof Error ? error.message : String(error);
                return new ToolMessage({
                    content: `工具执行失败: ${message}`,
                    tool_call_id: toolCall.id ?? toolCall.name,
                    name: toolCall.name,
                    status: "error",
                });
            }
        })
    );


/***********************************************************/
/* 工具调用的结果发送给模型 */
/***********************************************************/
    // ![GPT5.6] 把工具结果加入对话，再调用模型继续处理
    // 这里的 "..." 是展开操作符，用于将数组中的元素逐一添加到 messages 数组中
    messages.push(...toolMessages);
    response = await modelWithTools.invoke(messages);
    messages.push(response);
}

// ![GPT5.6] 工具调用全部处理完成后，输出模型的最终自然语言回答
console.log('[最终回答]\n');
console.log(response.content);


