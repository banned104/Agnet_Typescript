import "dotenv/config";
import "cheerio";
import {CharacterTextSplitter} from "@langchain/textsplitters";
import { getEncoding } from "js-tiktoken";
import { MarkdownTextSplitter } from "@langchain/textsplitters";
import { TextLoader } from "@langchain/classic/document_loaders/fs/text";
import { Document } from "@langchain/core/documents";

let loader = new TextLoader("./docs/语法/005-2026-07-26-type-import-structured-tool-undefined.md");
const documents_1 = await loader.load();
loader = new TextLoader("./docs/语法/001-2026-07-19-promise-all.md");
const documents_2 = await loader.load();

// console.log(documents_1[0]?.pageContent);
// console.log(documents_2[0]?.pageContent);

const langchain_doc_1 = new Document({
    pageContent: documents_1[0]?.pageContent || ""
});
const langchain_doc_2 = new Document({
    pageContent: documents_2[0]?.pageContent || ""
});


const markdownSplitter = new MarkdownTextSplitter({         // 划分Markdown文档
    chunkSize: 400,
    chunkOverlap: 50,
});

const splitDocuments = await markdownSplitter.splitDocuments([langchain_doc_1, langchain_doc_2]);

export { splitDocuments };



