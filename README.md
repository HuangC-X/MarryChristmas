# MarryChristmas

DeepSeek Harness（DSH）本地沙箱工作区的代码仓库：存放工具脚本、测试夹具与实验代码。

## 目录约定

```
scripts/   可复用的一次性脚本
fixtures/  测试夹具与样例数据
notes/     运行记录与排查笔记
```

## 本地环境

- 操作系统：Windows（终端优先 PowerShell 7，入口 `pwsh.exe`）
- 仓库主分支：`main`
- 提交身份：`HuangC-X <356321995+HuangC-X@users.noreply.github.com>`
- 凭据：Windows 凭据管理器条目 `git:https://github.com`，由 git credential manager 读取

## 常用命令

```powershell
git clone https://github.com/HuangC-X/MarryChristmas.git
cd MarryChristmas
git pull --rebase
git add -A; git commit -m "<说明>"; git push
```

## 忽略规则

`node_modules/`、`.venv/`、构建产物、日志与本地临时文件已在 `.gitignore` 中排除。
