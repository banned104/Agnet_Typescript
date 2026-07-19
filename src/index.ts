import {providers} from "./config/env.js";
import { ChatOpenAI } from "@langchain/openai";

// 此处切换供应商
let env = providers.apiOpenrouter;

const model = new ChatOpenAI({
    modelName: env.model,
    apiKey: env.apiKey,
    configuration: {
        baseURL: env.baseURL
    }
});

const respose = await model.invoke("从东京梦华录里的描写城市元宵节夜晚的描述中摘录一句话出来, 并且翻译为英文, 要求信达雅");
console.log(respose.content)