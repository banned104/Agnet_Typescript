import {tool} from "@langchain/core/tools"
import fs from "node:fs/promises"
import path from "node:path"
import {spawn} from "node:child_process"
import {z} from "zod"


/* 文件读取Tool */
const readTextFileTool = tool (
    async ( {filePath} ) => {
        try {
            const fileContents = await fs.readFile(filePath, "utf-8");
            console.log(` [工具调用] readTextFileTool("${filePath}") - 获得${fileContents.length}字节`);
            return fileContents;
        } catch (error) {
            console.log(` [工具调用] readTextFileTool("${filePath}") - 失败: ${error}`);
            return `读取文件失败: ${error}`
        }
    },
    {
        name: "read_text_file",
        description: "Reads the contents of a text file(txt/md/c/cpp/h/js/ts....).",
        schema: z.object({
            filePath: z.string().describe("The path to the file to read."),
        })
    }
);


/* 写入文件Tool */
const writeFileTOol = tool (
    async ( {filePath, content} ) => {
        try {
            const dir = path.dirname(filePath);         // path 是Nodejs的内置模块，用于处理和转换文件路径
            await fs.mkdir(dir, {recursive: true});     // 如果目录不存在，则创建目录
            await fs.writeFile(filePath, content, "utf-8");
            console.log(` [工具调用] writeFileTOol("${filePath}", "${content}") - 写入成功`);
            return `写入文件成功${filePath}`;
        } catch (error) {

        }
    },
    {
        name: "write_text_file",
        description: "Writes the contents of a text file(txt/md/c/cpp/h/js/ts....).",
        schema: z.object({
            filePath: z.string().describe("The path to the file to write."),
            content: z.string().describe("The content to write to the file.")
        })
    }
);


/* 命令执行工具(带有实时输出) */

const execTool = tool (
    async ( {command, workingDirectory} ) => {
        const cwd = workingDirectory || process.cwd();      // process.cwd() 返回当前工作目录 cwd: current working directory
                                                            // 这里的 || 表示如果 workingDirectory 为空，则使用当前工作目录
        console.log(` [工具调用] execTool("${command}", "${cwd}") - 开始执行命令`);

        return new Promise(
            (resolve, reject) =>{
                // 不再使用 command.split(" ") 手动拆分命令。
                // split 无法正确处理引号、管道以及带空格的参数，例如：
                // echo "hello world" | pnpm create vite ...
                // const [cmd, ...args] = command.split(" ");

                if (!command.trim()) {                      // trim() 去除字符串两端的空格; 然后判断是否为空
                    throw new Error("Command 不能为空");
                }

                // 保留 childProcess；启用 shell 后，将完整命令交给系统 shell 解析。
                const childProcess = spawn(command, {               // spawn是Node.js内置模块child_process中的方法，用于创建子进程
                    cwd,
                    stdio: "inherit",                               // 表示子进程的输出将直接显示在父进程中 实时输出到控制台
                    shell: true
                });

                let errorMsg = "";
                childProcess.on("error", (err) =>{          // on 是事件监听器
                    errorMsg += err.message;
                });

                childProcess.on("close", (code) =>{
                    if (code === 0) {
                        console.log(` [工具调用] execTool("${command}", "${cwd}") - 命令执行成功`);
                        const cwdInfo = workingDirectory ? ` 命令在工作目录: ${workingDirectory} 执行成功` : "";        // 如果 workingDirectory 为空，则不显示
                        resolve(`命令: ${command} 执行成功${cwdInfo}`);
                    } else {
                        console.log(` [工具调用] execTool("${command}", "${cwd}") - 命令执行失败, 退出码${code}`);
                        resolve(`命令: ${command} 执行失败, 退出码${code} ${errorMsg}`);
                    }
                });
            }
        )
    },
    {
        name: "exec_command",
        description: "Executes a command and returns the output.",
        schema: z.object({
            command: z.string().describe("The command to execute."),
            workingDirectory: z.string().describe("The working directory to execute the command in.").optional()
        })
    }
);



/* 列出目录内容工具 */
const listAllDirTool = tool(
    async ( {dir} ) => {
        try {
            const files = await fs.readdir(dir);
            console.log(` [工具调用] listAllDir("${dir}") - 找到${files.length}个文件/目录`);
            return `目录内容:\n${files.map( f => `- ${f}`).join("\n")}`;
        } catch (error) {
            console.log(` [工具调用] listAllDir("${dir}") - 列出目录失败`);

            const errMsg = error instanceof Error 
            ? error.message 
            : String(error);

            return `列出目录失败 ${errMsg}`;
        }
    },
    {
        name: "listAllDir",
        description: "List all the files and directories in a directory.",
        schema: z.object({
            dir: z.string().describe("The directory to list.")
        })
    }
);

const startBackgroundProcessTool = tool(
    async ( {command, workingDirectory} ) => {
        const cwd = workingDirectory || process.cwd();
        if (!command.trim()) {
            throw new Error("Command cannot be empty");
        }

        const childProcess = spawn(command, {
            cwd,                // 指定工作目录
            shell:true,         // 使用shell执行命令
            detached: true,     // 使子进程在父进程退出后继续运行
            stdio: 'ignore',    // 忽略子进程的输入输出
            windowsHide: true   // 隐藏子进程窗口（仅限Windows）
        });

        childProcess.unref(); // 解除子进程的引用，使父进程可以正常退出

        return ` [工具调用] 后台进程已启动("${command}", PID: "${childProcess.pid || "未知"}")`;
    },
    {
        name: "start_background_process",
        description: "在后台启动不会自动退出的长期运行进程, 例如 Vite 开发服务器.",
        schema: z.object({
            command: z.string().describe("要执行的命令.").min(1),
            workingDirectory: z.string().describe("命令的工作目录.").optional()
        })
    }
);

export {
    listAllDirTool, 
    execTool,
    readTextFileTool,
    writeFileTOol,
    startBackgroundProcessTool
};
