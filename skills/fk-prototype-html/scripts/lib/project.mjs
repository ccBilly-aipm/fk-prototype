// fk-prototype-html · 共享加载 / 校验 / 工具（零外部依赖）
import fs from 'node:fs';
import path from 'node:path';

export const BLOCK_TYPES = [
  'PageHeader',
  'KpiGroup',
  'Chart',
  'ActionBar',
  'Notice',
  'StatusTabs',
  'FilterBar',
  'DataTable',
  'FormSection',
  'GridContainer',
  'FreeHtmlBlock',
  'modal-drawer',
  'dropdown-select',
  'tooltip-field',
  'excel-action',
];

export const TONES = ['default', 'success', 'warning', 'danger', 'info'];
export const VIEWPORT_PRESETS = ['1440x900', '1280x800', 'custom'];
export const SITE_NODE_KINDS = ['app', 'nav', 'page', 'tab', 'block', 'overlay'];
export const INTERACTION_TRIGGERS = ['click', 'hover', 'change'];
export const INTERACTION_ACTIONS = [
  'navigate-page',
  'switch-tab',
  'open-modal',
  'open-drawer',
  'show-tooltip',
  'download-excel',
  'show-toast',
];

export class FkError extends Error {
  constructor(code, message, file) {
    super(message);
    this.name = 'FkError';
    this.code = code;
    this.file = file || '';
  }
}

export function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

export function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function relativeTo(root, file) {
  const rel = path.relative(root, file);
  return rel && !rel.startsWith('..') ? rel.split(path.sep).join('/') : file;
}

export function readJsonFile(file) {
  if (!fs.existsSync(file)) {
    throw new FkError('FILE_NOT_FOUND', `文件不存在：${file}`, file);
  }
  let raw = '';
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (cause) {
    throw new FkError('FILE_READ_ERROR', `无法读取文件：${file}（${cause.message}）`, file);
  }
  try {
    return { data: JSON.parse(raw), raw };
  } catch (cause) {
    const location = jsonErrorLocation(raw, cause.message);
    const suffix = location ? `（第 ${location.line} 行第 ${location.column} 列）` : '';
    throw new FkError('JSON_PARSE_ERROR', `JSON 解析失败：${file}${suffix}`, file);
  }
}

function jsonErrorLocation(raw, message) {
  const match = /position (\d+)/i.exec(message);
  if (!match) return null;
  const position = Math.min(Number(match[1]), raw.length);
  const before = raw.slice(0, position);
  const lines = before.split(/\r?\n/);
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

export function createReport() {
  return { errors: [], warnings: [] };
}

export function reportError(report, code, message, file) {
  report.errors.push({ level: 'error', code, message, file: file || '' });
}

export function reportWarning(report, code, message, file) {
  report.warnings.push({ level: 'warning', code, message, file: file || '' });
}

export function walkBlocks(blocks, visitor, parent) {
  asArray(blocks).forEach((block, index) => {
    if (!isObject(block)) return;
    visitor(block, parent || null, index);
    if (Array.isArray(block.children) && block.children.length > 0) {
      walkBlocks(block.children, visitor, block);
    }
  });
}

export function unwrapPage(page) {
  return isObject(page) && isObject(page.data) ? page.data : page;
}

export function pageVariants(page) {
  const data = unwrapPage(page);
  return isObject(data) ? asArray(data.variants) : [];
}

export function getVariant(page, variantId) {
  const data = unwrapPage(page);
  const variants = pageVariants(data);
  if (!variantId) {
    return variants.find((variant) => variant.id === data.activeVariantId) || variants[0] || null;
  }
  return variants.find((variant) => variant.id === variantId) || null;
}

export function collectBlocks(page, variantId) {
  const variant = getVariant(page, variantId);
  const blocks = [];
  walkBlocks(variant ? variant.blocks : [], (block) => blocks.push(block));
  return blocks;
}

export function collectTabs(page) {
  const tabs = [];
  pageVariants(page).forEach((variant) => {
    walkBlocks(variant.blocks, (block) => {
      if (block.type !== 'StatusTabs' || !isObject(block.props)) return;
      asArray(block.props.tabs).forEach((tab) => {
        if (isObject(tab) && isNonEmptyString(tab.id)) {
          tabs.push({ id: tab.id, label: tab.label, blockId: block.id });
        }
      });
    });
  });
  return tabs;
}

export function createFallbackShell(project, pages) {
  const navItems = [];
  if (project && Array.isArray(project.menu)) {
    project.menu.forEach((group, groupIndex) => {
      asArray(group.items).forEach((item, itemIndex) => {
        if (!isObject(item)) return;
        navItems.push({
          id: item.id || `nav-${groupIndex}-${itemIndex}`,
          label: item.label || item.pageId,
          pageId: item.pageId,
        });
      });
    });
  }
  if (navItems.length === 0) {
    pages.forEach((page) => {
      navItems.push({ id: `nav-${page.id}`, label: page.title || page.id, pageId: page.id });
    });
  }
  const firstPage = pages[0];
  return {
    viewport: { preset: '1440x900', width: 1440, height: 900 },
    header: {
      visible: true,
      height: 56,
      title: (project && project.name) || (firstPage && firstPage.title) || '原型',
      actions: [],
      allowPageOverride: true,
    },
    sidebar: {
      visible: true,
      width: 232,
      collapsedWidth: 64,
      collapsed: false,
      collapsible: true,
      items: navItems,
    },
    contentSlot: { mode: 'fill', padding: 24 },
    pageOverrides: {},
  };
}

function listPageFiles(pagesDir) {
  if (!fs.existsSync(pagesDir)) return [];
  return fs
    .readdirSync(pagesDir)
    .filter((name) => name.toLowerCase().endsWith('.json'))
    .sort()
    .map((name) => path.join(pagesDir, name));
}

export function loadProject(workspaceDir, report = createReport()) {
  const root = path.resolve(workspaceDir || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new FkError('WORKSPACE_NOT_FOUND', `工作区目录不存在：${root}`, root);
  }

  let project = null;
  const projectFile = path.join(root, 'project.json');
  if (fs.existsSync(projectFile)) {
    try {
      project = readJsonFile(projectFile).data;
      if (!isObject(project)) {
        reportError(report, 'PROJECT_INVALID', 'project.json 顶层必须是对象', 'project.json');
        project = null;
      }
    } catch (error) {
      reportError(report, error.code || 'JSON_PARSE_ERROR', error.message, 'project.json');
    }
  } else {
    reportWarning(report, 'PROJECT_MISSING', '未找到 project.json，将按 pages/ 目录与 app-shell 推断页面清单', 'project.json');
  }

  const entries = [];
  const listed = new Set();
  if (project && Array.isArray(project.pages)) {
    project.pages.forEach((entry, index) => {
      if (!isObject(entry) || !isNonEmptyString(entry.id)) {
        reportError(report, 'PROJECT_PAGE_INVALID', `project.pages[${index}] 缺少合法 id`, 'project.json');
        return;
      }
      const relPath = isNonEmptyString(entry.path) ? entry.path : `pages/${entry.id}.json`;
      entries.push({ id: entry.id, title: entry.title || entry.id, path: relPath });
      listed.add(path.resolve(root, relPath));
    });
  }

  const allFiles = listPageFiles(path.join(root, 'pages'));
  allFiles.forEach((file) => {
    if (listed.has(path.resolve(file))) return;
    const id = path.basename(file, '.json');
    entries.push({ id, title: id, path: relativeTo(root, file), extra: true });
    if (project && Array.isArray(project.pages)) {
      reportWarning(
        report,
        'PAGE_NOT_IN_PROJECT',
        `pages/${path.basename(file)} 未登记在 project.json，将按 id「${id}」纳入原型`,
        'project.json',
      );
    }
  });

  if (entries.length === 0) {
    reportError(report, 'PAGES_EMPTY', '未找到任何页面：project.json pages 与 pages/*.json 均为空', 'pages/');
  }

  const pages = [];
  const pageById = new Map();
  entries.forEach((entry) => {
    const file = path.resolve(root, entry.path);
    if (!fs.existsSync(file)) {
      reportError(report, 'PAGE_FILE_MISSING', `页面 ${entry.id} 的文件不存在：${entry.path}`, entry.path);
      return;
    }
    let data;
    try {
      data = readJsonFile(file).data;
    } catch (error) {
      reportError(report, error.code || 'JSON_PARSE_ERROR', error.message, entry.path);
      return;
    }
    if (!isObject(data)) {
      reportError(report, 'PAGE_INVALID', `页面文件顶层必须是对象：${entry.path}`, entry.path);
      return;
    }
    const pageId = isNonEmptyString(data.id) ? data.id : entry.id;
    if (pageById.has(pageId)) {
      reportError(report, 'PAGE_DUPLICATE_ID', `页面 id 重复：${pageId}`, entry.path);
      return;
    }
    if (data.id !== entry.id && project && Array.isArray(project.pages)) {
      reportError(
        report,
        'PAGE_ID_MISMATCH',
        `project.json 登记页面 id「${entry.id}」与文件内 id「${data.id}」不一致`,
        entry.path,
      );
    }
    const record = {
      id: pageId,
      title: isNonEmptyString(data.title) ? data.title : entry.title,
      file: entry.path,
      data,
    };
    pages.push(record);
    pageById.set(pageId, record);
  });

  let appShell = null;
  const shellFile = path.join(root, 'app-shell.json');
  if (fs.existsSync(shellFile)) {
    try {
      appShell = readJsonFile(shellFile).data;
      if (!isObject(appShell)) {
        reportError(report, 'SHELL_INVALID', 'app-shell.json 顶层必须是对象', 'app-shell.json');
        appShell = null;
      }
    } catch (error) {
      reportError(report, error.code || 'JSON_PARSE_ERROR', error.message, 'app-shell.json');
    }
  } else {
    reportWarning(report, 'SHELL_MISSING', '未找到 app-shell.json，将使用 project.menu / pages 生成默认壳层', 'app-shell.json');
  }

  let siteTree = null;
  const siteTreeFile = path.join(root, 'site-tree.json');
  if (fs.existsSync(siteTreeFile)) {
    try {
      siteTree = readJsonFile(siteTreeFile).data;
      if (!isObject(siteTree)) {
        reportError(report, 'SITE_TREE_INVALID', 'site-tree.json 顶层必须是对象', 'site-tree.json');
        siteTree = null;
      }
    } catch (error) {
      reportError(report, error.code || 'JSON_PARSE_ERROR', error.message, 'site-tree.json');
    }
  } else {
    reportWarning(report, 'SITE_TREE_MISSING', '未找到 site-tree.json，页面仍可编译，但交互规则与覆盖层将不可用', 'site-tree.json');
  }

  return {
    root,
    project,
    appShell,
    siteTree,
    pages,
    pageById,
    projectFile: fs.existsSync(projectFile) ? 'project.json' : null,
  };
}

function checkStringArray(report, value, code, label, file) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    reportError(report, code, `${label} 必须是字符串数组`, file);
    return false;
  }
  return true;
}

function validateShell(appShell, pageById, report) {
  const navIds = new Set();
  const navPageIds = [];
  const headerActionIds = new Set();
  const file = 'app-shell.json';
  if (!isObject(appShell)) return { navIds, navPageIds, headerActionIds };

  const viewport = appShell.viewport;
  if (!isObject(viewport)) {
    reportError(report, 'SHELL_VIEWPORT_INVALID', 'viewport 必须是对象', file);
  } else {
    if (!VIEWPORT_PRESETS.includes(viewport.preset)) {
      reportError(report, 'SHELL_VIEWPORT_PRESET', `viewport.preset 非法：${String(viewport.preset)}`, file);
    }
    ['width', 'height'].forEach((key) => {
      if (typeof viewport[key] !== 'number' || viewport[key] <= 0) {
        reportError(report, 'SHELL_VIEWPORT_SIZE', `viewport.${key} 必须是正数`, file);
      }
    });
  }

  const header = appShell.header;
  if (!isObject(header)) {
    reportError(report, 'SHELL_HEADER_INVALID', 'header 必须是对象', file);
  } else {
    if (typeof header.visible !== 'boolean') reportError(report, 'SHELL_HEADER_INVALID', 'header.visible 必须是布尔值', file);
    if (typeof header.height !== 'number' || header.height <= 0) {
      reportError(report, 'SHELL_HEADER_INVALID', 'header.height 必须是正数', file);
    }
    if (!isNonEmptyString(header.title)) reportError(report, 'SHELL_HEADER_INVALID', 'header.title 不能为空', file);
    if (typeof header.allowPageOverride !== 'boolean') {
      reportError(report, 'SHELL_HEADER_INVALID', 'header.allowPageOverride 必须是布尔值', file);
    }
    if (!Array.isArray(header.actions)) {
      reportError(report, 'SHELL_HEADER_INVALID', 'header.actions 必须是数组', file);
    } else {
      header.actions.forEach((action, index) => {
        if (!isObject(action) || !isNonEmptyString(action.id) || !isNonEmptyString(action.label)) {
          reportError(report, 'SHELL_HEADER_ACTION_INVALID', `header.actions[${index}] 需要 id 与 label`, file);
          return;
        }
        headerActionIds.add(action.id);
        if (isNonEmptyString(action.actionId)) headerActionIds.add(action.actionId);
      });
    }
  }

  const sidebar = appShell.sidebar;
  if (!isObject(sidebar)) {
    reportError(report, 'SHELL_SIDEBAR_INVALID', 'sidebar 必须是对象', file);
  } else {
    ['visible', 'collapsed', 'collapsible'].forEach((key) => {
      if (typeof sidebar[key] !== 'boolean') {
        reportError(report, 'SHELL_SIDEBAR_INVALID', `sidebar.${key} 必须是布尔值`, file);
      }
    });
    ['width', 'collapsedWidth'].forEach((key) => {
      if (typeof sidebar[key] !== 'number' || sidebar[key] <= 0) {
        reportError(report, 'SHELL_SIDEBAR_INVALID', `sidebar.${key} 必须是正数`, file);
      }
    });
    if (!Array.isArray(sidebar.items)) {
      reportError(report, 'SHELL_SIDEBAR_INVALID', 'sidebar.items 必须是数组', file);
    } else {
      const visit = (items, trail) => {
        if (!Array.isArray(items)) {
          reportError(report, 'SHELL_NAV_INVALID', `${trail} 必须是数组`, file);
          return;
        }
        items.forEach((item, index) => {
          const label = `${trail}[${index}]`;
          if (!isObject(item)) {
            reportError(report, 'SHELL_NAV_INVALID', `${label} 必须是对象`, file);
            return;
          }
          if (!isNonEmptyString(item.id)) reportError(report, 'SHELL_NAV_INVALID', `${label}.id 不能为空`, file);
          else if (navIds.has(item.id)) reportError(report, 'SHELL_NAV_ID_DUPLICATE', `侧边栏 id 重复：${item.id}`, file);
          else navIds.add(item.id);
          if (!isNonEmptyString(item.label)) reportError(report, 'SHELL_NAV_INVALID', `${label}.label 不能为空`, file);
          if (!isNonEmptyString(item.pageId)) {
            reportError(report, 'SHELL_NAV_INVALID', `${label}.pageId 不能为空`, file);
          } else {
            navPageIds.push({ id: item.id, pageId: item.pageId });
            if (!pageById.has(item.pageId)) {
              reportError(
                report,
                'NAV_PAGE_MISSING',
                `侧边栏「${item.label || item.id}」引用的 pageId「${item.pageId}」不存在`,
                file,
              );
            }
          }
          if (item.children !== undefined) visit(item.children, `${label}.children`);
        });
      };
      visit(sidebar.items, 'sidebar.items');
    }
  }

  const slot = appShell.contentSlot;
  if (!isObject(slot)) {
    reportError(report, 'SHELL_SLOT_INVALID', 'contentSlot 必须是对象', file);
  } else {
    if (slot.mode !== 'fill' && slot.mode !== 'custom') {
      reportError(report, 'SHELL_SLOT_INVALID', 'contentSlot.mode 必须是 fill 或 custom', file);
    }
    if (typeof slot.padding !== 'number' || slot.padding < 0) {
      reportError(report, 'SHELL_SLOT_INVALID', 'contentSlot.padding 必须是非负数', file);
    }
    if (slot.mode === 'custom') {
      ['width', 'height'].forEach((key) => {
        if (slot[key] !== undefined && (typeof slot[key] !== 'number' || slot[key] <= 0)) {
          reportError(report, 'SHELL_SLOT_INVALID', `contentSlot.${key} 必须是正数`, file);
        }
      });
    }
  }

  if (appShell.pageOverrides !== undefined) {
    if (!isObject(appShell.pageOverrides)) {
      reportError(report, 'SHELL_OVERRIDE_INVALID', 'pageOverrides 必须是对象', file);
    } else {
      Object.entries(appShell.pageOverrides).forEach(([pageId, override]) => {
        if (!pageById.has(pageId)) {
          reportError(report, 'OVERRIDE_PAGE_MISSING', `pageOverrides 引用的页面「${pageId}」不存在`, file);
        }
        if (!isObject(override)) {
          reportError(report, 'SHELL_OVERRIDE_INVALID', `pageOverrides.${pageId} 必须是对象`, file);
          return;
        }
        if (override.headerTitle !== undefined && typeof override.headerTitle !== 'string') {
          reportError(report, 'SHELL_OVERRIDE_INVALID', `pageOverrides.${pageId}.headerTitle 必须是字符串`, file);
        }
        if (override.activeNavId !== undefined && !navIds.has(override.activeNavId)) {
          reportError(
            report,
            'OVERRIDE_NAV_MISSING',
            `pageOverrides.${pageId}.activeNavId「${override.activeNavId}」不存在于侧边栏`,
            file,
          );
        }
      });
    }
  }

  return { navIds, navPageIds, headerActionIds };
}

function validateBlock(block, trail, page, variant, report, seenIds) {
  const file = page.file;
  if (!isObject(block)) {
    reportError(report, 'BLOCK_INVALID', `${trail} 必须是对象`, file);
    return;
  }
  if (!isNonEmptyString(block.id)) {
    reportError(report, 'BLOCK_INVALID', `${trail} 缺少 id`, file);
  } else if (seenIds.has(block.id)) {
    reportError(report, 'BLOCK_ID_DUPLICATE', `页面 ${page.id} 的积木 id 重复：${block.id}`, file);
  } else {
    seenIds.add(block.id);
  }
  if (!BLOCK_TYPES.includes(block.type)) {
    reportError(report, 'BLOCK_TYPE_UNKNOWN', `${trail} 的 type「${String(block.type)}」不合法`, file);
    return;
  }
  if (!isObject(block.props)) {
    reportError(report, 'BLOCK_PROPS_INVALID', `${trail} 的 props 必须是对象`, file);
    return;
  }
  const p = block.props;
  const needArray = (key) => {
    if (!Array.isArray(p[key])) reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.${key} 必须是数组`, file);
  };
  const needString = (key, allowEmpty = false) => {
    if (typeof p[key] !== 'string' || (!allowEmpty && p[key].trim() === '')) {
      reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.${key} 必须是字符串`, file);
    }
  };
  switch (block.type) {
    case 'PageHeader':
      checkStringArray(report, p.breadcrumb, 'BLOCK_PROPS_INVALID', `${trail}.props.breadcrumb`, file);
      needString('title');
      needArray('actions');
      break;
    case 'KpiGroup':
      if (![2, 3, 4, 5, 6].includes(p.columns)) {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.columns 只能是 2–6`, file);
      }
      needArray('items');
      break;
    case 'Chart': {
      needString('title', true);
      if (p.unit !== undefined) needString('unit', true);
      if (!['bar', 'line'].includes(p.kind)) {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.kind 必须是 bar 或 line`, file);
      }
      needArray('points');
      const ids = new Set();
      asArray(p.points).forEach((point, index) => {
        if (!isObject(point) || !isNonEmptyString(point.id) || typeof point.label !== 'string' || !Number.isFinite(point.value) || ids.has(point.id)) {
          reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.points[${index}] 需要唯一 id、label 和有限数值`, file);
        } else ids.add(point.id);
      });
      break;
    }
    case 'ActionBar': {
      needArray('actions');
      const ids = new Set();
      asArray(p.actions).forEach((action, index) => {
        const label = `${trail}.props.actions[${index}]`;
        if (!isObject(action) || !isNonEmptyString(action.id) || !isNonEmptyString(action.label) || ids.has(action.id)) {
          reportError(report, 'BLOCK_PROPS_INVALID', `${label} 需要唯一 id 和按钮文案`, file);
          return;
        }
        ids.add(action.id);
        if (action.variant !== undefined && !['default', 'primary', 'danger'].includes(action.variant)) {
          reportError(report, 'BLOCK_PROPS_INVALID', `${label}.variant 不合法`, file);
        }
        const binding = action.binding;
        if (binding !== undefined && (!isObject(binding) || !INTERACTION_ACTIONS.includes(binding.action) ||
          (binding.payload !== undefined && !isObject(binding.payload)))) {
          reportError(report, 'BLOCK_PROPS_INVALID', `${label}.binding 需要有效 action 和对象 payload`, file);
        }
      });
      break;
    }
    case 'Notice':
      needString('title', true);
      if (p.description !== undefined) needString('description', true);
      if (!['info', 'success', 'warning', 'danger', 'empty'].includes(p.kind)) {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.kind 不合法`, file);
      }
      break;
    case 'StatusTabs':
      needArray('tabs');
      needString('activeTabId');
      break;
    case 'FilterBar':
      needArray('items');
      break;
    case 'DataTable':
      needArray('columns');
      needArray('rows');
      if (p.pageSize !== undefined && (typeof p.pageSize !== 'number' || p.pageSize <= 0)) {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.pageSize 必须是正数`, file);
      }
      break;
    case 'FormSection':
      if (![1, 2, 3].includes(p.columns)) {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.columns 只能是 1–3`, file);
      }
      needArray('fields');
      break;
    case 'GridContainer':
      if (!['two-col', 'three-col', 'left-wide', 'right-wide'].includes(p.layout)) {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.layout 不合法`, file);
      }
      if (block.children !== undefined && !Array.isArray(block.children)) {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.children 必须是数组`, file);
      }
      break;
    case 'FreeHtmlBlock':
      if (p.mode !== 'inline' && p.mode !== 'file') {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.mode 必须是 inline 或 file`, file);
      }
      if (p.mode === 'file' && !isNonEmptyString(p.filename)) {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.filename 不能为空`, file);
      }
      break;
    case 'modal-drawer':
      if (p.mode !== 'modal' && p.mode !== 'drawer') {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.mode 必须是 modal 或 drawer`, file);
      }
      needString('triggerLabel');
      needString('title');
      if (p.fields !== undefined) needArray('fields');
      break;
    case 'dropdown-select':
      needString('label');
      needArray('options');
      if (typeof p.multiple !== 'boolean') {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.multiple 必须是布尔值`, file);
      }
      if (typeof p.searchable !== 'boolean') {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.searchable 必须是布尔值`, file);
      }
      break;
    case 'tooltip-field':
      needString('label');
      needString('value', true);
      needString('popoverContent');
      if (p.trigger !== 'hover' && p.trigger !== 'click') {
        reportError(report, 'BLOCK_PROPS_INVALID', `${trail}.props.trigger 必须是 hover 或 click`, file);
      }
      break;
    case 'excel-action':
      needString('buttonText');
      needString('fileName');
      needArray('columns');
      needArray('sampleRows');
      break;
    default:
      break;
  }
  if (block.layout !== undefined) {
    if (!isObject(block.layout)) {
      reportError(report, 'BLOCK_LAYOUT_INVALID', `${trail}.layout 必须是对象`, file);
    } else {
      ['fillRemaining', 'responsive'].forEach((key) => {
        if (block.layout[key] !== undefined && typeof block.layout[key] !== 'boolean') {
          reportError(report, 'BLOCK_LAYOUT_INVALID', `${trail}.layout.${key} 必须是布尔值`, file);
        }
      });
      ['minHeight', 'colSpan'].forEach((key) => {
        if (block.layout[key] !== undefined && (typeof block.layout[key] !== 'number' || block.layout[key] < 0)) {
          reportError(report, 'BLOCK_LAYOUT_INVALID', `${trail}.layout.${key} 必须是非负数`, file);
        }
      });
    }
  }
  if (block.type !== 'GridContainer' && Array.isArray(block.children) && block.children.length > 0) {
    reportWarning(report, 'BLOCK_CHILDREN_UNEXPECTED', `${trail} 的 type=${block.type} 不消费 children，子积木不会渲染`, file);
  }
  if (block.type === 'GridContainer' && Array.isArray(block.children)) {
    block.children.forEach((child, index) => {
      validateBlock(child, `${trail}.children[${index}]`, page, variant, report, seenIds);
    });
  }
}

function validatePages(pages, report) {
  pages.forEach((page) => {
    const data = page.data;
    const file = page.file;
    if (!isNonEmptyString(data.id)) reportError(report, 'PAGE_INVALID', '页面 id 不能为空', file);
    if (!isNonEmptyString(data.title)) reportError(report, 'PAGE_INVALID', '页面 title 不能为空', file);
    if (!Array.isArray(data.variants) || data.variants.length === 0) {
      reportError(report, 'PAGE_VARIANTS_EMPTY', `页面 ${page.id} 至少需要一个 variants`, file);
      return;
    }
    if (!isNonEmptyString(data.activeVariantId)) {
      reportError(report, 'PAGE_ACTIVE_VARIANT_INVALID', `页面 ${page.id} 缺少 activeVariantId`, file);
    }
    const variantIds = new Set();
    data.variants.forEach((variant, index) => {
      if (!isObject(variant) || !isNonEmptyString(variant.id)) {
        reportError(report, 'PAGE_VARIANT_INVALID', `页面 ${page.id} variants[${index}] 需要 id`, file);
        return;
      }
      if (variantIds.has(variant.id)) {
        reportError(report, 'PAGE_VARIANT_DUPLICATE', `页面 ${page.id} 的 variant id 重复：${variant.id}`, file);
      }
      variantIds.add(variant.id);
      if (!Array.isArray(variant.blocks)) {
        reportError(report, 'PAGE_VARIANT_INVALID', `页面 ${page.id} 的 variant ${variant.id} blocks 必须是数组`, file);
      }
    });
    if (isNonEmptyString(data.activeVariantId) && !variantIds.has(data.activeVariantId)) {
      reportError(
        report,
        'PAGE_ACTIVE_VARIANT_MISSING',
        `页面 ${page.id} 的 activeVariantId「${data.activeVariantId}」不在 variants 中`,
        file,
      );
    }
    const seenIds = new Set();
    data.variants.forEach((variant) => {
      if (!isObject(variant) || !Array.isArray(variant.blocks)) return;
      variant.blocks.forEach((block, index) => {
        validateBlock(block, `variants[${variant.id}].blocks[${index}]`, page, variant, report, seenIds);
      });
    });
  });
}

function collectSiteTreeContext(siteTree, pages, pageById, report) {
  const nodesById = new Map();
  const nodes = [];
  const walk = (list, parent, context) => {
    if (!Array.isArray(list)) {
      reportError(report, 'SITE_TREE_INVALID', 'site-tree.nodes 必须是数组', 'site-tree.json');
      return;
    }
    list.forEach((node, index) => {
      const trail = parent ? `${parent.id}.children[${index}]` : `nodes[${index}]`;
      if (!isObject(node)) {
        reportError(report, 'SITE_NODE_INVALID', `${trail} 必须是对象`, 'site-tree.json');
        return;
      }
      if (!isNonEmptyString(node.id)) {
        reportError(report, 'SITE_NODE_INVALID', `${trail} 缺少 id`, 'site-tree.json');
      } else if (nodesById.has(node.id)) {
        reportError(report, 'SITE_NODE_ID_DUPLICATE', `site-tree 节点 id 重复：${node.id}`, 'site-tree.json');
      }
      if (!SITE_NODE_KINDS.includes(node.kind)) {
        reportError(report, 'SITE_NODE_KIND_INVALID', `${trail} 的 kind「${String(node.kind)}」不合法`, 'site-tree.json');
      }
      if (!isNonEmptyString(node.label)) {
        reportError(report, 'SITE_NODE_INVALID', `${trail} 缺少 label`, 'site-tree.json');
      }
      const nextContext = { ...context };
      if (node.kind === 'page' && isNonEmptyString(node.refId)) nextContext.pageId = node.refId;
      const record = { node, trail, context: nextContext, parent };
      nodes.push(record);
      if (isNonEmptyString(node.id) && !nodesById.has(node.id)) nodesById.set(node.id, node);
      if (node.children !== undefined) walk(node.children, node, nextContext);
    });
  };
  if (siteTree && Array.isArray(siteTree.nodes)) walk(siteTree.nodes, null, { pageId: null });
  else if (siteTree) reportError(report, 'SITE_TREE_INVALID', 'site-tree.nodes 必须是数组', 'site-tree.json');
  return { nodesById, nodes };
}

function validateSiteTree(siteTree, pages, pageById, navIds, headerActionIds, report) {
  if (!siteTree) return { nodesById: new Map(), stats: { siteNodeCount: 0, interactionCount: 0 } };
  const { nodesById, nodes } = collectSiteTreeContext(siteTree, pages, pageById, report);
  const pageTabs = new Map();
  const pageBlockIds = new Map();
  const pageActionIds = new Map();
  pages.forEach((page) => {
    const blocks = collectBlocks(page);
    pageTabs.set(page.id, new Set(collectTabs(page).map((tab) => tab.id)));
    pageBlockIds.set(page.id, new Set(blocks.map((block) => block.id)));
    const actions = blocks.flatMap((block) =>
      ['PageHeader', 'StatusTabs', 'ActionBar'].includes(block.type) && Array.isArray(block.props?.actions)
        ? block.props.actions : []);
    pageActionIds.set(page.id, new Set(actions.flatMap((action) =>
      isObject(action) ? [action.id, action.actionId].filter(isNonEmptyString) : [])));
  });

  nodes.forEach(({ node, context }) => {
    if (!isNonEmptyString(node.refId)) return;
    const pageId = context.pageId;
    if (node.kind === 'nav') {
      if (!navIds.has(node.refId)) {
        reportError(report, 'SITE_REF_NAV_MISSING', `节点 ${node.id} 的 refId「${node.refId}」不在侧边栏 nav 中`, 'site-tree.json');
      }
    } else if (node.kind === 'page') {
      if (!pageById.has(node.refId)) {
        reportError(report, 'SITE_REF_PAGE_MISSING', `节点 ${node.id} 的 refId「${node.refId}」不是有效页面`, 'site-tree.json');
      }
    } else if (node.kind === 'tab') {
      if (!pageId || !pageTabs.has(pageId)) {
        reportWarning(report, 'SITE_REF_CONTEXT_MISSING', `Tab 节点 ${node.id} 没有可解析的所属页面`, 'site-tree.json');
      } else if (!pageTabs.get(pageId).has(node.refId)) {
        reportWarning(
          report,
          'SITE_REF_TAB_MISSING',
          `Tab 节点 ${node.id} 的 refId「${node.refId}」未在页面 ${pageId} 的 StatusTabs 中找到`,
          'site-tree.json',
        );
      }
    } else if (node.kind === 'block' || node.kind === 'overlay') {
      if (!pageId || !pageBlockIds.has(pageId)) {
        if (!headerActionIds.has(node.refId)) {
          reportWarning(report, 'SITE_REF_CONTEXT_MISSING', `节点 ${node.id} 没有可解析的所属页面`, 'site-tree.json');
        }
      } else if (!pageBlockIds.get(pageId).has(node.refId)
        && !(node.kind === 'block' && pageActionIds.get(pageId).has(node.refId))) {
        reportWarning(
          report,
          'SITE_REF_BLOCK_MISSING',
          `${node.kind === 'overlay' ? '覆盖层' : '积木'}节点 ${node.id} 的 refId「${node.refId}」未在页面 ${pageId} 的积木中找到（编译时将生成占位覆盖层/跳过）`,
          'site-tree.json',
        );
      }
    }
  });

  const interactions = Array.isArray(siteTree.interactions) ? siteTree.interactions : [];
  if (siteTree.interactions !== undefined && !Array.isArray(siteTree.interactions)) {
    reportError(report, 'SITE_TREE_INVALID', 'site-tree.interactions 必须是数组', 'site-tree.json');
  }
  const ruleIds = new Set();
  interactions.forEach((rule, index) => {
    const label = `interactions[${index}]${isObject(rule) && rule.id ? `(${rule.id})` : ''}`;
    if (!isObject(rule)) {
      reportError(report, 'RULE_INVALID', `${label} 必须是对象`, 'site-tree.json');
      return;
    }
    if (!isNonEmptyString(rule.id)) reportError(report, 'RULE_INVALID', `${label} 缺少 id`, 'site-tree.json');
    else if (ruleIds.has(rule.id)) reportError(report, 'RULE_ID_DUPLICATE', `交互规则 id 重复：${rule.id}`, 'site-tree.json');
    else ruleIds.add(rule.id);
    if (!nodesById.has(rule.sourceNodeId)) {
      reportError(report, 'RULE_SOURCE_MISSING', `${label} 的 sourceNodeId「${String(rule.sourceNodeId)}」不存在`, 'site-tree.json');
    }
    if (!INTERACTION_TRIGGERS.includes(rule.trigger)) {
      reportError(report, 'RULE_TRIGGER_INVALID', `${label} 的 trigger「${String(rule.trigger)}」不合法`, 'site-tree.json');
    }
    if (!INTERACTION_ACTIONS.includes(rule.action)) {
      reportError(report, 'RULE_ACTION_INVALID', `${label} 的 action「${String(rule.action)}」不合法`, 'site-tree.json');
      return;
    }
    if (rule.targetNodeId !== undefined && !nodesById.has(rule.targetNodeId)) {
      reportError(report, 'RULE_TARGET_MISSING', `${label} 的 targetNodeId「${rule.targetNodeId}」不存在`, 'site-tree.json');
    }
    const targetNode = isNonEmptyString(rule.targetNodeId) ? nodesById.get(rule.targetNodeId) : null;
    const payload = isObject(rule.payload) ? rule.payload : {};
    const payloadPageId = payload.pageId || (targetNode && targetNode.kind === 'page' ? targetNode.refId : null);
    if (rule.action === 'navigate-page') {
      if (!isNonEmptyString(payloadPageId) || !pageById.has(payloadPageId)) {
        reportError(report, 'RULE_PAGE_MISSING', `${label} 的 navigate-page 缺少有效 pageId`, 'site-tree.json');
      }
      if (targetNode && targetNode.kind !== 'page') {
        reportWarning(report, 'RULE_TARGET_KIND', `${label} 的 targetNodeId 指向的不是 page 节点`, 'site-tree.json');
      }
    } else if (rule.action === 'switch-tab') {
      if (!isNonEmptyString(payloadPageId) || !pageById.has(payloadPageId)) {
        reportError(report, 'RULE_PAGE_MISSING', `${label} 的 switch-tab 缺少有效 pageId`, 'site-tree.json');
      }
      if (!isNonEmptyString(payload.tabId)) {
        reportError(report, 'RULE_TAB_MISSING', `${label} 的 switch-tab 缺少 payload.tabId`, 'site-tree.json');
      } else {
        const tabIds = pageTabs.get(payloadPageId);
        if (!tabIds || !tabIds.has(payload.tabId)) {
          reportWarning(report, 'RULE_TAB_MISSING', `${label} 的 tabId「${payload.tabId}」未在页面 ${payloadPageId} 中找到`, 'site-tree.json');
        }
      }
    } else if (rule.action === 'open-modal' || rule.action === 'open-drawer') {
      const blockId = payload.modalBlockId || payload.drawerBlockId || (targetNode && targetNode.refId);
      if (!isNonEmptyString(blockId)) {
        reportWarning(report, 'RULE_OVERLAY_UNRESOLVED', `${label} 未配置可解析的弹窗/抽屉积木 id`, 'site-tree.json');
      } else {
        const blockIds = pageBlockIds.get(payloadPageId);
        if (!blockIds || !blockIds.has(blockId)) {
          reportWarning(
            report,
            'OVERLAY_BLOCK_MISSING',
            `${label} 的目标覆盖层积木「${blockId}」未在页面 ${payloadPageId || '未知'} 的积木中找到（编译时按 site-tree 生成占位覆盖层）`,
            'site-tree.json',
          );
        }
      }
    } else if (rule.action === 'show-tooltip') {
      const blockId = payload.tooltipBlockId || (targetNode && targetNode.refId);
      if (!isNonEmptyString(blockId)) {
        reportWarning(report, 'RULE_TOOLTIP_UNRESOLVED', `${label} 未配置 tooltipBlockId`, 'site-tree.json');
      } else {
        const blockIds = pageBlockIds.get(payloadPageId);
        if (!blockIds || !blockIds.has(blockId)) {
          reportWarning(
            report,
            'TOOLTIP_BLOCK_MISSING',
            `${label} 的目标悬浮窗积木「${blockId}」未在页面 ${payloadPageId || '未知'} 中找到`,
            'site-tree.json',
          );
        }
      }
    } else if (rule.action === 'download-excel') {
      if (!isNonEmptyString(payload.fileName)) {
        reportWarning(report, 'RULE_EXCEL_FILE_NAME', `${label} 未配置 payload.fileName，将使用默认文件名`, 'site-tree.json');
      }
    }
  });

  return {
    nodesById,
    stats: { siteNodeCount: nodes.length, interactionCount: interactions.length },
  };
}

function validateExcelAssets(siteTree, root, report) {
  if (!siteTree || !Array.isArray(siteTree.interactions)) return;
  siteTree.interactions.forEach((rule) => {
    if (!isObject(rule) || rule.action !== 'download-excel' || !isObject(rule.payload)) return;
    const rel = rule.payload.templateAssetPath;
    if (!isNonEmptyString(rel)) return;
    const file = path.resolve(root, rel);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {
      reportWarning(report, 'EXCEL_ASSET_MISSING', `规则 ${rule.id} 的 Excel 模板不存在：${rel}`, 'site-tree.json');
    }
  });
  const pagesDir = path.join(root, 'pages');
  listPageFiles(pagesDir).forEach((file) => {
    try {
      const page = readJsonFile(file).data;
      walkBlocks(
        pageVariants(page).flatMap((variant) => (Array.isArray(variant.blocks) ? variant.blocks : [])),
        (block) => {
          if (block.type !== 'excel-action' || !isObject(block.props)) return;
          const rel = block.props.templateAssetPath;
          if (!isNonEmptyString(rel)) return;
          const target = path.resolve(root, rel);
          if (!target.startsWith(root + path.sep) || !fs.existsSync(target)) {
            reportWarning(report, 'EXCEL_ASSET_MISSING', `积木 ${block.id} 的 Excel 模板不存在：${rel}`, relativeTo(root, file));
          }
        },
      );
    } catch {
      // 页面 JSON 错误已由主流程报告
    }
  });
}

function validateExploration(project, id, report) {
  const file = `explorations/${id}.json`;
  let batch;
  try {
    batch = readJsonFile(path.join(project.root, file)).data;
  } catch (error) {
    if (!(error instanceof FkError)) throw error;
    reportError(report, error.code, error.message, file);
    return;
  }
  if (!isObject(batch) || batch.id !== id || !isNonEmptyString(batch.title) || typeof batch.prompt !== 'string' ||
      !isNonEmptyString(batch.createdAt) || !Array.isArray(batch.variants) || batch.variants.length === 0) {
    reportError(report, 'EXPLORATION_INVALID', '批次需要与文件名相同的 id、title、prompt、createdAt 和候选方案', file);
    return;
  }
  if (!project.pageById.has(batch.targetPageId)) {
    reportError(report, 'EXPLORATION_TARGET_MISSING', `找不到目标页面 ${String(batch.targetPageId)}`, file);
  }
  if (batch.targetSlotId !== undefined && !isNonEmptyString(batch.targetSlotId)) {
    reportError(report, 'EXPLORATION_INVALID', 'targetSlotId 需要非空字符串', file);
  }
  const seenVariants = new Set();
  const seenBlocks = new Set();
  batch.variants.forEach((variant, index) => {
    const trail = `variants[${index}]`;
    if (!isObject(variant) || !isNonEmptyString(variant.variantId) || !isNonEmptyString(variant.label) ||
        (variant.summary !== undefined && typeof variant.summary !== 'string') || !Array.isArray(variant.blocks) || seenVariants.has(variant.variantId)) {
      reportError(report, 'EXPLORATION_VARIANT_INVALID', `${trail} 需要唯一 variantId、label 和 blocks，summary 可选`, file);
      return;
    }
    seenVariants.add(variant.variantId);
    if (variant.blocks.length === 0) {
      reportError(report, 'EXPLORATION_VARIANT_EMPTY', `${trail} 还没有候选积木`, file);
    }
    variant.blocks.forEach((block, i) => validateBlock(block, `${trail}.blocks[${i}]`, { id, file }, variant, report, seenBlocks));
  });
}

export function validateProject(workspaceDir, options = {}) {
  const report = createReport();
  const project = loadProject(workspaceDir, report);
  const pageById = project.pageById;
  const shellInfo = validateShell(project.appShell, pageById, report);
  validatePages(project.pages, report);
  if (options.exploration) validateExploration(project, options.exploration, report);
  const siteInfo = validateSiteTree(
    project.siteTree,
    project.pages,
    pageById,
    shellInfo.navIds,
    shellInfo.headerActionIds,
    report,
  );
  validateExcelAssets(project.siteTree, project.root, report);

  let blockCount = 0;
  const blockTypeCounts = {};
  project.pages.forEach((page) => {
    const blocks = collectBlocks(page);
    blockCount += blocks.length;
    blocks.forEach((block) => {
      blockTypeCounts[block.type] = (blockTypeCounts[block.type] || 0) + 1;
    });
  });

  const stats = {
    pageCount: project.pages.length,
    variantCount: project.pages.reduce((sum, page) => sum + pageVariants(page).length, 0),
    blockCount,
    blockTypeCounts,
    ...siteInfo.stats,
    errorCount: report.errors.length,
    warningCount: report.warnings.length,
  };

  if (options.strict && report.warnings.length > 0) {
    report.errors.push(
      ...report.warnings.map((warning) => ({
        ...warning,
        level: 'error',
        message: `[--strict] ${warning.message}`,
      })),
    );
  }

  return {
    ...project,
    report,
    warnings: report.warnings,
    stats,
    ok: report.errors.length === 0,
    nodesById: siteInfo.nodesById,
  };
}

export function formatReport(report, stats, root) {
  const lines = [];
  lines.push(`pages ${stats.pageCount} · variants ${stats.variantCount} · blocks ${stats.blockCount} · site nodes ${stats.siteNodeCount} · interactions ${stats.interactionCount}`);
  report.errors.forEach((item) => lines.push(`ERROR ${item.code}${item.file ? ` [${item.file}]` : ''} ${item.message}`));
  report.warnings.forEach((item) => lines.push(`WARN  ${item.code}${item.file ? ` [${item.file}]` : ''} ${item.message}`));
  lines.push(report.errors.length === 0 ? `PASS 0 errors, ${report.warnings.length} warnings` : `FAIL ${report.errors.length} errors, ${report.warnings.length} warnings`);
  void root;
  return lines.join('\n');
}

export function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeAttr(value) {
  return escapeHtml(value).replace(/\n/g, '&#10;').replace(/\r/g, '&#13;');
}

export function formatNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return String(value ?? '');
  const fixed = Math.round(value * 100) / 100;
  const [intPart, decimalPart] = String(fixed).split('.');
  const sign = intPart.startsWith('-') ? '-' : '';
  const digits = sign ? intPart.slice(1) : intPart;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimalPart ? `${sign}${grouped}.${decimalPart}` : `${sign}${grouped}`;
}

export function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(columns, rows, statusMaps = {}) {
  const header = columns.map((column) => csvEscape(column.title || column.key || '')).join(',');
  const body = rows.map((row) => {
    const cells = isObject(row) && isObject(row.cells) ? row.cells : isObject(row) ? row : {};
    return columns
      .map((column) => {
        const raw = cells[column.key];
        const maps = statusMaps[column.key];
        if (Array.isArray(maps)) {
          const found = maps.find((option) => option && option.value === String(raw));
          if (found) return csvEscape(found.label);
        }
        return csvEscape(typeof raw === 'number' ? formatNumber(raw) : raw);
      })
      .join(',');
  });
  return [header, ...body].join('\r\n');
}

export function normalizeCsvFileName(fileName, fallback) {
  let name = isNonEmptyString(fileName) ? fileName.trim() : fallback || 'export.csv';
  if (/\.(xlsx|xls)$/i.test(name)) name = name.replace(/\.(xlsx|xls)$/i, '.csv');
  else if (!/\.csv$/i.test(name)) name = `${name}.csv`;
  return name;
}
