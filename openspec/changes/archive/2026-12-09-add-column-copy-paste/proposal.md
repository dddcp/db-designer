# Proposal

## Why

设计表结构时，大量字段（如 id 主键、create_time/update_time 等审计字段）在多张表中重复出现，目前每张表都要手动逐项填写字段名、类型、长度、默认值等属性，重复劳动且容易出错。提供字段复制/粘贴能力后，一次填写即可跨表复用。

## What Changes

- 表结构编辑页字段表格的操作列，在删除按钮后新增"复制字段"图标按钮，将当前字段（剥离 `id`、`order`）以带 `kind` 标识的 JSON 数组格式写入系统剪贴板，同时写入模块级内存变量兜底
- "添加列"按钮旁新增表级"粘贴列"按钮：解析内存兜底变量（优先）或系统剪贴板文本，将字段追加到当前表末尾（新 `id`、`order` 排末尾、其余属性原样保留），支持跨表粘贴
- 剪贴板内容无效时提示警告，不修改表结构
- 粘贴字段的重名、主键冲突等不做特殊处理，由现有保存校验兜底
- 新增相关 i18n 文案（zh-CN / en-US）

## Capabilities

### New Capabilities

- `column-copy-paste`: 表结构编辑中的字段复制与跨表粘贴——字段行的复制入口、剪贴板数据格式、表级粘贴入口、粘贴时的字段生成规则与无效数据处理。

### Modified Capabilities

（无——现有 spec 未覆盖表字段编辑行为）

## Impact

- 前端 `src/components/proj-detail/index.tsx`：操作列新增复制按钮、新增 `handleCopyColumn` / `handlePasteColumn`、"添加列"旁新增"粘贴列"按钮
- i18n：`src/i18n/locales/zh-CN.json`、`src/i18n/locales/en-US.json` 新增文案 key
- 纯前端改动：不涉及 Rust 后端、不涉及 Tauri 命令、不涉及数据持久化（剪贴板数据存于系统剪贴板 + 内存变量，不落库）
