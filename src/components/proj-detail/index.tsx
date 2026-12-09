import {
  CloudSyncOutlined,
  CodeOutlined,
  CopyOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  EditOutlined,
  ExportOutlined,
  FileTextOutlined,
  FunctionOutlined,
  HistoryOutlined,
  PlusOutlined,
  RobotOutlined,
  SnippetsOutlined,
  TableOutlined
} from '@ant-design/icons';
import { HolderOutlined } from '@ant-design/icons';
import { invoke } from '@tauri-apps/api/core';
import {
  Button,
  Card,
  Checkbox,
  Form,
  Input,
  Layout,
  List,
  message,
  Drawer,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  theme,
  Tooltip,
  Typography
} from 'antd';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../store/theme-context';
import { getThemedBg } from '../../theme/dark-colors';
import { getAllDataTypes, findDataType } from '../../data-types';
import type { DataTypeOption } from '../../data-types';
import BackButton from '../common/BackButton';
import DatabaseCodeTab from './database-code-tab';
import IndexTab from './index-tab';
import InitDataTab from './init-data-tab';
import VersionTab from './version-tab';
import SyncTab from './sync-tab';
import SqlExportTab from './sql-export-tab';
import RoutineTab from './routine-tab';
import AiDesignModal from './ai-design-modal';
import AiModifyTableModal from './ai-modify-table-modal';
import AiReviewTab from './ai-review-tab';
import AiSqlTab from './ai-sql-tab';
import type { GeneratedTable } from './ai-design-modal';
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { SortableContext, useSortable, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import styles from './proj-detail.module.css';

const { Header, Content, Sider } = Layout;
const { Title, Text } = Typography;
const { useToken } = theme;
const { Option } = Select;

import type { Project, TableDef, ColumnDef, BackendTableDef } from '../../types';

// 拖拽手柄 Context：将拖拽激活引用与 listeners 从行组件传递给手柄按钮（必须在组件外部定义，避免每次渲染重新创建）
const DragHandleContext = React.createContext<any>({});

const DragHandle: React.FC = () => {
  const { setActivatorNodeRef, listeners } = React.useContext(DragHandleContext);
  return (
    <Button
      type="text"
      size="small"
      icon={<HolderOutlined />}
      style={{ cursor: 'move' }}
      ref={setActivatorNodeRef}
      {...listeners}
    />
  );
};

const DraggableRow: React.FC<any> = (props) => {
  const id = props['data-row-key'];
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    ...props.style,
    transform: CSS.Translate.toString(transform),
    transition,
    ...(isDragging ? { position: 'relative', zIndex: 9999 } : {}),
  } as React.CSSProperties;

  const contextValue = React.useMemo(
    () => ({ setActivatorNodeRef, listeners }),
    [setActivatorNodeRef, listeners],
  );

  return (
    <DragHandleContext.Provider value={contextValue}>
      <tr {...props} ref={setNodeRef} style={style} {...attributes} />
    </DragHandleContext.Provider>
  );
};

// 字段复制载荷：数组形式向前兼容将来的多字段复制；
// kind 标识用于识别剪贴板内容是否为本应用的字段数据
interface ColumnClipboardPayload {
  kind: 'db-designer-column';
  version: number;
  columns: Omit<ColumnDef, 'id' | 'order'>[];
}

// 字段复制的应用内内存兑底：系统剪贴板读取失败时仍可粘贴；
// 不持久化，页面刷新即失效
let columnClipboardFallback: Omit<ColumnDef, 'id' | 'order'>[] | null = null;

/**
 * 解析剪贴板文本中的字段数据载荷：
 * 仅接受带本应用 kind 标识且 columns 数组非空的 JSON，其余内容一律视为无效
 */
const parseColumnClipboard = (text: string): Omit<ColumnDef, 'id' | 'order'>[] | null => {
  try {
    const data = JSON.parse(text);
    if (
      data &&
      data.kind === 'db-designer-column' &&
      Array.isArray(data.columns) &&
      data.columns.length > 0
    ) {
      const columns = data.columns.filter((c: unknown) => c && typeof c === 'object');
      if (columns.length > 0) return columns;
    }
  } catch {
    // 非法 JSON，按无效数据处理
  }
  return null;
};

interface TableListItemProps {
  table: TableDef;
  isSelected: boolean;
  colorPrimaryBg: string;
  colorPrimaryBorder: string;
  confirmTitle: string;
  okText: string;
  cancelText: string;
  onSelect: (table: TableDef) => void;
  onEdit: (table: TableDef) => void;
  onDelete: (tableId: string) => void;
}

/**
 * 侧栏表列表项（memo）。编辑字段时每击键 tables 数组都会得到新引用，
 * 但未修改的表对象引用保持不变，memo 后这些项可跳过重渲染，
 * 避免大项目（数百张表）下每次击键都重渲整个列表。
 */
const TableListItem: React.FC<TableListItemProps> = React.memo(({
  table,
  isSelected,
  colorPrimaryBg,
  colorPrimaryBorder,
  confirmTitle,
  okText,
  cancelText,
  onSelect,
  onEdit,
  onDelete,
}) => (
  <List.Item
    className={styles.tableListItem}
    style={{
      cursor: 'pointer',
      background: isSelected ? colorPrimaryBg : 'transparent',
      padding: '8px 12px',
      borderRadius: 6,
      border: isSelected ? `1px solid ${colorPrimaryBorder}` : '1px solid transparent'
    }}
    onClick={() => onSelect(table)}
    actions={[
      <Button
        type="text"
        icon={<EditOutlined />}
        size="small"
        onClick={(e) => {
          e.stopPropagation();
          onEdit(table);
        }}
      />,
      <Popconfirm
        title={confirmTitle}
        okText={okText}
        cancelText={cancelText}
        onConfirm={(e) => {
          e?.stopPropagation();
          onDelete(table.id);
        }}
      >
        <Button
          type="text"
          danger
          icon={<DeleteOutlined />}
          size="small"
          onClick={(e) => e.stopPropagation()}
        />
      </Popconfirm>
    ]}
  >
    <List.Item.Meta
      title={
        <div style={{ minWidth: 0 }}>
          <Text strong ellipsis={{ tooltip: table.name }} style={{ display: 'block' }}>{table.name}</Text>
          {table.displayName && (
            <Text type="secondary" ellipsis={{ tooltip: table.displayName }} style={{ display: 'block', fontSize: 12 }}>
              {table.displayName}
            </Text>
          )}
        </div>
      }
    />
  </List.Item>
));

/**
 * 项目详情页面组件 - 表设计功能
 */
const ProjectDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { token } = useToken();
  const { isDarkMode } = useTheme();
  const { t } = useTranslation();

  const [project, setProject] = useState<Project | null>(null);
  const [tables, setTables] = useState<TableDef[]>([]);
  const [selectedTable, setSelectedTable] = useState<TableDef | null>(null);
  const [loading, setLoading] = useState(true);
  const [tableForm] = Form.useForm();
  const [isTableModalVisible, setIsTableModalVisible] = useState(false);
  const [editingTable, setEditingTable] = useState<TableDef | null>(null);
  const [activeTab, setActiveTab] = useState('structure');
  const [projectView, setProjectView] = useState('design');
  const [isAiCreateModalVisible, setIsAiCreateModalVisible] = useState(false);
  const [isAiModifyModalVisible, setIsAiModifyModalVisible] = useState(false);
  const [dataTypes, setDataTypes] = useState<DataTypeOption[]>([]);
  const [tableSearchKeyword, setTableSearchKeyword] = useState('');

  // 加载数据类型
  useEffect(() => {
    getAllDataTypes().then(setDataTypes);
  }, []);

  // 主区容器 className（含 24px 仪表盘网格 + 深色适配）
  const gridClassName = `${styles.viewGrid}${isDarkMode ? ' theme-dark' : ''}`;

  // Header KPI 派生：表数 / 字段数（零后端调用）
  const totalFields = tables.reduce((sum, t) => sum + t.columns.length, 0);

  // 侧边栏按表名/中文名过滤；useMemo 保持引用稳定，配合 memo 化的 TableListItem
  const filteredTables = useMemo(() => {
    if (!tableSearchKeyword) return tables;
    const kw = tableSearchKeyword.toLowerCase();
    return tables.filter(table =>
      table.name.toLowerCase().includes(kw) || table.displayName.toLowerCase().includes(kw)
    );
  }, [tables, tableSearchKeyword]);

  // 加载项目详情
  useEffect(() => {
    if (id) {
      loadProjectDetail();
    }
  }, [id]);

  // 切回表设计视图时静默刷新表列表
  useEffect(() => {
    if (projectView === 'design' && project) {
      loadTables(project.id);
    }
  }, [projectView]);

  /**
   * 显示通知（useCallback 保持引用稳定，供 memo 化子组件的回调依赖使用）
   */
  const showNotification = useCallback((type: 'success' | 'error' | 'warning' | 'info', msg: string, description?: string) => {
    const fullMessage = description ? `${msg}\n${description}` : msg;

    switch (type) {
      case 'success':
        message.success(fullMessage);
        break;
      case 'error':
        message.error(fullMessage);
        break;
      case 'warning':
        message.warning(fullMessage);
        break;
      case 'info':
        message.info(fullMessage);
        break;
    }
  }, []);

  /**
   * 从后端加载表列表（静默，不影响 loading 状态）
   */
  const loadTables = async (projectId: number) => {
    try {
      const projectTables: BackendTableDef[] = await invoke('get_project_tables_with_columns', {
        projectId,
      });
      const tablesData: TableDef[] = projectTables.map(table => ({
        id: table.id,
        name: table.name,
        displayName: table.display_name,
        columns: (table.columns ?? []).map(col => ({
          id: col.id,
          name: col.name,
          displayName: col.display_name,
          type: col.data_type,
          length: col.length,
          scale: col.scale,
          nullable: col.nullable,
          primaryKey: col.primary_key,
          autoIncrement: col.auto_increment,
          defaultValue: col.default_value,
          defaultNull: col.default_null ?? false,
          comment: col.comment,
          order: col.sort_order,
        })),
      }));
      setTables(tablesData);
      setSelectedTable(prev => {
        if (prev) {
          const updated = tablesData.find(t => t.id === prev.id);
          if (updated) return updated;
        }
        return tablesData.length > 0 ? tablesData[0] : null;
      });
    } catch (error) {
      console.error('Failed to load table list:', error);
    }
  };

  /**
   * 加载项目详情
   */
  const loadProjectDetail = async () => {
    setLoading(true);
    try {
      // 从后端加载项目数据
      const projects: Project[] = await invoke('get_projects');
      const currentProject = projects.find(p => p.id === parseInt(id || '0'));

      if (!currentProject) {
        showNotification('error', t('proj_not_exist'));
        navigate('/');
        return;
      }

      setProject(currentProject);
      await loadTables(currentProject.id);
    } catch (error) {
      console.error('Failed to load project detail:', error);
      showNotification('error', t('proj_load_fail'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * 返回主页
   */
  const handleBack = () => {
    navigate('/');
  };

  /**
   * 创建新表
   */
  const handleCreateTable = () => {
    setEditingTable(null);
    tableForm.resetFields();
    setIsTableModalVisible(true);
  };

  /**
   * 编辑表（useCallback 保持引用稳定，避免击穿 TableListItem 的 memo）
   */
  const handleEditTable = useCallback((table: TableDef) => {
    setEditingTable(table);
    tableForm.setFieldsValue({
      name: table.name,
      displayName: table.displayName
    });
    setIsTableModalVisible(true);
  }, [tableForm]);

  /**
   * 删除表（useCallback + 函数式 setState，保持引用稳定）
   */
  const handleDeleteTable = useCallback(async (tableId: string) => {
    try {
      await invoke('delete_table', { tableId });
      setTables(prev => prev.filter(table => table.id !== tableId));
      setSelectedTable(prev => (prev?.id === tableId ? null : prev));
      showNotification('success', t('table_delete_success'));
    } catch (error) {
      console.error('Failed to delete table:', error);
      showNotification('error', `${t('table_delete_fail')}: ${error}`);
    }
  }, [t, showNotification]);

  /**
   * 保存表
   */
  const handleSaveTable = async (values: any) => {
    if (!project) return;

    try {
      if (editingTable) {
        // 编辑现有表 - 调用后端保存
        const tableData = {
          id: editingTable.id,
          project_id: project.id,
          name: values.name,
          display_name: values.displayName,
          comment: '',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        const columnsData = editingTable.columns.map(column => ({
          id: column.id,
          table_id: editingTable.id,
          name: column.name,
          display_name: column.displayName,
          data_type: column.type,
          length: column.length || null,
          scale: column.scale || null,
          nullable: column.nullable,
          primary_key: column.primaryKey,
          auto_increment: column.autoIncrement,
          default_value: column.defaultValue || null,
          default_null: column.defaultNull ?? false,
          comment: column.comment || null,
          sort_order: column.order,
        }));
        await invoke('save_table_structure', {
          projectId: project.id,
          table: tableData,
          columns: columnsData,
        });

        const updatedTable = { ...editingTable, name: values.name, displayName: values.displayName };
        setTables(tables.map(table =>
          table.id === editingTable.id ? updatedTable : table
        ));
        if (selectedTable?.id === editingTable.id) {
          setSelectedTable(updatedTable);
        }
        showNotification('success', t('table_update_success'));
      } else {
        // 创建新表 - 调用后端保存
        const newId = Date.now().toString();
        const tableData = {
          id: newId,
          project_id: project.id,
          name: values.name,
          display_name: values.displayName,
          comment: '',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        await invoke('save_table_structure', {
          projectId: project.id,
          table: tableData,
          columns: [],
        });

        const newTable: TableDef = {
          id: newId,
          name: values.name,
          displayName: values.displayName,
          columns: []
        };
        setTables([...tables, newTable]);
        showNotification('success', t('table_create_success'));
      }
      setIsTableModalVisible(false);
    } catch (error) {
      console.error('Failed to save table:', error);
      showNotification('error', `${t('table_save_fail')}: ${error}`);
    }
  };

  /**
   * 添加列
   */
  const handleAddColumn = () => {
    if (!selectedTable) {
      showNotification('warning', t('table_select_first'));
      return;
    }
    
    const newColumn: ColumnDef = {
      id: Date.now().toString(),
      name: '',
      displayName: '',
      type: 'varchar',
      nullable: true,
      primaryKey: false,
      autoIncrement: false,
      defaultNull: false,
      order: selectedTable.columns.length + 1
    };
    
    const updatedTable = {
      ...selectedTable,
      columns: [...selectedTable.columns, newColumn]
    };
    
    setTables(tables.map(table => 
      table.id === selectedTable.id ? updatedTable : table
    ));
    setSelectedTable(updatedTable);
  };

  /**
   * 保存列
   */
  const handleSaveColumn = (columnId: string, field: keyof ColumnDef, value: any) => {
    
    const updateObj = {[field]: value };
    if (field === 'primaryKey'){
      updateObj.nullable = false;
      updateObj.defaultNull = false;
    }
    // 非空字段不允许 DEFAULT NULL
    if (field === 'nullable' && value === false) {
      updateObj.defaultNull = false;
    }
    
    if (!selectedTable) return;
    
    const updatedTable = {
      ...selectedTable,
      columns: selectedTable.columns.map(col => 
        col.id === columnId 
          ? { ...col, ...updateObj }
          : col
      )
    };
    
    setTables(tables.map(table => 
      table.id === selectedTable.id ? updatedTable : table
    ));
    
    setSelectedTable(updatedTable);
  };

  /**
   * 删除列
   */
  const handleDeleteColumn = (columnId: string) => {
    if (!selectedTable) return;
    
    const updatedTable = {
      ...selectedTable,
      columns: selectedTable.columns.filter(col => col.id !== columnId)
    };
    
    setTables(tables.map(table => 
      table.id === selectedTable.id ? updatedTable : table
    ));
    setSelectedTable(updatedTable);
    showNotification('success', t('col_delete_success'));
  };

  /**
   * 复制列：剥离 id/order 后包成带 kind 标识的 JSON 写入系统剪贴板，
   * 同时留存内存兑底，供剪贴板读取失败时应用内粘贴
   */
  const handleCopyColumn = async (columnId: string) => {
    if (!selectedTable) return;
    const column = selectedTable.columns.find(col => col.id === columnId);
    if (!column) return;

    const { id: _ignoredId, order: _ignoredOrder, ...rest } = column;
    const payload: ColumnClipboardPayload = {
      kind: 'db-designer-column',
      version: 1,
      columns: [rest],
    };
    columnClipboardFallback = [rest];

    try {
      await navigator.clipboard.writeText(JSON.stringify(payload));
      message.success(t('col_copy_success'));
    } catch {
      message.error(t('col_copy_fail'));
    }
  };

  /**
   * 粘贴列：解析顺序为内存兑底 → 系统剪贴板；
   * 有效字段逐个追加到当前表末尾（新 id、order 排末尾、其余属性原样保留）；
   * 解析失败时仅提示警告，不修改表结构
   */
  const handlePasteColumn = async () => {
    if (!selectedTable) return;

    let pasted = columnClipboardFallback;
    if (!pasted) {
      try {
        pasted = parseColumnClipboard(await navigator.clipboard.readText());
      } catch {
        pasted = null; // 剪贴板读取失败按无数据处理
      }
    }
    if (!pasted) {
      message.warning(t('col_paste_invalid'));
      return;
    }

    const base = Date.now();
    const startIndex = selectedTable.columns.length;
    const newColumns = pasted.map((col, idx) => ({
      ...col,
      id: `${base + idx}`, // Date.now() + index，避免同毫秒多字段 id 重复
      order: startIndex + 1 + idx,
    }));

    const updatedTable = {
      ...selectedTable,
      columns: [...selectedTable.columns, ...newColumns],
    };
    setTables(tables.map(table =>
      table.id === selectedTable.id ? updatedTable : table
    ));
    setSelectedTable(updatedTable);
    message.success(t('col_paste_success', { count: newColumns.length }));
  };

  /**
   * 拖拽排序处理
   */
  const handleDragEnd = (event: any) => {
    const { active, over } = event;

    if (!selectedTable) return;
    if (!over) return;
    if (active.id === over.id) return;

    const oldIndex = selectedTable.columns.findIndex(col => col.id === active.id);
    const newIndex = selectedTable.columns.findIndex(col => col.id === over.id);

    if (oldIndex === -1 || newIndex === -1) return;

    const newColumns = arrayMove(selectedTable.columns, oldIndex, newIndex).map((col, idx) => ({
      ...col,
      order: idx + 1,
    }));

    const updatedTable = {
      ...selectedTable,
      columns: newColumns,
    };

    setTables(tables.map(table =>
      table.id === selectedTable.id ? updatedTable : table
    ));
    setSelectedTable(updatedTable);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    })
  );

  // 通过 ref 向 useMemo 缓存的列定义提供最新 handler：
  // 若直接把 handleSaveColumn/handleDeleteColumn 放入 useMemo 依赖，它们每次渲染都是新闭包，
  // 缓存会被击穿；用 ref 后列定义引用稳定，AntD Table 不再因 columns 变化而整表重渲。
  const handleSaveColumnRef = useRef(handleSaveColumn);
  const handleDeleteColumnRef = useRef(handleDeleteColumn);
  const handleCopyColumnRef = useRef(handleCopyColumn);
  useEffect(() => {
    handleSaveColumnRef.current = handleSaveColumn;
    handleDeleteColumnRef.current = handleDeleteColumn;
    handleCopyColumnRef.current = handleCopyColumn;
  });

  /**
   * 保存表结构
   */
  const handleSaveStructure = async () => {
    if (!selectedTable || !project) return;
    
    // 验证表基本信息
    if (!selectedTable.name.trim()) {
      message.warning(t('col_table_name_empty'));
      return;
    }
    
    if (!selectedTable.displayName.trim()) {
      message.warning(t('col_table_display_name_empty'));
      return;
    }
    
    if (selectedTable.columns.length === 0) {
      message.warning(t('col_at_least_one'));
      return;
    }
    
    // 验证每个字段的必填项
    const invalidColumns = selectedTable.columns.filter(column => {
      const hasEmptyName = !column.name.trim();
      const hasEmptyDisplayName = !column.displayName.trim();
      const hasEmptyType = !column.type.trim();
      
      return hasEmptyName || hasEmptyDisplayName || hasEmptyType;
    });
    
    if (invalidColumns.length > 0) {
      const invalidDetails = invalidColumns.map(column => {
        const issues = [];
        if (!column.name.trim()) issues.push(t('col_name_empty'));
        if (!column.displayName.trim()) issues.push(t('col_display_name_empty'));
        if (!column.type.trim()) issues.push(t('col_data_type_empty'));
        return t('col_incomplete_item', { name: column.displayName || t('col_unnamed'), issues: issues.join(', ') });
      });
      
      message.warning(`${t('col_incomplete_prefix')} ${invalidDetails.join(', ')}`);
      return;
    }
    
    // 验证字段名重复
    const columnNames = selectedTable.columns.map(col => col.name.trim().toLowerCase());
    const duplicateNames = columnNames.filter((name, index) => columnNames.indexOf(name) !== index);
    if (duplicateNames.length > 0) {
      message.warning(t('col_duplicate_name', { names: [...new Set(duplicateNames)].join(', ') }));
      return;
    }
    
    // 验证中文名称重复
    const displayNames = selectedTable.columns.map(col => col.displayName.trim());
    const duplicateDisplayNames = displayNames.filter((name, index) => displayNames.indexOf(name) !== index);
    if (duplicateDisplayNames.length > 0) {
      message.warning(t('col_duplicate_display_name', { names: [...new Set(duplicateDisplayNames)].join(', ') }));
      return;
    }
    
    // 验证主键设置
    const primaryKeyColumns = selectedTable.columns.filter(col => col.primaryKey);
    if (primaryKeyColumns.length === 0) {
      message.warning(t('col_no_primary_key'));
      return;
    }
    
    try {
      console.log('=== Start saving table structure ===');
      console.log('Project ID:', project.id);
      console.log('Table info:', selectedTable);
      
      // 转换数据结构以匹配后端接口
      const tableData = {
        id: selectedTable.id,
        project_id: project.id,
        name: selectedTable.name,
        display_name: selectedTable.displayName,
        comment: '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      
      const columnsData = selectedTable.columns.map(column => ({
        id: column.id,
        table_id: selectedTable.id,
        name: column.name,
        display_name: column.displayName,
        data_type: column.type,
        length: column.length || null,
        scale: column.scale || null,
        nullable: column.nullable,
        primary_key: column.primaryKey,
        auto_increment: column.autoIncrement,
        default_value: column.defaultValue != null ? String(column.defaultValue) : null,
        default_null: column.defaultNull ?? false,
        comment: column.comment != null ? String(column.comment) : null,
        sort_order: column.order,
      }));
      
      
      // 调用后端接口保存表结构
      await invoke('save_table_structure', {
        projectId: project.id,
        table: tableData,
        columns: columnsData,
      });
      message.success(t('save_success'));
    } catch (error) {
      console.error('Failed to save table structure:', error);
      message.error(`${t('table_save_fail')}: ${error}`);
    }
  };

  /**
   * AI生成表结构回调
   */
  const handleAiTablesGenerated = async (aiTables: GeneratedTable[]) => {
    if (!project) return;

    try {
      const newTables: TableDef[] = [];

      for (let i = 0; i < aiTables.length; i++) {
        const aiTable = aiTables[i];
        const newId = (Date.now() + i).toString();

        const columnsData = aiTable.columns.map((col, colIdx) => ({
          id: (Date.now() + i * 1000 + colIdx).toString(),
          table_id: newId,
          name: col.name,
          display_name: col.displayName,
          data_type: col.type,
          length: col.length || null,
          nullable: col.nullable,
          primary_key: col.primaryKey,
          auto_increment: col.autoIncrement,
          default_value: col.defaultValue || null,
          default_null: col.defaultNull ?? false,
          comment: col.comment || null,
          sort_order: colIdx + 1,
        }));

        const tableData = {
          id: newId,
          project_id: project.id,
          name: aiTable.name,
          display_name: aiTable.displayName,
          comment: '',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        await invoke('save_table_structure', {
          projectId: project.id,
          table: tableData,
          columns: columnsData,
        });

        newTables.push({
          id: newId,
          name: aiTable.name,
          displayName: aiTable.displayName,
          columns: aiTable.columns.map((col, colIdx) => ({
            id: columnsData[colIdx].id,
            name: col.name,
            displayName: col.displayName,
            type: col.type,
            length: col.length,
            nullable: col.nullable,
            primaryKey: col.primaryKey,
            autoIncrement: col.autoIncrement,
            defaultValue: col.defaultValue,
            defaultNull: col.defaultNull ?? false,
            comment: col.comment,
            order: colIdx + 1,
          }))
        });
      }

      setTables(prev => [...prev, ...newTables]);
      if (newTables.length > 0) {
        setSelectedTable(newTables[0]);
      }
      setIsAiCreateModalVisible(false);
      message.success(t('ai_design_success', { count: newTables.length }));
    } catch (error) {
      console.error('Failed to create AI-generated tables:', error);
      message.error(`${t('table_create_fail')}: ${error}`);
    }
  };

  /**
   * AI修改表结构回调
   */
  const handleAiTableModified = (aiTable: GeneratedTable) => {
    if (!selectedTable) return;

    // 同名列沿用旧 id，仅给新增列生成新 id。
    // 必须与后端 table_store::save_table_structure 的「按列名匹配沿用旧 id」策略保持一致：
    // 否则前端列 id 会与 DB 列 id 脱节，索引加载时（index-tab.tsx loadIndexes）t_index_field.column_id
    // → 列名 映射失败，索引字段会回退显示成 column_id 数字串。
    const oldIdByName = new Map(selectedTable.columns.map(c => [c.name, c.id]));
    const usedOldIds = new Set<string>();

    const updatedColumns = aiTable.columns.map((col, idx) => {
      // 同名列且该旧 id 尚未被复用 → 沿用旧 id；否则（新增列 / 同名重复）生成新 id
      const oldId = oldIdByName.get(col.name);
      let id: string;
      if (oldId && !usedOldIds.has(oldId)) {
        usedOldIds.add(oldId);
        id = oldId;
      } else {
        id = Date.now().toString() + idx;
      }
      return {
        id,
        name: col.name,
        displayName: col.displayName,
        type: col.type,
        length: col.length,
        nullable: col.nullable,
        primaryKey: col.primaryKey,
        autoIncrement: col.autoIncrement,
        defaultValue: col.defaultValue,
        defaultNull: col.defaultNull ?? false,
        comment: col.comment,
        order: idx + 1,
      };
    });

    const updatedTable: TableDef = {
      ...selectedTable,
      columns: updatedColumns,
    };

    setTables(prev => prev.map(t => t.id === selectedTable.id ? updatedTable : t));
    setSelectedTable(updatedTable);
    setIsAiModifyModalVisible(false);
    message.success(t('ai_modify_applied'));
  };

  // 列定义（useMemo 缓存，handler 经 ref 调用，避免每次渲染生成新数组导致 Table 整表重渲）
  const columnsColumns = useMemo(() => [
    {
      title: t('col_order'),
      dataIndex: 'order',
      key: 'order',
      width: 60,
      render: () => <DragHandle />,
    },
    {
      title: t('col_name'),
      dataIndex: 'name',
      key: 'name',
      render: (text: string, record: ColumnDef) => (
        <Input
          value={text}
          onChange={(e) => handleSaveColumnRef.current(record.id, 'name', e.target.value)}
          placeholder={t('col_name_placeholder')}
          size="small"
        />
      ),
    },
    {
      title: t('col_display_name'),
      dataIndex: 'displayName',
      key: 'displayName',
      render: (text: string, record: ColumnDef) => (
        <Input
          value={text}
          onChange={(e) => handleSaveColumnRef.current(record.id, 'displayName', e.target.value)}
          placeholder={t('col_display_name_placeholder')}
          size="small"
        />
      ),
    },
    {
      title: t('col_data_type'),
      dataIndex: 'type',
      key: 'type',
      render: (type: string, record: ColumnDef) => {
        const dt = findDataType(dataTypes, type);
        const showLength = dt ? dt.hasLength : false;
        const showScale = dt ? dt.hasScale : false;
        return (
        <Space>
          <Select
            value={type}
            onChange={(value) => handleSaveColumnRef.current(record.id, 'type', value)}
            size="small"
            style={{ width: 130 }}
            showSearch
            optionFilterProp="children"
          >
            {dataTypes.map(dataType => (
              <Option key={dataType.value} value={dataType.value}>
                {dataType.label}
              </Option>
            ))}
          </Select>
          {showLength && !showScale && (
            <Input
              value={record.length}
              onChange={(e) => handleSaveColumnRef.current(record.id, 'length', parseInt(e.target.value) || undefined)}
              placeholder={t('col_length')}
              size="small"
              style={{ width: 80 }}
              type="number"
            />
          )}
          {showScale && (
            <>
              <Input
                value={record.length}
                onChange={(e) => handleSaveColumnRef.current(record.id, 'length', parseInt(e.target.value) || undefined)}
                placeholder={t('col_precision')}
                size="small"
                style={{ width: 70 }}
                type="number"
              />
              <Input
                value={record.scale}
                onChange={(e) => handleSaveColumnRef.current(record.id, 'scale', parseInt(e.target.value) || undefined)}
                placeholder={t('col_scale')}
                size="small"
                style={{ width: 70 }}
                type="number"
              />
            </>
          )}
        </Space>
        );
      },
    },
    {
      title: t('col_attribute'),
      key: 'properties',
      render: (_text: string, record: ColumnDef) => (
        <Space size={[16, 4]} wrap>
          <Checkbox
            checked={record.primaryKey}
            onChange={(e) => {
              handleSaveColumnRef.current(record.id, 'primaryKey', e.target.checked);
            }}
          >
            {t('col_primary_key')}
          </Checkbox>
          <Checkbox
            checked={!record.nullable}
            onChange={(e) => {
              if (record.primaryKey && !e.target.checked) {
                showNotification('warning', t('col_primary_key_cannot_nullable'));
                return;
              }
              handleSaveColumnRef.current(record.id, 'nullable', !e.target.checked);
            }}
            disabled={record.primaryKey}
          >
            {t('col_not_null')}
          </Checkbox>
          <Checkbox
            checked={record.autoIncrement}
            onChange={(e) => handleSaveColumnRef.current(record.id, 'autoIncrement', e.target.checked)}
          >
            {t('col_auto_increment')}
          </Checkbox>
        </Space>
      ),
    },
    {
      title: t('col_default_value'),
      dataIndex: 'defaultValue',
      key: 'defaultValue',
      render: (text: string, record: ColumnDef) => (
        <Space size={4}>
          <Checkbox
            checked={record.defaultNull}
            onChange={(e) => handleSaveColumnRef.current(record.id, 'defaultNull', e.target.checked)}
            disabled={!record.nullable}
          >NULL</Checkbox>
          <Input
            value={text}
            onChange={(e) => handleSaveColumnRef.current(record.id, 'defaultValue', e.target.value)}
            placeholder={t('col_default_value_placeholder')}
            size="small"
            disabled={record.defaultNull}
          />
        </Space>
      ),
    },
    {
      title: t('col_comment'),
      dataIndex: 'comment',
      key: 'comment',
      render: (text: string, record: ColumnDef) => (
        <Input
          value={text}
          onChange={(e) => handleSaveColumnRef.current(record.id, 'comment', e.target.value)}
          placeholder={t('col_comment_placeholder')}
          size="small"
        />
      ),
    },
    {
      title: t('col_action'),
      key: 'action',
      render: (_text: string, record: ColumnDef) => (
        <span className={styles.rowAction}>
          <Space size="small">
            <Tooltip title={t('col_delete_tooltip')}>
              <Button
                type="text"
                danger
                size="small"
                icon={<DeleteOutlined />}
                onClick={() => handleDeleteColumnRef.current(record.id)}
              />
            </Tooltip>
            <Tooltip title={t('col_copy_tooltip')}>
              <Button
                type="text"
                size="small"
                icon={<CopyOutlined />}
                onClick={() => handleCopyColumnRef.current(record.id)}
              />
            </Tooltip>
          </Space>
        </span>
      ),
    },
  ], [t, dataTypes, showNotification]);

  // 字段表格数据源：拷贝后再排序（原 .sort() 会在渲染期间原地修改 state）；
  // useMemo 保持引用稳定，仅 selectedTable 变化时才重新排序
  const sortedColumns = useMemo(
    () => (selectedTable ? [...selectedTable.columns].sort((a, b) => a.order - b.order) : []),
    [selectedTable]
  );

  if (loading) {
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: getThemedBg(isDarkMode, 'overlay'),
          gap: 28,
        }}
      >
        <div style={{ position: 'relative', width: 120, height: 120 }}>
          <div
            className="page-loading-ring-outer"
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              border: `3px solid ${token.colorBorderSecondary}`,
              borderTopColor: token.colorPrimary,
            }}
          />
          <div
            className="page-loading-ring-inner"
            style={{
              position: 'absolute',
              inset: 18,
              borderRadius: '50%',
              border: `2px solid ${token.colorBorderSecondary}`,
              borderBottomColor: token.colorPrimary,
            }}
          />
          <div
            className="page-loading-icon"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: token.colorPrimary,
            }}
          >
            <DatabaseOutlined style={{ fontSize: 36 }} />
          </div>
        </div>
        <Text
          style={{
            fontSize: 15,
            color: token.colorTextSecondary,
            letterSpacing: 1,
            fontWeight: 500,
          }}
        >
          {t('loading')}
        </Text>
      </div>
    );
  }

  if (!project) {
    return (
      <div style={{ textAlign: 'center', padding: 50 }}>
        <Text>{t('proj_not_exist')}</Text>
      </div>
    );
  }

  return (
    <>
      <Layout
        className={`${styles.pageBg}${isDarkMode ? ' theme-dark' : ''}`}
        style={{ height: '100vh', overflow: 'hidden' }}
      >
        {/* 头部 */}
        <Header 
          style={{ 
            background: getThemedBg(isDarkMode, 'panel'),
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <BackButton
              label={t('proj_back')}
              tooltip={t('proj_back_home')}
              onClick={handleBack}
            />
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 9,
                background: 'linear-gradient(135deg, #1677ff 0%, #0958d9 60%, #722ed1 100%)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                fontSize: 18,
                boxShadow: isDarkMode
                  ? '0 4px 16px rgba(22, 119, 255, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.15)'
                  : '0 4px 12px rgba(22, 119, 255, 0.28)',
              }}
            >
              <DatabaseOutlined />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
              <Title level={3} style={{ margin: 0, fontSize: 22 }}>{project.name}</Title>
              <Text type="secondary" style={{ fontSize: 13 }}>
                {project.description || t('main_no_description')}
              </Text>
            </div>
          </div>

          {/* 右侧 KPI 摘要条：表数 / 字段数（等宽数字 + 等高对齐） */}
          <div className={styles.summaryBar}>
            <div className={`${styles.summaryMetric}${isDarkMode ? ' theme-dark' : ''}`}>
              <span className={`${styles.summaryMetricValue}${isDarkMode ? ' theme-dark' : ''}`}>{tables.length}</span>
              <span className={styles.summaryMetricLabel}>表</span>
            </div>
            <div className={`${styles.summaryMetric}${isDarkMode ? ' theme-dark' : ''}`}>
              <span className={`${styles.summaryMetricValue}${isDarkMode ? ' theme-dark' : ''}`}>{totalFields}</span>
              <span className={styles.summaryMetricLabel}>字段</span>
            </div>
          </div>
        </Header>

        {/* 项目级视图切换 */}
        <div style={{ padding: '0 24px', background: getThemedBg(isDarkMode, 'panel'), borderBottom: `1px solid ${token.colorBorderSecondary}` }}>
          <Tabs
            activeKey={projectView}
            onChange={setProjectView}
            className={styles.tabBarGlow}
            style={{ marginBottom: 0 }}
            items={[
              {
                key: 'design',
                label: <span><TableOutlined /> {t('tab_table_design')}</span>,
              },
              {
                key: 'routine',
                label: <span><FunctionOutlined /> {t('tab_routine')}</span>,
              },
              {
                key: 'version',
                label: <span><HistoryOutlined /> {t('tab_version')}</span>,
              },
              {
                key: 'sync',
                label: <span><CloudSyncOutlined /> {t('tab_sync')}</span>,
              },
              {
                key: 'sqlexport',
                label: <span><ExportOutlined /> {t('tab_sql_export')}</span>,
              },
              {
                key: 'aireview',
                label: <span><RobotOutlined /> {t('tab_ai_review')}</span>,
              },
              {
                key: 'aisql',
                label: <span><RobotOutlined /> {t('tab_ai_sql')}</span>,
              },
            ]}
          />
        </div>

        {projectView === 'design' ? (
        <Layout>
          {/* 左侧边栏 - 表列表 */}
          <Sider
            width={300}
            style={{
              background: getThemedBg(isDarkMode, 'panel'),
              borderRight: `1px solid ${token.colorBorderSecondary}`,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexShrink: 0 }}>
                <Title level={4} style={{ margin: 0 }}>{t('table_list')}</Title>
                <Space>
                  <Button
                    icon={<RobotOutlined />}
                    size="small"
                    onClick={() => setIsAiCreateModalVisible(true)}
                  >
                    {t('table_ai_design')}
                  </Button>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    size="small"
                    onClick={handleCreateTable}
                  >
                    {t('table_new')}
                  </Button>
                </Space>
              </div>

              <Input.Search
                placeholder={t('table_search')}
                allowClear
                size="small"
                style={{ marginBottom: 12, flexShrink: 0 }}
                onSearch={(value) => setTableSearchKeyword(value)}
                onClear={() => setTableSearchKeyword('')}
              />

              <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
              <List
                dataSource={filteredTables}
                renderItem={(table) => (
                  <TableListItem
                    key={table.id}
                    table={table}
                    isSelected={selectedTable?.id === table.id}
                    colorPrimaryBg={token.colorPrimaryBg}
                    colorPrimaryBorder={token.colorPrimaryBorder}
                    confirmTitle={t('table_confirm_delete')}
                    okText={t('confirm')}
                    cancelText={t('cancel')}
                    onSelect={setSelectedTable}
                    onEdit={handleEditTable}
                    onDelete={handleDeleteTable}
                  />
                )}
                locale={{
                  emptyText: (
                    <div style={{ textAlign: 'center', padding: 20 }}>
                      <TableOutlined style={{ fontSize: 32, color: token.colorTextDisabled, marginBottom: 8 }} />
                      <div style={{ color: token.colorTextDisabled }}>{t('table_empty')}</div>
                    </div>
                  )
                }}
              />
              </div>
            </div>
          </Sider>

          {/* 右侧内容 - 表设计 */}
          <Content
            className={gridClassName}
            style={{ padding: '24px', background: getThemedBg(isDarkMode, 'page'), overflowY: 'auto' }}
          >
            <div style={{ maxWidth: '100%', margin: '0 auto' }}>
              {selectedTable ? (
                <Card>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <Space>
                      <TableOutlined />
                      <Title level={4} style={{ margin: 0 }}>
                        {selectedTable.name}
                        {selectedTable.displayName && `(${selectedTable.displayName})`}
                      </Title>
                    </Space>
                  
                  </div>
                  
                  <Tabs
                    activeKey={activeTab}
                    onChange={setActiveTab}
                    className={styles.tabBarGlow}
                    items={[
                      {
                        key: 'structure',
                        label: (
                          <span>
                            <TableOutlined />
                            {t('table_structure')}
                          </span>
                        ),
                        children: (
                          <div>
                            <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <Space>
                                <Button
                                  type="primary"
                                  icon={<PlusOutlined />}
                                  onClick={handleAddColumn}
                                >
                                  {t('table_add_column')}
                                </Button>
                                <Tooltip title={t('col_paste_tooltip')}>
                                  <Button
                                    icon={<SnippetsOutlined />}
                                    onClick={handlePasteColumn}
                                  >
                                    {t('col_paste_column')}
                                  </Button>
                                </Tooltip>
                                <Button
                                  icon={<RobotOutlined />}
                                  onClick={() => setIsAiModifyModalVisible(true)}
                                >
                                  {t('table_ai_modify')}
                                </Button>
                              </Space>
                              <Button
                                type="primary"
                                onClick={handleSaveStructure}
                              >
                                {t('table_save_structure')}
                              </Button>
                            </div>
                            <DndContext
                              sensors={sensors}
                              modifiers={[restrictToVerticalAxis]}
                              onDragEnd={handleDragEnd}
                            >
                              <SortableContext
                                items={selectedTable.columns.map(col => col.id)}
                                strategy={verticalListSortingStrategy}
                              >
                                <Table
                                  dataSource={sortedColumns}
                                  columns={columnsColumns}
                                  pagination={false}
                                  rowKey="id"
                                  size="middle"
                                  components={{
                                    body: {
                                      row: DraggableRow,
                                    },
                                  }}
                                />
                              </SortableContext>
                            </DndContext>
                          </div>
                        )
                      },
                      {
                        key: 'index',
                        label: (
                          <span>
                            <DatabaseOutlined />
                            {t('tab_index')}
                          </span>
                        ),
                        children: <IndexTab selectedTable={selectedTable} tables={tables} isActive={activeTab === 'index'} />
                      },
                      {
                        key: 'initData',
                        label: (
                          <span>
                            <FileTextOutlined />
                            {t('table_metadata')}
                          </span>
                        ),
                        children: <InitDataTab selectedTable={selectedTable} />
                      },
                      {
                        key: 'sql',
                        label: (
                          <span>
                            <CodeOutlined />
                            SQL
                          </span>
                        ),
                        children: <DatabaseCodeTab selectedTable={selectedTable} isActive={activeTab === 'sql'} />
                      }
                    ]}
                  />
                </Card>
              ) : (
                <div style={{ textAlign: 'center', padding: 50 }}>
                  <TableOutlined style={{ fontSize: 48, color: token.colorTextDisabled, marginBottom: 16 }} />
                  <div style={{ color: token.colorTextDisabled }}>{t('table_select_start')}</div>
                </div>
              )}
            </div>
          </Content>
        </Layout>
        ) : projectView === 'routine' ? (
          <div className={gridClassName} style={{ flex: 1, overflowY: 'auto' }}>
            <RoutineTab project={project} />
          </div>
        ) : projectView === 'version' ? (
          <div className={gridClassName} style={{ flex: 1, overflowY: 'auto' }}>
            <VersionTab project={project} />
          </div>
        ) : projectView === 'sync' ? (
          <div className={gridClassName} style={{ flex: 1, overflowY: 'auto' }}>
            <SyncTab project={project} />
          </div>
        ) : projectView === 'aireview' ? (
          <div className={gridClassName} style={{ flex: 1, overflowY: 'auto' }}>
            <AiReviewTab project={project} tables={tables} />
          </div>
        ) : projectView === 'aisql' ? (
          <div className={gridClassName} style={{ flex: 1, overflowY: 'auto' }}>
            <AiSqlTab project={project} tables={tables} />
          </div>
        ) : (
          <div className={gridClassName} style={{ flex: 1, overflowY: 'auto' }}>
            <SqlExportTab project={project} />
          </div>
        )}
      </Layout>

      {/* 表编辑模态框 */}
      <Drawer
        title={editingTable ? t('table_edit') : t('table_new')}
        open={isTableModalVisible}
        onClose={() => setIsTableModalVisible(false)}
        footer={null}
      >
        <Form
          form={tableForm}
          layout="vertical"
          onFinish={handleSaveTable}
        >
          <Form.Item
            name="name"
            label={t('table_name_en')}
            rules={[{ required: true, message: t('table_name_en_required') }]}
          >
            <Input placeholder={t('table_name_en_placeholder')} />
          </Form.Item>

          <Form.Item
            name="displayName"
            label={t('table_display_name')}
            rules={[{ required: true, message: t('table_display_name_required') }]}
          >
            <Input placeholder={t('table_display_name_placeholder')} />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                {editingTable ? t('table_update') : t('create')}
              </Button>
              <Button onClick={() => setIsTableModalVisible(false)}>
                {t('cancel')}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Drawer>

      {/* AI设计弹窗 */}
      <AiDesignModal
        open={isAiCreateModalVisible}
        onCancel={() => setIsAiCreateModalVisible(false)}
        onTablesGenerated={handleAiTablesGenerated}
        tables={tables}
      />
      {selectedTable && (
        <AiModifyTableModal
          open={isAiModifyModalVisible}
          onCancel={() => setIsAiModifyModalVisible(false)}
          selectedTable={selectedTable}
          onTableModified={handleAiTableModified}
        />
      )}
    </>
  );
};

export default ProjectDetail;
