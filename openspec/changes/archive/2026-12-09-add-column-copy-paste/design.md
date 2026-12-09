# Design

## Context

字段编辑 UI 位于 `src/components/proj-detail/index.tsx`：字段表格列定义在 `columnsColumns` useMemo 中（操作列当前仅有删除按钮），新增字段逻辑在 `handleAddColumn`（`id` 用 `Date.now().toString()`，`order` 追加到末尾），"添加列"按钮在字段表格上方的工具区。项目已有复制惯例：SQL 文案均通过 `navigator.clipboard.writeText` 写入（无 Tauri clipboard 插件）。保存表时已有字段重复名等校验。字段类型为 `ColumnDef`（`src/types/index.ts`）。

## Goals / Non-Goals

**Goals:**

- 单字段复制 + 表级粘贴，支持跨表（以及同项目内跨表切换后）粘贴
- 剪贴板格式向前兼容将来的多字段复制
- 粘贴行为可预期：内容原样，不隐式改名、不隐式去重

**Non-Goals:**

- 多字段批量复制（本次仅预留数组格式，不做多选 UI）
- 字段拖拽到其他表、右键菜单、Ctrl+V 快捷键
- 跨项目粘贴的类型合法性校验（原样保留，由用户自行修正）
- 持久化剪贴板（重启后不可粘贴）

## Decisions

### D1: 剪贴板载体 = 系统剪贴板 + 模块内存兜底

沿用项目现有 `navigator.clipboard` 惯例，将 JSON 写入系统剪贴板；同时在 `index.tsx` 模块级保存最近复制的字段数组作为兜底。

- 备选"仅内存变量"：最简单但不产生真实"复制"语义，且无法粘贴来自外部工具构造的字段 JSON。
- 备选"localStorage"：重启后仍可粘贴，但数据不会过期，可能贴出陈旧内容，故不采用。

粘贴解析顺序：内存兜底 → `navigator.clipboard.readText()`。CSP 为 null，WebView2 下 `readText` 可用；若读取抛错则仅依赖兜底，不影响功能。

### D2: 载荷格式 = 带 kind 标识的数组 JSON

```json
{
  "kind": "db-designer-column",
  "version": 1,
  "columns": [ { "name": "...", "type": "...", "length": 255, ... } ]
}
```

- `kind` 用于安全识别剪贴板内容是否为本应用字段数据（用户可能复制了 URL 等无关文本）；`version` 预留格式演进。
- 数组形式使多字段复制将来只需扩展 UI 与复制入口，粘贴逻辑无需改动。
- 载荷剥离 `id` / `order`，其余 `ColumnDef` 属性原样携带。

### D3: 粘贴 = 追加末尾 + 重新生成标识

每个粘贴字段：新 `id` 取 `Date.now() + index`（避免同毫秒多字段撞 id，现有 `handleAddColumn` 的 `Date.now().toString()` 只适用于单条）；`order` 取现有字段数 + 1 起递增；其余属性（含重名 name、主键标记）原样保留。重名与主键冲突由现有保存校验兜底，粘贴时不做特殊处理——用户在跨表场景下通常无需改名，同表复制场景由保存时报错提醒。

- 备选"自动加 `_copy` 后缀"：同表复制体验更顺，但跨表场景可能产生意外的名字污染，且违背"内容原样"的直觉。
- 备选"粘贴时弹窗改名"：可控但打断操作。

### D4: 粘贴按钮始终可点，失败时提示

"粘贴列"按钮不做置灰状态判断（需要 `readText` 权限与时机探测，复杂且不可靠）。点击时解析失败则 `message.warning` 提示剪贴板中无有效字段数据，不修改表结构。

### D5: 纯前端改动，不动后端

剪贴板数据不落库、不新增 Tauri 命令，`handleCopyColumn` / `handlePasteColumn` 只操作前端 `tables` / `selectedTable` state，与 `handleAddColumn` 同模式。

## Risks / Trade-offs

- [同表粘贴产生重名字段] → 现有保存校验会拦截并报错，用户改名即可；spec 已明确此行为。
- [跨项目粘贴时自定义类型不存在于目标项目] → 类型下拉框按原值回显，保存校验/用户手动修正兜底。
- [系统剪贴板被其他应用覆盖后粘贴旧内容语义] → `kind` 校验保证非法内容被拒绝；合法但"过期"的字段 JSON 贴出什么就是什么，符合系统剪贴板的通用预期。
- [WebView2 下 `navigator.clipboard.readText` 偶发权限失败] → 内存兜底覆盖应用内复制→粘贴的主路径，失败仅影响"从外部粘贴"能力。

## Migration Plan

纯前端增量改动，无数据迁移、无接口变更；发布后随版本正常回滚即可。

## Open Questions

（无——探索阶段已确认粘贴入口、剪贴板载体、重名策略三项决策。）
