// pnpm install @modelcontextprotocol/sdk
// 自动导入没有写 .js 会报错找不到MCP模块
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { userInfo } from "node:os";
import {config, email, string, z} from "zod";


// 数据库
//! 不能直接使用string来索引, database.users 是一个具有特定键的类型 '001' '002' '003' ...; 但是传入的 userId 是一个宽泛的字符串类型, 无法保证传入的 userId 是数据库键中的一个

//! 所以需要加上一个明确的索引签名
// const database = {
//   users: {
//     '001': { id: '001', name: '张三', email: 'zhangsan@example.com', role: 'admin' },
//     '002': { id: '002', name: '李四', email: 'lisi@example.com', role: 'user' },
//     '003': { id: '003', name: '王五', email: 'wangwu@example.com', role: 'user' },
//   }
// };

/*
const database: {       
    users: {
        [key: string]: { id: string; name: string; email: string; role: string; } | undefined;
    };
} = {
    users: {
        '001': { id: '001', name: '张三', email: 'zhangsan@example.com', role: 'admin' },
        '002': { id: '002', name: '李四', email: 'lisi@example.com', role: 'user' },
        '003': { id: '003', name: '王五', email: 'wangwu@example.com', role: 'user' },
    }
};
*/

//* 改成如下形式更好, 因为这样在定义的时候就明确了索引的类型
type User = {
    id: string;
    name: string;
    email: string;
    role: 'admin' | 'user';
};

const users: Record<string, User> = {
    '001': {
        id: '001',
        name: '张三',
        email: 'zhangsan@example.commmmmmmmmm',
        role: 'admin',
    },
    '002': {
        id: '002',
        name: '李四',
        email: 'lisi@example.com',
        role: 'user',
    },
};

const database = { users };



const mcpServer = new McpServer({
    name: "test-mcp-server",
    version: '1.0.0',
});



/*********************************************************************
    ! 写的真烂
*********************************************************************/
// 注册McpServer工具 - 查询用户信息
mcpServer.registerTool('query_user', {
    description: '查询数据库中用户信息. 输入用户 ID, 返回该用户的详细信息',
    inputSchema: {
        userId: z.string().describe('用户ID, 例如: 001, 002, 003'),
    }},

    async ({userId}) => {
        const user = database.users[userId];

        if (!user) {
            return {    // 返回一个对象类型; content是一个数组类型, 元素是对象类型, 元素对象由type和text属性组成
                content: [ { type:'text', text:`用户 ID ${userId} 不存在` } ]
            };
        }

        return {
            content: [ 
                {
                    type: 'text',
                    text: `用户信息: \n ID:${user.id} - 姓名 ${user.name} - Role ${user.role} - email ${user.email}`
                }
            ]
        };
    }
);




/********************************************************************
    ! 正确的可读性强的写法
*********************************************************************/
// 注册McpServer工具 - 查询用户信息
const queryUserTool = {
    description: '查询数据库中用户信息. 输入用户 ID, 返回该用户的详细信息(也可用)',
    inputSchema: {
        userId: z.string().describe('用户ID, 例如: 001, 002, 003'),
    },
};

function text(text: string) {
    return { 
        content: [ { type:'text' as const, text:text } ]
    };
}

async function queryUser({userId}: {userId: string}) {      // 这里是表明输入参数是一个对象, 对象中有一个属性userId
    const user = database.users[userId];

    if (!user) {
        return text(`用户 ID ${userId} 不存在`);
    }

    return text([
        `用户信息: `,
        `ID: ${user.id}`,
        `姓名: ${user.name}`,
        `Role: ${user.role}`,
    ].join('\n'));
}

mcpServer.registerTool('queryUser',/*config*/queryUserTool, /*callback*/queryUser);




// Server.registerResource - 注册资源, 静态数据
const guideResourceDescription = {
    description: 'MCP Server 使用指南',
    mimeType: 'text/plain'
};

async function guideResourceCb() {
    return {
        contents:[
            {
                uri: 'docs//guide',
                mimeType: 'text/plain',
                text: 
                `
                    MCP Server 使用指南;
                    功能: 提供用户查询等工具
                    使用: 在 Cursor 等 MCP Client 中通过自然语言对话, Cursor会调用相应工具.
                `,
            }
        ]
    }
}

mcpServer.registerResource('使用指南', 'docs://guide', guideResourceDescription, guideResourceCb);


// pnpm exec tsx src/agentTools/mcp_server.ts 测试单个文件
const transport = new StdioServerTransport();               // 可以提供stdio的本地调用方式, 也可以用HTTP远程调试方式;
await mcpServer.connect(transport);


