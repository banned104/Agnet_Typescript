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


/*
    将大块的文档内容分割成小块的文档内容, 每个文档内容的字符数为400, 重叠字符数为50
    得到的 splitDocuments 是一个数组, 每个元素都是一个文档对象(Document), 包含 pageContent 和 metadata 两个属性

    最后用:
    const vectorStore = await MemoryVectorStore.fromDocuments(
        splitDocuments,
        embeddingModel
    );
    存入向量数据库, 用于后续的检索和匹配
*/
const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 400,        // 每个分块的字符数
                           //  overlap设置为 chunkSize的 10~20%, 用于分块时, 保证语义连贯性; 牺牲存储空间提高模型准确性
    chunkOverlap: 50,      // 每个分块的重叠字符数 -> 只有文本超过chunkSize时, 才会进行分块, 才有overlap;
    separators: ["。", "，", "！", "?"],  // 分隔符, separators有有优先级吗? 有, 先遇到的分隔符会先被使用
                                         // 首先,如果"。"分块后, 每个分块的字符数都超过chunkSize, 则会使用"，"分块, 等, 直到每个分块的字符数都小于chunkSize
                                         // 这就是最基本的 Recursive Splitter;  而Markdown Splitter或者Latex Splitter都是继承于 - RecursiveCharacterTextSplitter, 只不过有自己的规则, 比如Markdown的标题 #, ##, ### 用这个先分割
});

const splitDocuments = await textSplitter.splitDocuments(documents);        //return split documents

console.log(`文档分割完成, 共 ${splitDocuments.length} 个分块`);
console.log(splitDocuments);

// 默认导出在引用时 不需要加 {} 来包裹
export default splitDocuments;

