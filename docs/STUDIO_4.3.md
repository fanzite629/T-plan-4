# T计划 4.3 工作室与本地连接器

## 使用入口

- 工作台右上角「立体工作室 / 简洁功能」切换；选择保存在本机，两种模式共用原有数据。
- 立体模式的设备分别打开分区、本周任务、总对话和资料。分区设备旁的新任务默认归入该分区。
- 「布置」可添加便签、图片、绿植。拖动物件调整位置，或聚焦物件后用方向键移动。点编辑按钮可改名、定位、移除。最多 24 件自定义物件。
- 任务编辑窗口、助手回答下方提供「放到工作室」。删除分区不会删除原任务、对话和计时记录。
- 回看页提供基于记录的叙述；「生成 AI 回顾」使用当前配置的模型，标记生成时间，可查看依据或恢复记录版。模型叙述仍需核对。
- 设置包含常规与外观、工作台与装饰、AI 模型、我的节奏、记忆、回顾、连接器、隐私与权限、使用情况、数据、关于与快捷键，并支持分类搜索。

## Obsidian

默认不指定任何知识库。在设置 → 连接器 → 管理连接与权限中选择实际目录。

选择后默认允许读取，不默认开启写入。搜索按文件名/目录关键词匹配 Markdown，打开可预览，再「附到当前对话」。发送消息后，所附内容才会交给当前模型。

助手回答或回顾可「保存到 Obsidian」：预览、编辑相对路径和正文后确认新建。需先开启「新建笔记」。只允许所选目录内的 `.md`；拒绝目录逃逸、隐藏配置目录、链接、保留文件名和同名覆盖。搜索每次最多返回 40 条，扫描最多 5000 文件 / 2000 目录；单次读取最多 200 KB，新建正文最多 100000 字符。

## Codex / WorkBuddy

连接器程序 `TPlan.Connectors.exe` 使用 MCP stdio，不开放网络端口。配置名称 `tplan-local`，command 指向该程序绝对路径，args 为空。可从连接器面板复制 JSON 配置；Codex 也可用 CLI 注册：

```powershell
codex mcp add tplan-local -- '完整路径\TPlan.Connectors.exe'
```

可用工具：

| 工具 | 作用 |
|---|---|
| `get_weekly_activity` | 读取已授权日期范围内的任务和时间记录，默认本周至今天；最长 91 天 |
| `list_handoffs` | 查看 T计划 发出的待办交接与回传结果 |
| `submit_handoff_result` | 将结果写回交接收件箱，不直接修改任务或笔记 |

活动共享、聊天正文共享、交接分别控制。默认关闭；撤销权限无需重启服务。密钥与收支不会包含在活动响应中。

例如，在 T计划 开启活动共享，重新加载 Codex 的 MCP 后，可以对 Codex 说：「用 tplan-local 看我本周的活动，区分计划、完成和时间记录，帮我整理一份周总结。」

交接不会自动启动另一个助手：在 T计划 保存请求后，需要在 Codex / WorkBuddy 中要求它领取并处理。外部助手回传后，可在 T计划 的交接收件箱查看或预览保存到 Obsidian。当前不是远程操控这些软件的桌面，也不包含任意命令执行工具。

WorkBuddy 使用标准 `mcpServers` 配置结构，参见其[官方连接器文档](https://open.workbuddy.cn/docs/connector)。新增条目时保留现有连接器。MCP 客户端重载/重启后才会发现新配置。

## 数据与构建

继续使用 `%LOCALAPPDATA%\TPlanV4\tplan.sqlite3`。图片、布置、外观与回顾保存在原应用状态中；连接器权限为同目录的 `connectors.json`，交接为 `handoffs`，访问记录为 `connector-audit.jsonl`。连接器权限不包含在普通 JSON 任务导出中，不会随着任务导入自动授权另一台电脑。

Obsidian、Codex 和 WorkBuddy 图标使用用户提供的原始图片。工作室设备由本项目独立绘制，未复制参考项目代码。

```powershell
npm test
powershell -ExecutionPolicy Bypass -File v4-desktop/build.ps1 -VendorRoot '已有 WebView2 vendor 目录' -OutputDirectory '新版输出目录'
& '新版输出目录\T计划 v4.exe' --studio-test '尚不存在的独立测试目录'
python v4-desktop/test-connectors.py '新版输出目录\TPlan.Connectors.exe'
```

测试全部使用隔离数据。浏览器验收脚本 `qa-studio.js` 覆盖交互与模拟模型/桥接；`qa-spaces.js` 覆盖分区隔离；`--studio-test` 检查真实 WebView2、SQLite、原生计时、笔记读写和交接；Python 脚本检查真实 MCP 子进程协议。真实付费模型的文案质量与 WorkBuddy 客户端界面内的调用未在这组自动验收中验证。
