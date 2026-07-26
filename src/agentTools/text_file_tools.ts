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
                const [cmd, ...args] = command.split(" ");
                if (!cmd) { 
                    throw new Error("Command 不能为空");
                }
                const childProcess = spawn( cmd, args, {
                    cwd,
                    stdio: "inherit",       // 表示子进程的输出将直接显示在父进程中 实时输出到控制台
                    shell: true             // 推荐直接把命令字符串传给 shell 执行 不做split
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

export {
    listAllDirTool, 
    execTool,
    readTextFileTool,
    writeFileTOol
};