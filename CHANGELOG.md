# 更新日志

所有版本的变更记录。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/)。

---

## [1.0.5] - 2026-12-09

### 修复

- 修复同步脚本中「远程多余列」生成注释 SQL 无法执行的问题：生成同步脚本时，若本地已删除某字段而远程仍存在，对应列变更被输出为 `-- DROP COLUMN xxx (远程多余列)`（注释掉的非可执行 SQL，且夹带说明文字），直接执行不生效；现改为调用方言的 `drop_column_clause` 生成真实的 `DROP COLUMN xxx` 子句，随所在 `ALTER TABLE` 语句可直接执行
- 修复表结构编辑页 decimal 字段小数位显示空白的问题：后端返回的列数据转换为前端状态时漏映射 `scale` 字段，保存链路正常但重新加载后小数位输入框始终为空（存量数据已保存的小数位也不显示）；现加载时补上 `scale` 映射，存量数据立即恢复显示
- 修复「应用同步」把远程结构拉回本地时 decimal 小数位丢失的问题：同步写入 / 更新本地列时 scale 被硬编码为 NULL（更新语句也未包含 scale 列），远程 decimal(10,7) 同步到本地后变成 decimal(10)；现 INSERT / UPDATE 均携带远程列的 scale
- 修复数据库对比时 decimal 精度丢失导致误报差异的问题：远程数据库内省仅读取字符长度（`CHARACTER_MAXIMUM_LENGTH`，对 decimal 恒为 NULL），且 `RemoteColumn` 结构无 scale 字段、类型展示不拼接小数位，导致远程 `decimal(10,7)` 被读成 `decimal`，与本地 `decimal(10,7)` 恒报 `Type: decimal(10,7) -> decimal` 差异；现三方言均正确读取数值精度——MySQL 读取 `NUMERIC_PRECISION/NUMERIC_SCALE`（decimal/numeric/newdecimal 族，float/double 的二进制位数不误用）、PostgreSQL 读取 `numeric_precision/numeric_scale`、Oracle 启用此前被丢弃的 `data_scale`（NUMBER(p,s)），`RemoteColumn` 新增 `scale` 字段并同步 TS 类型，远程类型完整展示为 `decimal(10,7)`，与本地对比不再误报

## [1.0.4] - 2026-12-09

### 修复

- 修复 AI 流式生成偶发报「流响应解码失败: incomplete utf-8 byte sequence」并中断的问题：网络分块按字节边界切割，中文等多字节 UTF-8 字符可能被切在两个分块之间，逐分块做严格 UTF-8 校验时解码失败导致整次生成中断（重试因分块边界随机变化而大概率成功）；现改为字节缓冲收集，仅对以换行结尾的完整行做解码（UTF-8 续字节均 ≥ 0x80、不含换行符，行边界必为字符边界），任何分块边界都不会再打断流式输出，个别坏字节也仅跳过一个字符不再中断生成

## [1.0.3] - 2026-12-09

### 新增

- 表结构编辑支持字段复制与跨表粘贴：字段表格操作列新增「复制字段」按钮，一键复制字段的完整定义（字段名、中文名称、数据类型、长度、小数位数、可空、主键、自增、默认值、说明，不含内部 id 与排序号）；「添加列」旁新增「粘贴列」按钮，将复制的字段追加到当前表末尾（生成新 id、排序号排末尾，其余属性原样保留），支持在项目内任意表间复用 id 主键、create_time/update_time 等重复字段，省去逐表手填；剪贴板数据为带专用 kind 标识的 JSON 数组格式（为将来多字段复制预留），从其他应用复制的无关内容判定为无效，仅提示警告不改表结构；应用内复制同时留存内存兜底，系统剪贴板读取失败（如权限受限）时仍可粘贴；文案覆盖中英文

### 修复

- 修复调用部分 AI 模型时请求被服务端拒绝的问题：此前所有 AI 请求固定携带 `temperature: 0.7`，而部分模型（如推理模型）仅允许使用默认 temperature，传入其他值会被服务端直接拒绝；现不再传递 temperature 字段（流式与非流式请求同改），由各模型使用自身默认值

---

## [1.0.2] - 2026-11-16

### 新增

- 新增 `dbd` 命令行工具（Agent CLI）：db-designer 的核心能力（表结构数据、SQL 方言生成、版本快照）开放给 AI coding agent（Claude Code、Cursor、Codex 等）以标准化方式使用。CLI 与桌面端共享同一数据目录、仅提供本地只读命令，绝不创建或修改数据库：`dbd projects list` 列出设计项目、`dbd tables list/get` 查询表结构（含列、索引、外键、初始化数据）、`dbd versions list` 查看历史版本、`dbd export sql --dialect <mysql|postgresql|oracle>` 按方言生成建表 SQL；全局 `--json` 输出便于 agent 解析，退出码约定 0 成功 / 1 业务错误 / 2 数据库正忙（桌面端写入中，最长等待 5 秒）
- CLI 内嵌 Agent Skill 文档并提供 `dbd skill install` 子命令：支持一键安装 / 更新到预设 agent 目标（Claude Code、pi、OpenCode、Cursor、Codex、ZCode 等，逐家按官方文档核实的用户级 skills 目录）及自定义文件夹；skill 内容内嵌于 CLI 二进制，版本与 CLI 严格一致（单一事实来源），已安装文件带版本标记可检测落后状态
- 桌面端设置页新增「Agent CLI」区域：展示安装状态与版本、一键安装 / 更新 / 卸载、Windows 用户级 PATH 注册（写入注册表 `HKCU\Environment` 并广播，不使用 `setx`）、skill 安装目标管理；CLI 升级后 skill 落下时会提示更新。安装时自动检测多个 `dbd` 副本冲突，卸载清理 PATH 与 skill 但保留设计数据库
- 分发机制：GitHub Release 附带多平台（Windows x64、macOS Intel/Apple Silicon、Linux x64）`dbd` 资产与 sha256 校验文件；应用内通过 GitHub Releases API 检测新版本、下载、校验后落盘，普通用户无需手动下载配置

### 修复

- 修复 Linux AppImage 启动报 `.DirIcon is missing` 的问题：Tauri bundler < 2.11.4 构建的 AppImage 中 `.DirIcon` 是指向 CI 构建机绝对路径的符号链接，导致运行时解析失败；升级 `@tauri-apps/cli` 至 2.12.3（包含上游修复 tauri-apps/tauri#15596）

---

## [1.0.1] - 2026-10-14

### 修复

- 修复导出 SQL 中时间戳默认值执行报错的问题：当列默认值为 `current_timestamp()`（常见于从 MySQL 8 远程同步回来）时，因白名单校验在函数形式规范化之前执行，带括号形式被误判为普通字符串字面量而加上引号，导出成 `DEFAULT 'current_timestamp()'`，执行时报非法默认值错误；现改为先规范化（`current_timestamp()` → `CURRENT_TIMESTAMP`）再校验白名单，导出为 `DEFAULT CURRENT_TIMESTAMP`，覆盖 SQL 导出、升级脚本、同步脚本全部生成链路
- 修复导出的 MySQL 函数 / 存储过程无法在客户端直接执行的问题：函数体 `BEGIN...END` 内含 `;`，导出 SQL 未包裹 `DELIMITER`，客户端会在第一个 `;` 处截断语句报错；现导出时自动以 `DELIMITER $$ ... END$$ DELIMITER ;` 包裹（body 中已包含 DELIMITER 时不重复包裹；仅 MySQL 生效，PostgreSQL 使用 dollar-quoting、Oracle 由客户端工具处理，均原样输出），覆盖全项目导出、升级脚本、单独导出例程全部路径

---

## [1.0.0] - 2026-09-20

### 优化

- 大项目（数百张表）下编辑表结构的流畅度：此前每敲击一次键盘都会触发整个项目详情页重渲染（含左侧数百个表列表项、字段编辑表格），且若曾打开过 SQL Tab，每击键还会额外发起一次 `export_table_sql` 后端调用。现改为：侧栏表列表项组件 memo 化（未修改的表引用不变，直接跳过重渲染），字段表格的列定义 `useMemo` 缓存（handler 经 ref 调用保持最新闭包），SQL Tab 改为仅在切换表 / 切换数据库类型 / 每次切入该 Tab 时重新生成 SQL

### 修复

- 修复保存表结构后切到 SQL Tab 仍显示旧建表语句的问题：SQL Tab 新增激活时强制刷新（与索引 Tab 行为一致）
- 修复表结构编辑页渲染期间对字段数组原地 `sort()` 修改 state 的隐患，改为拷贝后排序

---

## [0.6.6] - 2026-09-16

### 修复

- 修复普通用户（非管理员）运行时报权限错误、无法写 SQLite / 初始化 Git / 保存设置的问题：数据目录由「应用安装目录下的 `data`」改为系统用户数据目录（Windows 为 `%APPDATA%\db-designer`，macOS 为 `~/Library/Application Support/db-designer`，Linux 为 `~/.local/share/db-designer`），不再要求对 `Program Files` 的写权限；首次启动时若旧安装目录下存在历史数据会自动整体迁移至新目录（尽力而为，失败不阻断启动）；`DB_DESIGNER_DATA_PATH` 环境变量覆盖方式保持不变。注意：迁移后旧安装目录下的 `data` 文件夹不会被自动删除，其中可能存有数据库连接密码等敏感信息，建议卸载旧版后手动清理

---

## [0.6.5] - 2026-09-15

### 安全

本轮为安全审计修复（外部漏洞扫描发现 13 项问题，除 Oracle 传输加密外全部处理）：

- 数据库连接支持 SSL 加密传输：每个 MySQL / PostgreSQL 连接新增「使用SSL加密」开关（默认关闭，行为与旧版完全一致），勾选后该连接强制 TLS 加密并兼容自签名证书；服务端未启用 TLS 时将明确报错，不再默默明文传输密码（此前 PostgreSQL 接受任意证书且可被中间人静默降级为明文，MySQL / Oracle 完全明文）
- 数据库连接迁移至 `settings.json`：连接配置（含密码）历史存于 `db_designer.db`，而该库会被 Git 同步整库推送到远端仓库，导致明文生产库凭据外发；现改为保存在不参与 Git 同步的 `settings.json` 中，首次访问自动迁移旧数据并清空旧表、VACUUM 抹除残留。注意：迁移后数据库连接不再跨设备同步，且已推送至仓库历史中的旧凭据建议轮换
- Git 拉取不再整树硬重置：拉取改为只恢复 `db_designer.db` 一个文件（git2 与 SSH 两条链路同改），防止远端提交树中的恶意文件（如伪造 `settings.json`）覆盖本机配置、植入攻击者 Git 远端与 AI 端点
- 移除 `t_setting` 旧数据自动迁移：该迁移会把（可能被投毒的）同步库中的配置行静默提升为本机受信配置；本机设置现只来自 `settings.json`
- SQL 生成全面防二阶注入：表 / 列 / 索引 / 例程名等标识符统一安全渲染（常规名保持原样与历史导出兼容，含引号、分号、空白等危险字符时按方言加引号转义），注释位置剥离换行防注释截断，类型限定安全字符集，列默认值改白名单精确匹配（支持 `now()`、`nextval('seq')`、`current_timestamp::text` 等常见形式，其余按字面量转义），MySQL 字符串字面量补齐反斜杠转义；覆盖 SQL 导出、升级脚本、同步脚本全部生成链路
- MySQL 结构内省查询参数化：`information_schema` 后续查询的表名改为 `?` 绑定（与 PostgreSQL / Oracle 对齐），修复服务端可控表名可注入堆叠语句的二阶 SQL 注入；`SHOW CREATE` 例程 / 触发器名反引号加倍转义
- Unix 侧存储权限加固：数据目录与数据库文件设为 `0700`/`0600`，`settings.json` 同样仅限属主读写（仅 Unix 生效，Windows 无影响）
- 升级 `openssl 0.10.75 → 0.10.81`（同步 `openssl-sys 0.9.111 → 0.9.117`），修复 CVE-2026-41678（高危）：rust-openssl `aes::unwrap_key()` 缓冲区大小检查逻辑写反，传入较小输出缓冲区时可越界写入导致内存损坏；openssl 由 `git2` 的 `vendored-openssl` 特性与 `native-tls` 引入，影响 macOS / Linux 构建链路，升级后 `cargo check` 验证通过
- 升级 `react-router 7.9.4 → 7.18.3`（`react-router-dom ^7.9.4 → ^7.13.2`），修复 CVE-2026-33245（高危）：React Router RSC（React Server Components）redirect 处理的客户端 XSS，影响 7.7.0~7.13.1；本应用为 Tauri 桌面端纯客户端路由，未使用 RSC API，实际风险很小，升级彻底移除漏洞代码路径，`tsc --noEmit` 验证通过

### 新增

- AI 设置页新增千问 Token Plan 供应商预设（阿里千问 AI 平台编程套餐，与百炼 Qwen 编程套餐为不同平台），自动填入 OpenAI 兼容端点 `https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`，附带开通文档链接；套餐 Key 以 `sk-sp-` 开头，与平台按量 Key 不通用

---

## [0.6.4] - 2026-09-15

### 新增

- AI 设置页新增各厂商编程套餐（Coding Plan）供应商预设：Qwen 编程套餐（百炼）、Kimi For Coding、智谱 GLM Coding、智谱 GLM Coding 国际版（Z.ai）、MiniMax 编程套餐，选中后自动填入各套餐专用 base URL 并附带开通文档链接；编程套餐的 API Key 与按量计费 Key 不互通，需使用对应专用端点

### 优化

- OpenCode Go 预设 base URL 规范化为官方格式 `https://opencode.ai/zen/go/v1`（后端自动追加 `/chat/completions`，同时支持「获取模型」拉取模型列表），文档链接改为 Go 计划专属页
- AI 配置页提示文案修正为「兼容 OpenAI Chat Completions 协议的 API」：应用实际仅支持 Chat Completions 协议，不支持 OpenAI Responses API（`/v1/responses`），原「兼容所有 OpenAI 格式」表述不准确

---

## [0.6.3] - 2026-08-11

### 重构

- Git 集成底层由自实现命令行拼接改用 `git2`（libgit2）：HTTPS Token 认证改为运行时凭证回调注入，远程 URL 不再内嵌用户名与 Token，避免凭证泄露到 URL、进程列表与日志；SSH 模式交由系统 `git` CLI 执行，复用本机 `~/.ssh` 配置与密钥完成认证（含 `known_hosts` 主机密钥校验），远端主机密钥变更时需通过 `ssh-keygen -R` 清理旧记录后重新接受新密钥

---

## [0.6.2] - 2026-07-31

### 新增

- AI 设计表、AI 修改表和 AI 推荐索引弹窗支持流式输出，生成过程中实时展示 AI 返回内容，并支持主动取消请求

### 优化

- AI 修改表结构时保留未变更字段的 ID，确保已有索引中的字段映射保持有效
- 切换到索引 Tab 时重新加载最新索引数据，避免显示过期状态
- 移除 AI 模型思考链开关及相关配置，由模型服务自行决定是否启用思考

### 修复

- 修复 AI 修改表结构后索引字段映射失效的问题
- 修复更新表字段时未迁移初始化数据的问题，字段重建后仍能保留对应数据

---

## [0.6.1] - 2026-07-31

### 新增

- AI 流式输出能力（OpenSpec `2026-07-31-add-ai-streaming`）：后端新增流式 Tauri 命令 `ai_chat_stream`，以 `stream: true` 发起请求并解析 SSE 增量片段，通过 Tauri v2 `Channel` 向前端逐块推送文本，避免重推理任务（如 AI 评审）因长时间无响应被后端超时或中间网关切断；`ai.rs` 同步扩展 `ai_chat` 请求体构造逻辑
- AI 评审改用流式获取结果：在生成过程中实时累积展示 AI 输出与思考状态，解决 qwen3 等默认开启思考链（thinking）的模型在重任务下「转很久后必然失败」的问题（实测 6 张表即失败、50+ 张表必失败）
- AI 思考链开关：新增本地配置键 `ai_enable_thinking`，AI 设置页提供开关，控制是否在请求体附加 `enable_thinking` 字段；`ai_chat` 与 `ai_chat_stream` 均支持，默认保持现状（开启思考）
- AI SQL 改用流式输出（OpenSpec `2026-07-31-stream-ai-sql`）：`callAiSqlApi` 由同步 `ai_chat` 改用 `ai_chat_stream` + Tauri `Channel` 逐块累积 AI 原始输出；assistant 气泡顶部新增可折叠的「AI 原文输出」区域，流式期间逐字填充原文、完成后自动折叠并在下方高亮提取出的 SQL；`AiSqlMessage` 新增 `rawText` 字段持久化原文，历史对话可展开回看；流式增量仅局部更新当前气泡，避免消息列表高频重渲染，切换对话 / 卸载时取消进行中的流式

### 优化

- 暗色模式下的滚动条样式优化
- 表结构编辑页行操作添加淡入效果

### 修复

- 修复 AI SQL 解析的 bug

---

## [0.6.0] - 2026-07-10

### 优化

- 表结构编辑页字段拖拽排序改用 Ant Design 官方 dnd-kit 方案，提升拖拽手感：拖动时使用 `CSS.Translate` 平移替代原先的 `CSS.Transform`（含 `scaleY` hack），避免行被拉伸变形；被拖动的行改为 `position: relative` + `zIndex: 9999` 浮于上层跟随光标，替代原先 `opacity: 0.4` 导致的发虚下沉观感；拖拽手柄改用 `Button` + `setActivatorNodeRef`，并为 `DndContext` 添加 `restrictToVerticalAxis` 修饰符将拖动限制在垂直方向

---

## [0.5.8] - 2026-07-10

### 新增

- 项目编辑功能（OpenSpec `2026-07-09-add-project-edit`）：支持在主页修改项目名称、描述等基础信息；后端新增 Tauri 命令 `update_project`，前后端联动通过 OpenSpec 流程实现，规格已归档至 `openspec/changes/archive/2026-07-09-add-project-edit`
- 项目卡片展示表数量：项目模型新增 `table_count` 字段（同步更新 `models.rs`、`project_store.rs` 与 `types/index.ts`），前端在卡片副标题位置展示当前项目下表的数量
- AI 接口超时设置：在 AI 设置页可配置单次 AI 请求的最大等待时间，请求超时后将立即返回错误，避免长时间挂起
- AI 评审标签独立样式文件：新增 `src/components/proj-detail/ai-review-tab.module.css`（354 行），优化评审页面的视觉层次和深色模式适配
- 文档示例图更新：替换 README 引用的 6 张示例图为最新版本（AI 设计、AI 推荐索引、SQL 导出、AI 设置、数据库同步等）

### 优化

- AI SQL 功能使用体验：新增 `ai-sql-tab.module.css`（667 行），重写 `ai-sql-tab.tsx`（532 行变更）整体布局，并新增依赖以提升响应速度与编辑体验；国际化文案同步更新
- 顶部导航条重构：`main.tsx` + `main.module.css` 大幅调整（合计 515 行变更），重新设计导航结构与视觉层次
- 深色模式背景色阶梯：在 `src/theme/dark-colors.ts` 新增多级背景色变量并在多个页面应用，提升暗色模式对比与层次感
- 设置页面 UI 整体优化：新增侧边栏导航（`setting-sidebar.tsx` + `setting.module.css`），重写设置主页及 AI、基本、数据类型、数据库、Git 五个子 Tab（合计 978 行变更），并清理基础 Tab 中冗余的主题设置项
- 项目详情页样式：新增 `proj-detail.module.css`（131 行）独立样式文件，补充深色模式适配；优化数据库图标展示与项目描述布局
- 项目卡片样式：边框颜色与卡片自身配色保持一致；删除按钮补齐国际化文案
- SQL 导出页面布局：精简导出页头部结构，提升大段 SQL 的可读性
- AI SQL 生成提示格式：优化输入提示的占位文案与格式，提升生成结果可控性
- 全局滚动条样式：调整滚动条在浅色/深色模式下的观感

---

## [0.5.7] - 2026-07-08

### 新增

- 项目表加载优化：新增 Tauri 命令 `get_project_tables_with_columns`，一次性返回项目下所有表及其列定义（先查所有表再用 `IN` 子句批量查列），将原本的 N+1 次 IPC 降为 2 次，显著提升大项目首屏加载速度；`TableDef` 新增 `columns` 字段（默认空数组以保持向后兼容）
- 启动画面优化：`index.html` 的 `lang` 改为 `zh-CN`，标题设为「DB Designer」；新增内嵌 splash（Logo + spinner），通过内联 script 在 React 加载前同步读取 `localStorage` 中的主题应用到 `documentElement`，避免闪一下浅色；`main.tsx` 使用双 `requestAnimationFrame` 在首帧渲染后淡出并移除 splash，`transitionend` + `setTimeout` 兜底
- 项目详情页全屏加载动画：替换原先朴素的「Loading...」文本为全屏居中的双环 + Logo 脉冲动画，外环 1.2s 顺时针、内环 0.9s 逆时针旋转、中心 `DatabaseOutlined` 1.6s 缩放呼吸；动画通过 `App.css` 新增的 `@keyframes`（`page-loading-spin` / `page-loading-pulse`）实现，加载背景根据主题切换
- 首页 Hero Banner：在内容区顶部新增渐变主视觉区，包含应用品牌徽章（「专业 · 高效 · 智能」）、副标题、4 个特性标签（可视化建模 / 多方言支持 / 版本管理 / AI 评审），背景使用蓝紫渐变 + 装饰圆提升视觉层次
- 新增通用 `BackButton` 组件（`src/components/common/BackButton.tsx` + `back-button.module.css`）：胶囊形返回按钮，hover 时背景变主色、箭头左移 3px、按下缩放 0.97，支持浅色/暗色主题自适应

### 优化

- 首页项目列表重构：`Layout` 由 `minHeight: 100vh` 改为 `height: 100vh` 并配合 `Content` 的 flex 列布局；从 `List` 改为响应式 `Row/Col` 卡片网格（xs=1 / sm=2 / lg-xl=3 / xxl=4 列），每张卡片包含 4px 渐变色条、渐变方头像（首字母 + 6 套配色按 id 取色）、项目标签、2 行省略描述、底部虚线分隔的创建时间 + 查看/删除按钮，悬停上浮 4px 并加深阴影；空状态改为渐变图标 + 引导按钮
- 首页 Header 重新设计：`brandLogo` 改为渐变方块 + 径向高光叠加；右侧操作按钮分组（Git 操作通过 `Space.Compact` 组合、新版本按钮与设置按钮之间加垂直 `Divider` 区分系统提示与常规操作）
- Hero Banner 紧凑化：移除与 Header 重复的 h1 标题；缩小徽章（11→13px）、副标题（12→14px）和特性标签字号；移除右侧装饰圆柱和多余的装饰圆；整体高度显著下降，在窗口还原时也能看到下方项目列表
- 首页副标题 i18n 中文化：`zh-CN` 文案改为「AI 赋能的数据库模型设计，轻量、跨平台兼容，并支持与数据库进行同步与对比」，`en-US` 保持英文原句
- 项目详情页与设置页的返回按钮统一替换为新的 `BackButton` 组件，移除原 `Tooltip + Button type="text"` 的冗余实现；同时清理设置页中不再使用的 `useNavigate`、`ArrowLeftOutlined`、`Tooltip`、`Button` 等 import

### 修复

- 操作系统窗口标题栏颜色不跟随应用深色/浅色模式切换的问题：新增 Tauri 命令 `apply_window_theme`，通过 `WebviewWindow::set_theme()` 实时同步 Windows 11 / macOS 标题栏颜色；首次启动与运行时切换均生效
- 修复首页 Header 中应用名称与左侧图标、设置页 Header 中设置标题与图标不在同一水平线的问题：将 `Space` 替换为显式 flex 容器，并将 `Title` 高度与 `lineHeight` 锁定为 `24px` 与图标 `fontSize` 对齐
- 修复项目详情 Header 中项目名称与左侧 `DatabaseOutlined` 图标水平线错位的问题：参考设置页面改用 `display: flex; alignItems: center` 容器，`Title` 锁定 `height: 24px; lineHeight: 24px` 与图标 `fontSize: 24` 对齐

---

## [0.5.6] - 2026-07-07

### 新增

- AI 设置页新增供应商预设：内置 OpenAI、通义千问、DeepSeek、月之暗面 Kimi、智谱 GLM、文心一言、OpenCode Go 等 8 家供应商，切换时自动填入官方 base URL，并附带文档链接
- 新增"获取模型"按钮：基于 base URL + API Key 自动拉取模型列表填充到模型输入框
- 新增"测试连接"按钮：在保存配置前对当前选中的模型发起一次最小调用验证连通性

### 优化

- AI 设置页供应商字段下拉选择，模型字段改为可补全的自由输入
- 后端新增 `ai_chat` / `ai_fetch_models` / `ai_test_connection` 三个 Tauri 命令（基于 reqwest），前端 AI 设计、AI 写 SQL 等调用点统一迁移至后端，绕过 WebView 跨域与 CORS 限制

---

## [0.5.5] - 2026-06-25

### 优化

- 调整项目详情页表列表的展示格式：表名（英文）作为主要信息（粗体）置于第一行，中文名作为次要信息（灰色小字）置于第二行，两者均单行展示，超出使用省略号，悬停显示完整内容
- 表结构区域顶部标题调整为「表名(中文名)」格式，与表列表的主次信息顺序保持一致；中文名为空时自动隐藏括号

---

## [0.5.3] - 2026-06-17

### 修复

- 修复生成同步脚本时未包含"说明"字段（comment）变化的问题：当本地列的说明为空而远程有说明时，原本不会生成任何清除注释的 SQL，现在会为 PostgreSQL / Oracle 生成 `COMMENT ON COLUMN ... IS ''` 来同步清空远程注释

---

## [0.5.2] - 2026-06-17

### 新增

- PostgreSQL 方言新增 datetime → timestamp without time zone 映射

### 修复

- 修复 PostgreSQL 远程同步时 int 与 integer 被误判为类型差异的问题；比较逻辑改用方言类型别名规范化，同时 SQL 导出时 int 正确映射为 INTEGER
- 修复数据库同步-编程对象 Tab 中多处翻译 key 不匹配/缺失导致显示原始 key 的问题
- 修复生成同步脚本时未包含索引变更的问题；新建表时同步创建索引，修改表时按差异状态生成 CREATE INDEX / DROP INDEX / 重建索引
- 修复 PostgreSQL 同步脚本中 nullable 列多余输出 DEFAULT NULL 的问题；PostgreSQL 方言不再输出 DEFAULT NULL，ALTER COLUMN 场景改为 DROP DEFAULT
- 修复 SQL 导出/同步脚本中函数默认值（如 current_timestamp、now()）被错误加引号的问题

---

## [0.5.1] - 2026-05-09

### 修复

- 修复 MySQL 远程同步时 TEXT/BLOB 等类型误带隐式最大长度的问题

---

## [0.5.0] - 2026-05-09

### 修复

- 修复 AI 请求因 CORS 被拦截的问题：改用 tauri-plugin-http 替代 WebView 原生 fetch，请求从 Rust 后端发出，绕过浏览器跨域限制

---

## [0.4.8] - 2026-05-09

### 新增

- AI 写 SQL 功能：支持通过自然语言描述生成 SQL，支持多轮对话和上下文

### 修复

- 修复 AI 配置页面 `ai_compat_tip` 翻译遗漏

---

## [0.4.7] - 2026-04-22

### 新增

- AI评审功能
- 国际化语言，支持English/简体中文

---

## [0.4.6] - 2026-04-13

### 新增

- AI 设计通用提示词配置：支持用户在设置页保存长期复用的默认设计偏好（如主键类型、命名习惯、审计字段等），AI 自动设计表结构时会尽量遵循该偏好

### 修复

- 剥离 MySQL routine body 中的 DEFINER 子句以准确比较

---

## [0.4.5] - 2026-04-15

### 新增

- Git 拉取功能：支持从远程仓库拉取数据并覆盖本地，带危险操作确认弹窗

### 优化

- Git 同步改为强制推送，避免远程分支分叉导致推送失败
- 优化 AI 推荐索引的 JSON 解析鲁棒性
- 改进 AI API URL 标准化逻辑，兼容多种填写格式

### 修复

- 修复 AI 返回格式问题

---

## [0.4.4] - 2026-04-02

### 新增

- 本地保存 AI 配置和 Git 配置
- 适配多种 Git 同步方式

### 优化

- 继续抽象 SQLite 存储

### 修复

- 修复 Git 同步消息弹框闪烁的问题

---

## [0.4.3] - 2026-03-21

### 新增

- 使用 OpenSpec 工作流管理功能开发（skills、prompts、specs）
- 编程对象支持数据库类型筛选导出
- 编程对象同步时支持按数据库类型筛选
- SQL 导出支持包含编程对象（函数、存储过程、触发器）
- 升级脚本支持编程对象变更（新增/删除/修改）

### 优化

- 编程对象模块代码重构

---

## [0.4.2] - 2026-03-19

### 新增

- 打开应用后自动检查更新，发现新版本时显示更新按钮
- Git配置页面新增"清除配置"功能，可清除Git平台、令牌和仓库设置
- 首页同步按钮根据Git配置状态显示/隐藏，未配置Git时隐藏同步按钮
- 批量同步表结构

### 修复

- 导出sql中去掉表的中文说明
- 修复中文命中有换行符的问题

---

## [0.4.1] - 2026-03-15

### 新增

- 编程对象（函数、存储过程、触发器）管理模块：支持增删改查、远程对比、一键同步、SQL 导出（独立模块，不支持多语言）
- 数据库同步新增编程对象对比 Tab，支持查看本地与远程差异并同步
- 在表列表中添加搜索功能，增强用户体验
- 适配Oracle

### 修复

- 针对默认值和 NULL 的处理优化
- 复合主键校验、非空数值字段校验

---

## [0.4.0] - 2026-03-11

### 修复

- 同步至模型时候对默认值做优化处理
- 元数据操作优化，保存时候增加验证

---

## [0.3.8] - 2026-03-11

### 修复

- sql导出对default值处理的bug
- 元数据时间类型使用时间组件显示，修复excel导入时间类型产生的bug

---

## [0.3.7] - 2026-03-10

### 新增

- 版本更新脚本 `scripts/bump-version.ps1`
- 元数据管理模块重命名
- AI 修改单表结构功能
- AI 推荐索引功能：基于表结构和业务场景智能推荐索引
- AI 设计表结构时注入项目已有表的上下文（结构/索引/元数据）

### 修复

- 删除不必要的警报弹窗

---

## [0.3.6] - 2026-03-09

### 新增

- 添加gh代理连接，修复更新总是失败的问题

### 修复

- 修复剩余的数据库类型的硬编码，准备适配其他数据库类型

---

## [0.3.5] - 2026-03-09

### 新增

- 升级脚本添加数据库类型、索引和初始数据的适配

### 优化

- 删除项目模块中的database_type字段
- 优化代码，更方便的适配更多的数据库类型

### 修复

- 修改bug，内置的字段类型在不同的数据库类型中表达不同类型的适配

---

## [0.3.0] - 2026-03-06

### 新增

- 对比同步，添加一键同步表和字段到模型库的功能
- 对比同步，添加一键同步索引到模型库的功能

### 修复

- 优化用户体验
- 优化设置页面的代码，代码模块拆分

---

## [0.2.2] - 2026-03-06

### 新增

- 内置更多字段类型，支持自定义字段类型

### 修复

- 修复项目详情表排序问题
- 修复decimal缺少的精度的字段
