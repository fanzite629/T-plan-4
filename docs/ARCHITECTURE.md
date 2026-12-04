# 模块与数据流

## 两种运行方式

浏览器和 Windows 版共用 `v4/index.html` 与同一套 JavaScript。`platform.js` 检测宿主能力后选择浏览器实现或 WebView2 原生桥接；没有远程业务后端，也不需要本机 HTTP 服务来启动桌面版。

```mermaid
flowchart LR
    UI[js/app/*.js / timetable-ui.js] --> Core[js/core/*.js / timetable.js]
    UI --> Files[files.js 附件解析]
    UI --> Agent[agent.js 规划协议]
    Agent --> Providers[providers.js 请求格式]
    Providers --> Platform[platform.js]
    UI --> Platform
    Platform --> Browser[浏览器 localStorage / fetch]
    Platform --> Desktop[WebView2 原生桥接]
    Desktop --> DB[Database.cs SQLite / DPAPI]
    Desktop --> HTTP[HttpGateway.cs HTTP]
    Desktop --> Timer[TimerWindow.cs 计时小窗]
```

## 前端文件

| 文件 | 职责 |
| --- | --- |
| `v4/js/core/*.js`、`v4/js/core.js` | 纯规则，按主题分为 15 个文件（见下表）；`core.js` 按固定顺序组装成 `TPlanCore` |
| `v4/js/app/*.js` | 主界面，按功能分为 23 个文件（见下表），通过 `window.TPlanApp` 共享状态 |
| `v4/js/agent.js` | 系统提示、结构化模型回复、工具循环与最终提议 |
| `v4/js/providers.js` | 服务商预设、模型列表、文本/图像请求格式 |
| `v4/js/platform.js` | 数据、密钥、HTTP 和原生计时命令的统一接口 |
| `v4/js/files.js` | Office ZIP/XML 解析、PDF.js 文字提取与页面渲染、图片预处理 |
| `v4/js/timetable.js` | 学期校验、文本/表格规则、单双周展开、去重、冲突、导入/撤销 |
| `v4/js/timetable-ui.js` | 学期设置、文件导入、模型调用、预览编辑和周视图 |

`core.js` 和 `timetable.js` 可通过 CommonJS 在 Node 中测试；界面文件直接通过浏览器脚本加载，不需要构建。修改加载顺序时，应保持课表规则先于依赖它的核心和界面模块。

### 界面文件 `v4/js/app/`

按 `index.html` 中的顺序加载，与原来单个 `app.js` 自上而下的执行顺序相同。共享规则写在 `base.js` 开头：状态只在 `app.state`，所有修改走 `commit()`/`change()`；函数在定义它的文件里发布到 `app`，后加载的文件在开头解构使用。

| 文件 | 内容 |
| --- | --- |
| `base.js` | 共享状态 app.state、保存（commit/change）、对话会话 |
| `dom.js` | h() 建元素、图标、提示条、撤销 |
| `format.js` | 日期、时长、金额格式化 |
| `trays.js` | 填充动画、托盘、文件堆叠 |
| `interview.js` | 首次使用的点选问答 |
| `rail.js` | 左侧导航与分区头像组 |
| `tasks.js` | 任务筛选、标签、完成与收尾 |
| `list.js` | 任务栏、批量操作、习惯、目标、今日概况 |
| `upcoming.js` | 下一节课、考试与截止倒计时 |
| `cards.js` | 复习卡片 |
| `chat.js` | 对话、提议卡片、附件与发送 |
| `timer.js` | 计时条、悬浮计时窗、提醒 |
| `history.js` | 长期视图：日历、每周合计、成长轨迹 |
| `money.js` | 收支页 |
| `review.js` | 回看页 |
| `repeats.js` | 重复任务规则 |
| `dialogs.js` | 任务/习惯/分区/反思/记录/记忆对话框 |
| `settings.js` | 设置面板 |
| `embeds.js` | 接入工作室和课表界面 |
| `composer.js` | 快速添加 |
| `home.js` | 工作台便当格 |
| `week.js` | 本周安排 |
| `main.js` | 总渲染 render()、全局事件、启动（最后加载） |

### 规则文件 `v4/js/core/`

纯函数，不访问 DOM、存储或网络。每个文件把自己的函数登记到内部对象 `core`，`core.js` 依次执行它们并返回与拆分前相同的 `TPlanCore` 接口。

| 文件 | 内容 |
| --- | --- |
| `basics.js` | 常量、通用工具、日期计算 |
| `state.js` | 空状态、读入修复与迁移 |
| `validate.js` | 字段校验、标签、个人偏好 |
| `actions.js` | 助手提议的校验、确认与修改 |
| `records.js` | 手动补记时间记录 |
| `week.js` | 本周安排 |
| `money.js` | 收支统计 |
| `history.js` | 长期视图与回顾统计 |
| `import-v3.js` | 读取 v3 导出 |
| `cards.js` | 考试日期、复习卡片 |
| `timer.js` | 习惯打卡、分段计时 |
| `context.js` | 学习画像、模型上下文 |
| `offline.js` | 本地解析 |
| `repeats.js` | 重复任务 |
| `planning.js` | 标签管理、估时、快速添加、空闲时段与重排 |

### 检查

- `npm test`：规则与平台的 Node 测试。
- `npm run typecheck`：TypeScript 只读检查全部页面脚本（`tsconfig.json`、`v4/types/globals.d.ts`），不生成文件。
- `npm run test:ui`：用 Playwright 打开页面走一遍主要界面；`--save` / `--compare` 可用来确认重构前后界面逐字一致（见 `tools/ui-smoke.cjs`）。

## 桌面文件

| 文件 | 职责 |
| --- | --- |
| `Program.cs` | 版本元数据、独立数据目录、单实例锁、自检入口 |
| `MainWindow.cs` | WebView2 初始化、本地虚拟域名映射、导航约束与消息分发 |
| `Database.cs` | 调用 Windows `winsqlite3.dll`，保存 `tplan.v4` 状态与 DPAPI 密文 |
| `HttpGateway.cs` | 模型 HTTP 请求、取消、超时相关传输；只允许 HTTPS 或本机 HTTP |
| `TimerWindow.cs` | 原生置顶小窗及计时控制命令 |
| `qa.js` / `qa-timetable.js` | 编译进程序的界面自检脚本，只有自检模式会执行 |

## 数据边界

- 状态格式 version 2 包含课表配置和课程规则；校验后再写入。
- 课程规则按学期起点、周次、星期和节次展开为具体日期与钟点；显式钟点优先于节次模板。
- API 密钥独立于状态 JSON。桌面通过 DPAPI 加密，浏览器通过自身 localStorage 保存。
- 模型提议与课表识别结果均经过预览/确认才改变安排。
- 模型可读取用户主动提供的附件和允许的上下文；本版不开放任意磁盘路径或文件夹遍历。
- 浏览器、桌面和不同网页来源之间不自动共享或同步状态。

## 源码范围

v4 网页原型来源于 [T-project-11-14](https://github.com/fanzite629/T-project-11-14)，整理时上游提交为 `7ecb9f1`，并包含该工作区随后实现的桌面封装和课表改动。此仓库独立保存当前源码快照，不携带旧仓库的 Git 历史、个人数据库或打包结果。

`desktop/app.manifest`、`desktop/TPlan.exe.config`、`desktop/vendor/` 来源记录和 `v3-desktop/` 图标仍按原构建路径保留，均为 v4 的直接构建输入。
