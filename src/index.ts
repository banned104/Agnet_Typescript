import {providers} from "./config/env.js";
import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai";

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

import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory";
import {rag_documents} from "./agentTools/RAG_Documents.js"
import splitDocuments from "./agentTools/rag_loader_splitter.js"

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
/* RAG 配置 */
/***********************************************************/
/* Embedding模型 */
function requireEnv(name: string): string {     // exactOptionalPropertyTypes: true：这个 tsconfig 选项开启后，可选属性（apiKey?: ...）不允许显式传入 undefined
                                                // 解决办法: Any 或者做运行时校验, 防止undefined
    const v = process.env[name];
    if (!v) throw new Error(`Missing env var: ${name}`);
    return v;
}


console.log("BASE_URL:", process.env.ALIYUN_BASE_URL);
console.log("MODEL:", process.env.ALIYUN_MODEL_NAME_Embedding);

// 定义嵌入模型
const embeddingModel = new OpenAIEmbeddings({
    apiKey: requireEnv("ALIYUN_KEY"),
    model: requireEnv("ALIYUN_MODEL_NAME_Embedding"),
    configuration:{ baseURL: requireEnv("ALIYUN_BASE_URL")},
    batchSize:10,           // 每次请求的文档数量, 阿里云的Embedding一次最多处理10条, 所以要划分;
});

/* 指定了文档和 Embedding 模型 */
/* 嵌入模型把这些文档向量化之后存入向量数据库 */
// ! 向量数据库是什么玩意? 存在哪?
// 这里的 MemoryVectorStore 是一个内存中的向量数据库, 用于存储向量数据, 程序结束时会自动释放内存
const vectorStore = await MemoryVectorStore.fromDocuments(
    splitDocuments,
    embeddingModel
);

const retriever = vectorStore.asRetriever({k: 3});      // 定义检索器, 用于从向量数据库中检索文档, 向量数据库在本地内存中
// 这里的 k 表示返回的文档数量, 这里设置为 3, 表示返回 3 个文档
const questions = [
    "作者说的年轻程序员赚钱的方法有哪些?",
    "作者所说的年轻程序员的活法有哪些?"
];

for(const question of questions) {
    console.log("=".repeat(80));
    console.log(`问题: ${question}`);
    console.log("=".repeat(80));

    // 使用retriever 获取文档; 
    // retriever 也把问题给向量化
    const retrievedDocs = await retriever.invoke(question);

    // 获取相似度评分 3 就是余弦相似度最高的三个 Document
    const scoreResults = await vectorStore.similaritySearchWithScore(question, 3);

    // 打印用到的文档和相似度评分
    console.log("\n [检索到的文档以及相似度评分]")
    retrievedDocs.forEach((doc, i) => {
        // 找到对应的评分
        // find 方法用于找元素, 遍历 scoreResults, 将遍历的单个元素放入匿名函数里处理,
        // 匿名函数返回真或假, 来确定给 scoredResultItem 是哪一个元素, 
        // 这里的匿名函数参数名是 scoreDoc, [] 方括号用于解构传入的元素, 本来一个元素构成是 [content, score, ....], 可能包含多个不同类型的内容, 但是这里只写成 [scoredDoc] 表示只用元素中第一个成员进行对比
        const scoredResultItem = scoreResults.find(([scoredDoc])=> 
            scoredDoc.pageContent === doc.pageContent
        );

        // 然后这里使用 [1] 获取第二个元素成员, 也就是分数.
        // 大概可以推测构成是 [Doc, score, ] 后面还有什么不知道
        const score = scoredResultItem ? scoredResultItem[1] : null;

        const similarity = score !== null ? (1-score).toFixed(4) : "N/A";

        console.log(`\n[文档 ${i + 1}] 相似度: ${similarity}`);
        console.log(`内容: ${doc.pageContent}`);
        console.log(`元数据: 章节=${doc.metadata.chapter}, 角色=${doc.metadata.character}, 类型=${doc.metadata.type}, 心情=${doc.metadata.mood}`);
    });

    // 构建 prompt
    const context = retrievedDocs
        .map((doc, i) => `[片段${i + 1}]\n${doc.pageContent}`)
        .join("\n\n━━━━━\n\n");
    
    const prompt = `你是一个文章的助手, 你需要根据以下文章片段回答问题, 用中文回答。

    文章片段:
    ${context}

    问题: ${question}

    助手的回答:`;
    
    // 直接使用 model.invoke
    console.log("\n【AI 回答】");
    const response = await model.invoke(prompt);
    console.log(response.content);
    console.log("\n");
}

/*
    ! "计算向量"在云端，"存放向量、搜索向量"在你本地内存里。
    ! 所有文本都会让embeddingModel向量化, 然后存入向量数据库。
*/