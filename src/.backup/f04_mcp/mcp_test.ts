import {providers} from "./config/env.js";
import { ChatOpenAI } from "@langchain/openai";

import 'dotenv/config';
import {Tool, tool} from "@langchain/core/tools"
// ![GPT5.6] 引入所有 LangChain 消息的通用父类型 BaseMessage
import { type BaseMessage, HumanMessage, ToolMessage, SystemMessage, AIMessage } from "@langchain/core/messages";
import type {StructuredToolInterface} from "@langchain/core/tools"    // 这里使用type因为这里 StructuredToolInterface 是属于类型空间而不是值空间, 表示整个导入都是类型, 而不是实际的对象比如函数/变量/对象/部分class

import fs from "node:fs/promises";
import {string, z} from "zod";

import { listAllDirTool, execTool, readTextFileTool, writeFileTOol, startBackgroundProcessTool } from './agentTools/text_file_tools.js'
import chalk, { Chalk } from "chalk";

import { MultiServerMCPClient } from '@langchain/mcp-adapters'
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp";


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
/* MCP Client配置 */
/***********************************************************/
const myMcpServers = {
    "my-mcp-server": {
        command: process.execPath,
        args: [
            "--import",
            "tsx",
            "D:/Codes/Agent/src/agentTools/mcp_server.ts",
        ],
    },

    /*
        HTTP 形式的MCP, 还有STDIO形式的MCP; 下面自己写的文件读写就是调用STDIO形式的MCP; 官方也有文件读写的MCP, 更标准;
        https://lbs.amap.com/api/mcp-server/gettingstarted
        https://console.amap.com/dev/key/app
    */
    "amap-maps-streamableHTTP": {
        transport: "http" as const,
        url: "https://mcp.amap.com/mcp?key=" + process.env.MAP_MCP_KEY,
    },

};

const myMcpClient = new MultiServerMCPClient({
    mcpServers: myMcpServers
});
const res = await myMcpClient.listResources();

/* 这里获取mcp的静态内容, 可以放入 System Message 作为系统上下文 */
let resourceContent = '';
for (const [serverName, resources] of Object.entries(res)) {
    for (const resource of resources) {
        const content = await myMcpClient.readResource(serverName, resource.uri);
        resourceContent += content[0]?.text ?? "";        // 这里不写?会报错; 可以加一个!断言非空; 或者加?同时提供默认值 ??""
    }
}



const tools = await myMcpClient.getTools();
/* STDIO形式的MCP */
tools.push(listAllDirTool, execTool, readTextFileTool, writeFileTOol,startBackgroundProcessTool);
const modelWithTools = model.bindTools(tools);


/***********************************************************/
/*    执行AI所有Toolcalls */
/***********************************************************/
type ModelResponseType = Awaited<ReturnType<typeof modelWithTools.invoke>>;     // TypeScript严格要求参数不为any, 只能用Awaited解包Promise,  response返回值类型是 Promise<AIMessageChunk<MessageStructure<MessageToolSet>>>
async function execAllToolCalls(messages:BaseMessage[], response:ModelResponseType) {
    const toolcalls = response.tool_calls ?? [];

    console.log(chalk.bgCyan(`🔧 检测到${toolcalls.length}个工具调用`));
    console.log(chalk.bgCyan(`🔧 ${toolcalls.map(t=>t.name).join(', ')}`));

    for (const oneCall of toolcalls) {
        const foundTool = tools.find( t=>{return t.name === oneCall.name;} );
        if (foundTool) {
            const toolResult = await foundTool.invoke(oneCall.args);
            messages.push( new ToolMessage({
                content: toolResult,
                tool_call_id: oneCall.id ?? ""
            }) );
        } 
    } 
}       // 不建议在括号末尾加上 "// endif" 这种, 否则改代码的时候会很痛苦; 解决括号太多的办法就是拆分职责;



/***********************************************************/
/* 执行AgentLoop */
/***********************************************************/
/*
    query 本轮Agent工作的初始提示词
    maxIteration: 对话最大轮数
*/
async function runAgentLoop(query : string, maxIteration : number = 30) {
    const messages : BaseMessage[] = [
        new SystemMessage(resourceContent),         // 添加MCP 静态信息作为系统提示词
        new HumanMessage(query)
    ];

    for (let i=0; i < maxIteration; i++) {                  // 这一块是什么含义呢: 所有的上下文都要传递到云端LLM; 跟本地推理不一样, 云端的每一次对话都是独立的,云端大模型不会给每一个用户都存储KV Cache,否则会撑爆显存; 而本地可以进行增量推理,前文已经保存为KV Cache, 后面只要把prompt转为Token再计算QKV, 再把之前的KV Cache合并到一起, 就能算出下一个回答.
        console.log(chalk.bgBlue("🤔AI思考中....???"));
        const response = await modelWithTools.invoke(messages); 
        messages.push(response);

        if (!response.tool_calls || response.tool_calls.length === 0 ) {        // 这里会返回AI call 了几个工具, 会同时call
            console.log(chalk.bgYellowBright(`最终回复: ${response.content}`));     
            return response.content;                                            // 没有工具调用了, 说明已经获取到全部信息, 直接返回.
        }

        //! 巨大的错误 这里没有写 await 导致没有等到工具回复, 模型就进行下一轮对话了;
        // execAllToolCalls(messages, response);

        await execAllToolCalls(messages, response);
    }

    console.log(chalk.red(`超过${maxIteration}轮上限, 返回最后一次对话内容`));
    return messages[messages.length - 1]?.content;
}


/***********************************************************/
/* 用户提示词 */
/***********************************************************/
const case1 : string = "找一下南京南站附近的酒店, 结果写入本地Markdown, 不要一下子调用太多MAP MCP工具";

try {
    const result = await runAgentLoop(case1, 50);
} catch (error) {
    const message = error instanceof Error
        ? error.message
        : String(error);

    console.error(message);
} finally {
    await myMcpClient.close();      // 此处不关闭 Client 就无法返回Powershell里
}
