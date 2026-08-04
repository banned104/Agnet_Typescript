/*
    从网页加载文章内容
    直接使用: node .\src\agentTools\rag_loader_splitter.ts
*/

import "dotenv/config";
import "cheerio";
import { CheerioWebBaseLoader } from "@langchain/community/document_loaders/web/cheerio";

// ! pnpm add @langchain/textsplitters 添加文本分割器
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

const cheerioLoader = new CheerioWebBaseLoader(
    "https://juejin.cn/post/7612479947865669675", 
    {
        selector: ".main-area",
    }
);
// 加载文章内容
const documents = await cheerioLoader.load();
// console.log(documents);

const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 400,        // 每个分块的字符数
    chunkOverlap: 50,      // 每个分块的重叠字符数
    separators: ["\n", "。", "，", "！", "?"],  // 分隔符, separators有有优先级吗? 有, 先遇到的分隔符会先被使用
});

const splitDocuments = await textSplitter.splitDocuments(documents);

console.log(`文档分割完成, 共 ${splitDocuments.length} 个分块`);
console.log(splitDocuments);

// 默认导出在引用时 不需要加 {} 来包裹
export default splitDocuments;

