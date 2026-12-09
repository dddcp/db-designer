# Tasks

## 1. i18n 文案

- [x] 1.1 在 `src/i18n/locales/zh-CN.json` 与 `src/i18n/locales/en-US.json` 新增文案 key：复制按钮 Tooltip、复制成功提示、粘贴列按钮文案/Tooltip、粘贴成功提示（含数量）、无效数据警告；两文件 key 集合一致。验证：`grep` 两文件均含新 key，且 `npx tsc --noEmit` 通过。

## 2. 复制能力（index.tsx）

- [x] 2.1 在 `src/components/proj-detail/index.tsx` 新增 `handleCopyColumn`：将 `ColumnDef` 剥离 `id`/`order` 后包成 `{ kind: 'db-designer-column', version: 1, columns: [...] }` 写入 `navigator.clipboard.writeText`，同时保存到模块级内存兜底变量；成功后 `message.success`，失败 `message.error`。验证：`npx tsc --noEmit` 通过。
- [x] 2.2 字段表格操作列（`columnsColumns` 中 `col_action` 列）在删除按钮后新增"复制字段"图标按钮（`CopyOutlined`、`type="text"`、`size="small"`、Tooltip），经 `handleCopyColumnRef` 调用以维持 useMemo 引用稳定，与现有删除按钮同模式。验证：`yarn tauri dev` 中操作列出现复制按钮，点击后提示复制成功且表结构不变、系统剪贴板文本为带 `kind` 的 JSON。

## 3. 粘贴能力（index.tsx）

- [x] 3.1 新增 `handlePasteColumn`：解析顺序为内存兜底变量 → `navigator.clipboard.readText()`；校验 `kind` 标识后按数组顺序生成新 `ColumnDef`（新 `id` 取 `Date.now() + index`、`order` 取现有字段数后递增、其余属性原样），追加到 `selectedTable.columns` 末尾并同步 `tables`；解析失败时 `message.warning` 且不改 state。验证：`npx tsc --noEmit` 通过。
- [x] 3.2 "添加列"按钮旁新增"粘贴列"按钮（始终可点），绑定 `handlePasteColumn`。验证：`yarn tauri dev` 中按钮出现且点击可触发。

## 4. 行为验证

- [ ] 4.1 手动验证跨表粘贴：表 A 复制字段 → 切换到表 B 粘贴 → B 末尾新增字段且属性与 A 中一致（含类型/长度/默认值/说明），A 不变；切换项目后粘贴原样保留（类型可能不在目标项目类型列表）。验证：dev 环境按步骤操作并观察字段表格。
- [ ] 4.2 手动验证边界场景：同表复制粘贴产生重名字段、未复制时（剪贴板为无关文本）点击粘贴弹警告且字段列表不变、连续粘贴多次 `id` 互不相同、语言切到 en-US 后文案为英文。验证：dev 环境按步骤操作。
- [x] 4.3 全量类型检查与构建检查：`npx tsc --noEmit` 与 `cd src-tauri && cargo check` 通过（后端无改动，确认未被误伤）。
