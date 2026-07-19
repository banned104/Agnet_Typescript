/*
    这里的dotenv/config是一个特殊的导入，它会在应用程序启动时自动加载.env文件中的环境变量到process.env中。这样，你就可以在代码中直接访问这些环境变量，而不需要手动调用dotenv.config()。

    .env
    ↓ dotenv
    process.env
    ↓ zod 校验
    env（确定为正确类型的配置对象）
    ↓
    LangChain / 你的 provider adapter
*/
import "dotenv/config";
import { parseEnv } from "node:util";
import { z } from "zod";


// zod 自动读取了.env里的内容
// 在这里 指定了要从 .env 中获取哪几个变量
const EnvSchema = z.object({
  LLM_BASE_URL: z.string().url(),
  LLM_API_KEY: z.string().min(1, "API key is required"),       // min(1) 意思是不能为空字符串
  LLM_MODEL: z.string().min(1, "Model name is required"),

    OPENROUTER_LLM_BASE_URL: z.string().min(1),
    OPENROUTER_LLM_API_KEY: z.string().min(1),  
    OPENROUTER_LLM_MODEL: z.string().min(1),
});

export const parsedEnv = EnvSchema.safeParse(process.env);

if ( !parsedEnv.success ) {
    console.error("环境变量配置错误");
    console.error(z.prettifyError(parsedEnv.error));
    process.exit(1);
}


export const providers = {
    apiOrangeAPI: {
        baseURL: parsedEnv.data.LLM_BASE_URL,
        apiKey: parsedEnv.data.LLM_API_KEY,
        model: parsedEnv.data.LLM_MODEL
    },

    apiOpenrouter: {
        baseURL: parsedEnv.data.OPENROUTER_LLM_BASE_URL,
        apiKey: parsedEnv.data.OPENROUTER_LLM_API_KEY,
        model: parsedEnv.data.OPENROUTER_LLM_MODEL
    }
}


/*
    Typescript 中的 冒号和 等号 为什么都能用来赋值, 到底区别在哪
    : 看起来像赋值，但它本身不是赋值运算符。它主要是“分隔符”，具体含义取决于使用位置。

    1. =：真正的赋值或初始化
    let age = 18;
    age = 20;
    = 会在程序运行时把右边的值保存到左边的变量中。
    const env = providers.apiA;
    表示把 providers.apiA 的值赋给变量 env。

    2. :：声明类型
    let age: number = 18;
    这里：
    - : number 表示 age 必须是数字类型
    - = 18 才是真正赋值
    也可以只声明类型，不赋值：
    let age: number;
    编译后，TypeScript 类型会被删除，: 不会产生运行时代码。
    函数参数也是如此：
    function greet(name: string): void {
        console.log(name);
    }
    - name: string：参数类型
    - ): void：函数返回值类型


    3. 对象里的 :：分隔属性名和属性值
    你项目中有：
    const model = new ChatOpenAI({
        modelName: env.LLM_MODEL,
        apiKey: env.LLM_API_KEY,
    });
    这里不是给变量 modelName 赋值，而是在创建对象：
    - modelName 是对象的属性名
    - env.LLM_MODEL 是这个属性的值
    等价于：
    const options = {};
    options.modelName = env.LLM_MODEL;
    options.apiKey = env.LLM_API_KEY;

    如果属性名和变量名一样，可以简写：
    const modelName = "gpt-4";
    const options = {
        modelName,
    };
    等价于：
    const options = {
        modelName: modelName,
    };

    4. 类型对象中的 :
    type User = {
        name: string;
        age: number;
    };
    这里的冒号后面都是类型，不是值：
    ----------
    const user: User = {
    name: "Tom",
    age: 18,
    };
    总结：
    const age: number = 18;
    - : 表示“它是什么类型”
    - = 表示“它的值是什么”
    而对象中：
    { age: 18 }
    : 表示“属性名 age 对应的值是 18”。
*/