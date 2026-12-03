// fk-prototype-html · 单文件 HTML 渲染器（零外部依赖）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chartGeometry } from './chart.mjs';
import {
  asArray,
  collectTabs,
  createFallbackShell,
  escapeAttr,
  escapeHtml,
  formatNumber,
  getVariant,
  isNonEmptyString,
  isObject,
  normalizeCsvFileName,
  pageVariants,
  toCsv,
  walkBlocks,
} from './project.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUNTIME_DIR = path.resolve(__dirname, '../runtime');
const CSS_TEXT = fs.readFileSync(path.join(RUNTIME_DIR, 'styles.css'), 'utf8');
const RUNTIME_TEXT = fs.readFileSync(path.join(RUNTIME_DIR, 'runtime.js'), 'utf8');

const ICON_PATHS = {
  'chevron-down': '<path d="M4 6l4 4 4-4"/>',
  'chevron-right': '<path d="M6 4l4 4-4 4"/>',
  'chevron-left': '<path d="M10 4L6 8l4 4"/>',
  x: '<path d="M4 4l8 8M12 4l-8 8"/>',
  check: '<path d="M3.5 8.5l3 3 6-7"/>',
  search: '<circle cx="7" cy="7" r="4"/><path d="M10 10l3 3"/>',
  download: '<path d="M8 2v8M5 7l3 3 3-3M3 13h10"/>',
  upload: '<path d="M8 14V6M5 9l3-3 3 3M3 3h10"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2v3.4M8 5.2v.4"/>',
  warning: '<path d="M7.1 2.9a1 1 0 0 1 1.8 0l5.4 9.5a1 1 0 0 1-.9 1.5H2.6a1 1 0 0 1-.9-1.5Z"/><path d="M8 6v3m0 2.3v.2"/>',
  danger: '<circle cx="8" cy="8" r="6"/><path d="M8 5v3.8m0 2.4v.2"/>',
  file: '<path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/>',
  folder: '<path d="M2 4.5h4l1.2 1.5H14v7H2z"/>',
  'panel-left': '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M6 3v10"/>',
  'badge-check': '<circle cx="8" cy="8" r="5.6"/><path d="M5.6 8.2l1.6 1.6 3.2-3.6"/>',
  'shield-check': '<path d="M8 2l5 1.8v4.1c0 2.8-2 5.2-5 6.1-3-.9-5-3.3-5-6.1V3.8z"/><path d="M5.8 7.9l1.5 1.5 3-3.3"/>',
  'list-checks': '<path d="M2.5 4.5h1.2m2 0H14M2.5 8h1.2m2 0H14M2.5 11.5h1.2m2 0H14"/><path d="M4 4.5l.9.9 1.4-1.6M4 8l.9.9 1.4-1.6M4 11.5l.9.9 1.4-1.6"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  grid: '<rect x="2.5" y="2.5" width="4" height="4"/><rect x="9.5" y="2.5" width="4" height="4"/><rect x="2.5" y="9.5" width="4" height="4"/><rect x="9.5" y="9.5" width="4" height="4"/>',
};

function icon(name, size) {
  const body = ICON_PATHS[name] || ICON_PATHS.grid;
  const px = size || 16;
  return (
    '<svg width="' +
    px +
    '" height="' +
    px +
    '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    body +
    '</svg>'
  );
}

function esc(value) {
  return escapeHtml(value);
}

function attr(value) {
  return escapeAttr(value);
}

function typeClass(type) {
  return String(type).replace(/[A-Z]/g, (char) => '-' + char.toLowerCase());
}

function toneClass(tone, prefix) {
  return `${prefix || 'fk-tone'}-${tone || 'default'}`;
}

function isBlank(value) {
  return value === null || value === undefined || value === '';
}

function displayText(value) {
  if (isBlank(value)) return '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}

function displayNumber(value) {
  if (isBlank(value)) return '—';
  return typeof value === 'number' ? formatNumber(value) : String(value);
}

function displayCell(value, column) {
  if (column.type === 'number') return displayNumber(value);
  if (column.type === 'status') {
    const option = asArray(column.statusMap).find((item) => item && item.value === String(value));
    return option ? option.label : displayText(value);
  }
  return displayText(value);
}

function isDangerAction(label) {
  return /删除|停权|取消|驳回/.test(label);
}

function asText(value) {
  return value === null || value === undefined ? '' : String(value);
}

function safeJsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function resolveWorkspaceFile(root, relPath, warnings) {
  if (!isNonEmptyString(relPath)) return null;
  const target = path.resolve(root, relPath);
  if (!target.startsWith(root + path.sep)) {
    warnings.push({ code: 'ASSET_OUTSIDE_WORKSPACE', message: `资源路径越出工作区：${relPath}` });
    return null;
  }
  if (!fs.existsSync(target)) {
    warnings.push({ code: 'ASSET_NOT_FOUND', message: `资源不存在：${relPath}` });
    return null;
  }
  try {
    return fs.readFileSync(target, 'utf8').replace(/^\uFEFF/, '');
  } catch (error) {
    warnings.push({ code: 'ASSET_READ_ERROR', message: `无法读取资源：${relPath}` });
    return null;
  }
}

function statusMapsForColumns(columns) {
  const maps = {};
  asArray(columns).forEach((column) => {
    if (column && Array.isArray(column.statusMap)) maps[column.key] = column.statusMap;
  });
  return maps;
}

function csvForTable(block) {
  if (!block || !isObject(block.props)) return '';
  const columns = asArray(block.props.columns).filter((column) => column && column.type !== 'action');
  return toCsv(
    columns.map((column) => ({ key: column.key, title: column.title })),
    asArray(block.props.rows),
    statusMapsForColumns(columns),
  );
}

function csvForExcelBlock(block) {
  const props = block.props || {};
  return toCsv(asArray(props.columns), asArray(props.sampleRows), statusMapsForColumns(asArray(props.columns)));
}

function primaryTableFor(variant, referencedIds) {
  const tables = [];
  walkBlocks(variant ? variant.blocks : [], (block) => {
    if (block.type === 'DataTable') tables.push(block);
  });
  const withColumns = tables.filter((block) => asArray(block.props && block.props.columns).length > 0);
  const referenced = withColumns.find((block) => referencedIds.has(block.id));
  return referenced || withColumns[0] || tables[0] || null;
}

function statusIndexFor(pageInfo) {
  const entries = [];
  walkBlocks(pageInfo.variant ? pageInfo.variant.blocks : [], (block) => {
    if (block.type !== 'DataTable' || !isObject(block.props)) return;
    asArray(block.props.columns).forEach((column) => {
      if (column && column.type === 'status') {
        asArray(column.statusMap).forEach((option) => {
          if (option && isNonEmptyString(option.value)) entries.push(option);
        });
      }
    });
  });
  return entries;
}

function tabStatusValue(tab, statusEntries) {
  const label = asText(tab.label);
  if (/全部|所有/.test(label)) return '';
  const id = asText(tab.id);
  const suffix = id.indexOf('-') >= 0 ? id.slice(id.lastIndexOf('-') + 1) : id;
  if (statusEntries.some((option) => option.value === suffix)) return suffix;
  const byLabel = statusEntries.find((option) => {
    const optionLabel = asText(option.label);
    return optionLabel && (label.indexOf(optionLabel) >= 0 || optionLabel.indexOf(label) >= 0);
  });
  return byLabel ? byLabel.value : '';
}

function treeNodesUnder(pageNode) {
  const nodes = [];
  const walk = (list) => {
    asArray(list).forEach((node) => {
      if (!isObject(node)) return;
      nodes.push(node);
      walk(node.children);
    });
  };
  if (pageNode) walk(pageNode.children);
  return nodes;
}

function buildContext(result, options) {
  const pages = result.pages || [];
  const shell = result.appShell || createFallbackShell(result.project, pages);
  const overrides = isObject(shell.pageOverrides) ? shell.pageOverrides : {};
  const warnings = [];
  const warn = (code, message) => warnings.push({ code, message });

  const nodesById = new Map();
  const parentById = new Map();
  const pageNodeByPageId = new Map();
  const walkSite = (nodes, parent, currentPageId) => {
    asArray(nodes).forEach((node) => {
      if (!isObject(node) || !isNonEmptyString(node.id)) return;
      nodesById.set(node.id, node);
      parentById.set(node.id, parent);
      let pageId = currentPageId;
      if (node.kind === 'page' && isNonEmptyString(node.refId)) {
        pageId = node.refId;
        if (!pageNodeByPageId.has(pageId)) pageNodeByPageId.set(pageId, node);
      }
      walkSite(node.children, node, pageId);
    });
  };
  walkSite(result.siteTree && result.siteTree.nodes, null, null);

  const pageInfos = [];
  pages.forEach((pageRecord) => {
    const data = pageRecord.data;
    const variant = getVariant(pageRecord, options.variantId) || pageVariants(pageRecord)[0] || null;
    const blocks = [];
    walkBlocks(variant ? variant.blocks : [], (block) => blocks.push(block));
    const blockById = new Map(blocks.map((block) => [block.id, block]));
    const pageNode = pageNodeByPageId.get(pageRecord.id) || null;
    const subtree = treeNodesUnder(pageNode);
    const referencedIds = new Set(subtree.map((node) => node.refId).filter((value) => isNonEmptyString(value)));
    const primaryTable = primaryTableFor(variant, referencedIds);
    const pageInfo = {
      id: pageRecord.id,
      record: pageRecord,
      data,
      title: data.title || pageRecord.title || pageRecord.id,
      variant,
      blocks,
      blockById,
      pageNode,
      subtree,
      referencedIds,
      primaryTable,
      primaryTableKey: primaryTable ? `${pageRecord.id}::${primaryTable.id}` : '',
      statusEntries: [],
      rules: [],
      syntheticOverlays: [],
      overlayChunks: [],
    };
    pageInfo.statusEntries = statusIndexFor(pageInfo);
    pageInfos.push(pageInfo);
  });
  const pageInfoById = new Map(pageInfos.map((pageInfo) => [pageInfo.id, pageInfo]));

  function pageIdOfNode(nodeId) {
    let current = nodesById.get(nodeId);
    while (current) {
      if (current.kind === 'page' && isNonEmptyString(current.refId)) return current.refId;
      current = parentById.get(current.id);
    }
    return '';
  }

  function nodeBelongsToPage(nodeId, pageInfo) {
    if (!pageInfo.pageNode) return false;
    let current = nodesById.get(nodeId);
    while (current) {
      if (current.id === pageInfo.pageNode.id) return true;
      current = parentById.get(current.id);
    }
    return false;
  }

  const embeddedRules = [];
  const embeddedRuleById = new Map();
  const actionBarBindings = new Map();
  const overlayKeys = new Set();
  const excelFiles = {};

  function ensureRule(rule, fallbackPageId) {
    if (!isObject(rule) || !isNonEmptyString(rule.id)) return null;
    if (embeddedRuleById.has(rule.id)) return embeddedRuleById.get(rule.id);
    const payload = isObject(rule.payload) ? rule.payload : {};
    const targetNode = nodesById.get(rule.targetNodeId);
    const targetBlockId =
      payload.modalBlockId ||
      payload.drawerBlockId ||
      payload.tooltipBlockId ||
      (targetNode && (targetNode.kind === 'block' || targetNode.kind === 'overlay') ? targetNode.refId : '') ||
      '';
    const rulePageId = payload.pageId || pageIdOfNode(rule.sourceNodeId) || fallbackPageId || '';
    const clone = {
      ...rule,
      payload,
      pageId: rulePageId,
      targetBlockId,
      targetLabel: targetNode ? targetNode.label || '' : '',
    };
    if (rule.action === 'open-modal' || rule.action === 'open-drawer') {
      clone.overlayKey = rulePageId ? `${rulePageId}::${targetBlockId || 'rule-' + rule.id}` : '';
      if (clone.overlayKey) overlayKeys.add(clone.overlayKey);
    }
    if (rule.action === 'show-tooltip') clone.tooltipKey = targetBlockId;
    if (rule.action === 'download-excel') clone.excelKey = rule.id;
    embeddedRules.push(clone);
    embeddedRuleById.set(rule.id, clone);
    return clone;
  }

  const allRules = asArray(result.siteTree && result.siteTree.interactions);
  allRules.forEach((rule) => ensureRule(rule, ''));

  let bindingCount = 0;
  for (const pageInfo of pageInfos) {
    for (const block of pageInfo.blocks) {
      if (block.type !== 'ActionBar' || block.hidden) continue;
      for (const action of asArray(block.props?.actions)) {
        const binding = action.binding;
        if (!binding) continue;
        let id;
        do id = `fk-button-${++bindingCount}`;
        while (embeddedRuleById.has(id));
        const payload = { ...binding.payload };
        if (binding.action !== 'navigate-page') payload.pageId = pageInfo.id;
        if (binding.action === 'show-toast') payload.message ||= `已点击「${action.label}」`;
        ensureRule({ id, trigger: 'click', action: binding.action, payload }, pageInfo.id);
        actionBarBindings.set(action, id);
      }
    }
  }

  pageInfos.forEach((pageInfo) => {
    pageInfo.rules = embeddedRules.filter((rule) => {
      if (rule.pageId === pageInfo.id) return true;
      return nodeBelongsToPage(rule.sourceNodeId, pageInfo);
    });
  });

  function ruleAppliesToPage(rule, pageInfo) {
    return rule.pageId === pageInfo.id || nodeBelongsToPage(rule.sourceNodeId, pageInfo);
  }

  function rulesForBlock(pageInfo, blockId) {
    return pageInfo.rules.filter((rule) => {
      const sourceNode = nodesById.get(rule.sourceNodeId);
      return sourceNode && sourceNode.refId === blockId;
    });
  }

  function rulesForAction(pageInfo, action) {
    return pageInfo.rules.filter((rule) => {
      const sourceNode = nodesById.get(rule.sourceNodeId);
      if (!sourceNode) return false;
      return sourceNode.refId === action.id || (isNonEmptyString(action.actionId) && sourceNode.refId === action.actionId);
    });
  }

  function heuristicRules(pageInfo, action) {
    const label = asText(action.label);
    if (/导出/.test(label)) {
      return pageInfo.rules.filter((rule) => rule.action === 'download-excel').slice(0, 1);
    }
    if (/导入/.test(label)) {
      return pageInfo.rules
        .filter((rule) => rule.action === 'open-modal' && /导入/.test(asText(rule.targetLabel)))
        .slice(0, 1);
    }
    return [];
  }

  function actionRuleIds(pageInfo, action, allowHeuristic) {
    const explicit = rulesForAction(pageInfo, action);
    const selected = explicit.length > 0 ? explicit : allowHeuristic ? heuristicRules(pageInfo, action) : [];
    return selected.map((rule) => rule.id);
  }

  function headerActionRules(action) {
    return pageInfos
      .flatMap((pageInfo) => rulesForAction(pageInfo, action))
      .filter((rule, index, list) => list.findIndex((item) => item.id === rule.id) === index);
  }

  function tabRuleIds(pageInfo, tab) {
    return pageInfo.rules
      .filter((rule) => {
        const sourceNode = nodesById.get(rule.sourceNodeId);
        if (sourceNode && sourceNode.refId === tab.id) return true;
        return (
          rule.action === 'switch-tab' &&
          isObject(rule.payload) &&
          rule.payload.tabId === tab.id &&
          (!rule.payload.pageId || rule.payload.pageId === pageInfo.id)
        );
      })
      .map((rule) => rule.id);
  }

  function tableActionRuleIds(pageInfo, blockId, actionLabel) {
    return pageInfo.rules
      .filter((rule) => {
        const sourceNode = nodesById.get(rule.sourceNodeId);
        if (!sourceNode || sourceNode.refId !== blockId) return false;
        if (!['open-modal', 'open-drawer', 'show-tooltip', 'download-excel'].includes(rule.action)) return false;
        const note = rule.payload && rule.payload.note ? String(rule.payload.note) : '';
        const quoted = [];
        note.replace(/「([^」]+)」/g, (match, value) => {
          quoted.push(value);
          return match;
        });
        if (quoted.length > 0) {
          return quoted.some((value) => actionLabel.indexOf(value) >= 0 || value.indexOf(actionLabel) >= 0);
        }
        return true;
      })
      .map((rule) => rule.id);
  }

  function excelFileName(payload, fallback) {
    return normalizeCsvFileName(payload && payload.fileName, fallback);
  }

  function buildDownloadExcel(rule) {
    const pageInfo = pageInfoById.get(rule.pageId) || pageInfos[0];
    if (!pageInfo) return;
    const payload = rule.payload || {};
    const target = pageInfo.blockById.get(payload.excelBlockId);
    const excelBlock = target?.type === 'excel-action' ? target : null;
    let content = '';
    const templatePath = payload.templateAssetPath || excelBlock?.props?.templateAssetPath;
    if (isNonEmptyString(templatePath)) {
      content = resolveWorkspaceFile(result.root, templatePath, warnings) || '';
    }
    if (!content && excelBlock) content = csvForExcelBlock(excelBlock);
    if (!content && pageInfo.primaryTable) content = csvForTable(pageInfo.primaryTable);
    if (!content) warn('EXCEL_FALLBACK_EMPTY', `规则 ${rule.id} 没有可用的 Excel 模板或表格数据`);
    excelFiles[rule.id] = {
      fileName: excelFileName(payload, excelBlock?.props?.fileName || `${pageInfo.title || pageInfo.id}-导出.csv`),
      content,
    };
  }

  embeddedRules.forEach((rule) => {
    if (rule.action === 'download-excel') buildDownloadExcel(rule);
  });

  pageInfos.forEach((pageInfo) => {
    pageInfo.blocks.forEach((block) => {
      if (block.type !== 'excel-action' || !isObject(block.props)) return;
      const key = `${pageInfo.id}::${block.id}`;
      let content = '';
      if (isNonEmptyString(block.props.templateAssetPath)) {
        content = resolveWorkspaceFile(result.root, block.props.templateAssetPath, warnings) || '';
      }
      if (!content) content = csvForExcelBlock(block);
      excelFiles[key] = {
        fileName: normalizeCsvFileName(block.props.fileName, `${pageInfo.id}-${block.id}.csv`),
        content,
      };
    });
  });

  pageInfos.forEach((pageInfo) => {
    const seen = new Set();
    pageInfo.rules.forEach((rule) => {
      if (rule.action !== 'open-modal' && rule.action !== 'open-drawer') return;
      if (!rule.overlayKey || seen.has(rule.overlayKey)) return;
      if (rule.targetBlockId && pageInfo.blockById.has(rule.targetBlockId)) return;
      seen.add(rule.overlayKey);
      const kind = rule.action === 'open-modal' ? 'modal' : 'drawer';
      const titleNode = nodesById.get(rule.targetNodeId);
      const rawTitle = (titleNode && titleNode.label) || (rule.targetLabel || '') || (kind === 'modal' ? '弹窗' : '抽屉');
      const overlay = {
        key: rule.overlayKey,
        kind,
        title: String(rawTitle).replace(/弹窗|抽屉/g, '').trim() || (kind === 'modal' ? '弹窗' : '详情'),
        note: rule.payload && rule.payload.note ? String(rule.payload.note) : '',
        rule,
        excelKey: '',
      };
      const templatePath = rule.payload && rule.payload.templateAssetPath;
      if (isNonEmptyString(templatePath)) {
        const content = resolveWorkspaceFile(result.root, templatePath, warnings);
        if (content) {
          const key = `overlay::${rule.id}`;
          excelFiles[key] = {
            fileName: excelFileName(rule.payload, path.basename(templatePath).replace(/\.(xlsx|xls)$/i, '.csv')),
            content,
          };
          overlay.excelKey = key;
        }
      }
      pageInfo.syntheticOverlays.push(overlay);
      warn(
        'SYNTHETIC_OVERLAY',
        `页面 ${pageInfo.id} 的「${overlay.title}」未在 blocks 中找到对应 ${
          kind === 'modal' ? '弹窗' : '抽屉'
        }，已按 site-tree 生成占位${kind === 'modal' ? '弹窗' : '抽屉'}`,
      );
    });
  });

  const downloadRules = embeddedRules.filter((rule) => rule.action === 'download-excel');
  const importRules = embeddedRules.filter(
    (rule) => rule.action === 'open-modal' && /导入/.test(asText(rule.targetLabel)),
  );

  return {
    root: result.root,
    project: result.project,
    shell,
    overrides,
    pages,
    pageInfos,
    pageInfoById,
    nodesById,
    embeddedRules,
    downloadRules,
    importRules,
    excelFiles,
    overlayChunks: [],
    warnings,
    warn,
    options: options || {},
    actionBarBindings,
    referencedOverlayKeys: overlayKeys,
    renderedOverlayKeys: new Set(),
    functions: {
      pageIdOfNode,
      rulesForBlock,
      rulesForAction,
      actionRuleIds,
      headerActionRules,
      tabRuleIds,
      tableActionRuleIds,
    },
  };
}

/* ---------- 壳层 ---------- */
function activeNavFor(pageInfo, ctx) {
  const override = ctx.overrides[pageInfo.id] || {};
  if (isNonEmptyString(override.activeNavId)) return override.activeNavId;
  let found = '';
  const walk = (items) => {
    asArray(items).forEach((item) => {
      if (found || !isObject(item)) return;
      if (item.pageId === pageInfo.id) found = item.id;
      else walk(item.children);
    });
  };
  walk(ctx.shell.sidebar && ctx.shell.sidebar.items);
  return found;
}

function headerTitleFor(pageInfo, ctx) {
  const override = ctx.overrides[pageInfo.id] || {};
  if (ctx.shell.header && ctx.shell.header.allowPageOverride && isNonEmptyString(override.headerTitle)) {
    return override.headerTitle;
  }
  return (ctx.shell.header && ctx.shell.header.title) || (ctx.project && ctx.project.name) || pageInfo.title;
}

function renderNavItem(item, ctx, firstPageInfo, depth) {
  const children = asArray(item.children);
  const hasChildren = children.length > 0;
  const activeNav = firstPageInfo ? activeNavFor(firstPageInfo, ctx) : '';
  const className = ['fk-nav-item'];
  if (item.id === activeNav) className.push('is-active');
  if (hasChildren) className.push('is-open');
  const attrs = [
    'type="button"',
    `class="${className.join(' ')}"`,
    `data-nav-id="${attr(item.id)}"`,
    `data-page-id="${attr(item.pageId || '')}"`,
    `title="${attr(item.label || '')}"`,
  ];
  if (hasChildren) attrs.push('data-has-children="true"');
  const iconName = isNonEmptyString(item.icon) ? item.icon : depth > 0 ? 'chevron-right' : 'folder';
  return (
    '<div class="fk-nav-group">' +
    `<button ${attrs.join(' ')}>` +
    `<span class="fk-nav-icon">${icon(iconName, 18)}</span>` +
    `<span class="fk-nav-label">${esc(item.label || item.id)}</span>` +
    (isNonEmptyString(item.badge) ? `<span class="fk-nav-badge">${esc(item.badge)}</span>` : '') +
    (hasChildren ? `<span class="fk-nav-caret">${icon('chevron-down', 14)}</span>` : '') +
    '</button>' +
    (hasChildren
      ? `<div class="fk-nav-children">${children.map((child) => renderNavItem(child, ctx, firstPageInfo, depth + 1)).join('')}</div>`
      : '') +
    '</div>'
  );
}

function renderHeader(ctx, firstPageInfo) {
  const header = ctx.shell.header;
  if (!header || header.visible === false) return '';
  const sidebar = ctx.shell.sidebar;
  const canToggle = sidebar && sidebar.visible !== false && sidebar.collapsible !== false;
  const actions = asArray(header.actions).map((action) => {
    const ruleIds = ctx.functions.headerActionRules(action).map((rule) => rule.id);
    return renderActionButton(action, {
      variant: 'default',
      ghost: true,
      small: true,
      ruleIds,
      actionLabel: action.label,
    });
  });
  const title = headerTitleFor(firstPageInfo, ctx);
  return (
    '<header class="fk-header">' +
    (canToggle
      ? `<button type="button" class="fk-icon-btn fk-collapse-btn" id="fk-nav-toggle" aria-label="折叠侧边栏" title="折叠/展开侧边栏">${icon(
          'panel-left',
          18,
        )}</button>`
      : '') +
    '<div class="fk-brand">' +
    `<span class="fk-logo">${icon('grid', 17)}</span>` +
    `<h1 class="fk-header-title" id="fk-header-title">${esc(title)}</h1>` +
    '</div>' +
    `<div class="fk-header-actions">${actions.join('')}</div>` +
    '</header>'
  );
}

function renderSidebar(ctx, firstPageInfo) {
  const sidebar = ctx.shell.sidebar;
  if (!sidebar || sidebar.visible === false) return '';
  const items = asArray(sidebar.items);
  return (
    '<aside class="fk-sidebar" id="fk-sidebar">' +
    `<div class="fk-sidebar-caption">${esc((ctx.project && ctx.project.name) || '原型导航')}</div>` +
    `<nav class="fk-nav" aria-label="原型导航">${items
      .map((item) => renderNavItem(item, ctx, firstPageInfo, 0))
      .join('')}</nav>` +
    '</aside>'
  );
}

/* ---------- 通用按钮 / 表单 ---------- */
function renderActionButton(action, options) {
  const opts = options || {};
  const variant = action.variant || opts.variant || 'default';
  const classNames = ['fk-btn'];
  if (variant === 'primary') classNames.push('fk-btn--primary');
  else if (variant === 'danger') classNames.push('fk-btn--danger');
  else if (opts.ghost) classNames.push('fk-btn--ghost');
  if (opts.small || opts.ghost) classNames.push('fk-btn--sm');
  const attrs = [`type="button"`, `class="${classNames.join(' ')}"`, `data-action-label="${attr(action.label || '')}"`];
  if (Array.isArray(opts.ruleIds) && opts.ruleIds.length > 0) {
    attrs.push(`data-rule-ids="${attr(opts.ruleIds.join(' '))}"`, 'data-rule-trigger="click"');
  }
  if (isNonEmptyString(action.id)) attrs.push(`data-action-id="${attr(action.id)}"`);
  return `<button ${attrs.join(' ')}>${esc(action.label || '操作')}</button>`;
}

function renderFormFields(fields, columns, options) {
  const opts = options || {};
  const cols = Math.max(1, Number(columns) || 1);
  const html = asArray(fields)
    .map((field) => {
      if (!isObject(field)) return '';
      const span = Math.min(Math.max(Number(field.span) || 1, 1), cols);
      const value = field.value;
      const rawValue = value === null || value === undefined ? '' : String(value);
      const required = field.required ? '<span class="fk-required">*</span>' : '';
      let control = '';
      if (field.controlType === 'textarea') {
        control = `<textarea class="fk-textarea" rows="3" placeholder="${attr(
          field.placeholder || '',
        )}" data-form-field="${attr(field.id || '')}">${esc(rawValue)}</textarea>`;
      } else if (field.controlType === 'select') {
        const optionsHtml = asArray(field.options)
          .map(
            (option) =>
              `<option value="${attr(option.value)}"${String(option.value) === rawValue ? ' selected' : ''}>${esc(
                option.label,
              )}</option>`,
          )
          .join('');
        control =
          `<select class="fk-select" data-form-field="${attr(field.id || '')}">` +
          `<option value="">${esc(field.placeholder || '请选择')}</option>` +
          optionsHtml +
          '</select>';
      } else if (field.controlType === 'radioCards') {
        const optionsHtml = asArray(field.options)
          .map((option) => {
            const active = String(option.value) === rawValue;
            return `<button type="button" class="fk-radio-card${active ? ' is-active' : ''}" data-radio-choice data-value="${attr(
              option.value,
            )}">${esc(option.label)}</button>`;
          })
          .join('');
        control = `<span class="fk-radio-group" data-radio-group>${optionsHtml}</span>`;
      } else if (field.controlType === 'switch') {
        const on = value === true;
        control = `<button type="button" class="fk-switch${on ? ' is-on' : ''}" role="switch" aria-checked="${
          on ? 'true' : 'false'
        }" data-switch></button>`;
      } else {
        const inputType =
          field.controlType === 'date' ? 'date' : field.controlType === 'number' ? 'number' : 'text';
        control = `<input class="fk-input" type="${inputType}" value="${attr(rawValue)}" placeholder="${attr(
          field.placeholder || '',
        )}" data-form-field="${attr(field.id || '')}" />`;
      }
      return (
        `<div class="fk-field" style="grid-column: span ${span}">` +
        `<div class="fk-field-label"><span>${esc(field.label || '')}</span>${required}</div>` +
        `<div class="fk-field-control">${control}</div>` +
        (field.hint ? `<div class="fk-field-hint">${esc(field.hint)}</div>` : '') +
        '</div>'
      );
    })
    .join('');
  return `<div class="fk-form-grid" style="--form-cols:${cols};${opts.noPadding ? 'padding:0;' : ''}">${html}</div>`;
}

/* ---------- 各积木 ---------- */
function renderPageHeader(block, pageInfo, ctx) {
  const props = block.props || {};
  const breadcrumb = asArray(props.breadcrumb);
  const actions = asArray(props.actions).map((action) =>
    renderActionButton(action, {
      variant: action.variant || 'default',
      ruleIds: ctx.functions.actionRuleIds(pageInfo, action, true),
    }),
  );
  const crumbs = breadcrumb
    .map((crumb, index) => {
      const current = index === breadcrumb.length - 1;
      return (
        (index > 0 ? `<span class="fk-breadcrumb-sep">${icon('chevron-right', 12)}</span>` : '') +
        `<span class="${current ? 'fk-breadcrumb-current' : ''}">${esc(crumb)}</span>`
      );
    })
    .join('');
  return (
    '<section class="fk-card fk-page-header">' +
    (breadcrumb.length > 0 ? `<nav class="fk-breadcrumb" aria-label="面包屑">${crumbs}</nav>` : '') +
    '<div class="fk-ph-row">' +
    `<div class="fk-ph-main"><h2 class="fk-ph-title">${esc(props.title || '')}</h2>` +
    (isNonEmptyString(props.description) ? `<p class="fk-ph-desc">${esc(props.description)}</p>` : '') +
    '</div>' +
    (actions.length > 0 ? `<div class="fk-ph-actions">${actions.join('')}</div>` : '') +
    '</div></section>'
  );
}

function renderKpiGroup(block) {
  const props = block.props || {};
  const columns = Number(props.columns) || 4;
  const items = asArray(props.items)
    .map((item) => {
      if (!isObject(item)) return '';
      const valueTone = item.tone || 'default';
      const deltaTone = item.deltaTone || 'default';
      return (
        '<div class="fk-kpi">' +
        `<div class="fk-kpi-label">${esc(item.label || '')}</div>` +
        '<div class="fk-kpi-value-row">' +
        `<span class="fk-kpi-value ${toneClass(valueTone)}">${esc(item.value || '')}</span>` +
        (isNonEmptyString(item.unit) ? `<span class="fk-kpi-unit">${esc(item.unit)}</span>` : '') +
        '</div>' +
        (isNonEmptyString(item.delta)
          ? `<div class="fk-kpi-delta ${toneClass(deltaTone)}">${esc(item.delta)}</div>`
          : '') +
        '</div>'
      );
    })
    .join('');
  return `<section class="fk-kpi-grid" style="--kpi-cols:${columns}">${items}</section>`;
}

function renderChart(block) {
  const { kind, title, unit, points } = block.props;
  const { width, height, zero, bars, markers } = chartGeometry(points);
  const shapes = kind === 'bar'
    ? bars.map((bar) => `<rect x="${bar.x}" y="${bar.y}" width="${bar.width}" height="${bar.height}" rx="3"/>`).join('')
    : `<polyline points="${markers.map(({ x, y }) => `${x},${y}`).join(' ')}"/>` + markers.map(({ x, y }) =>
        `<line class="fk-chart-marker" x1="${x}" x2="${x}" y1="${y - 0.1}" y2="${y + 0.1}"/>`).join('');
  const labels = points.map(({ label, value }) => `<li><strong>${esc(value)}</strong>${esc(label)}</li>`).join('');
  return `<figure class="fk-card fk-chart"><figcaption>${esc(title)}${unit ? `<span>单位：${esc(unit)}</span>` : ''}</figcaption>` +
    (points.length > 0
      ? `<div class="fk-chart-scroll"><div style="min-width:${points.length * 62}px">` +
        `<svg aria-hidden="true" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">` +
        `<line class="fk-chart-zero" x1="0" x2="${width}" y1="${zero}" y2="${zero}"/>${shapes}</svg>` +
        `<ul style="grid-template-columns:repeat(${points.length},minmax(0,1fr))">${labels}</ul></div></div>`
      : '<p class="fk-chart-empty">暂无图表数据</p>') + '</figure>';
}

function renderActionBar(block, pageInfo, ctx) {
  const actions = block.props.actions.map((action) => {
    const direct = ctx.actionBarBindings.get(action);
    const candidates = direct ? [direct] : ctx.functions.actionRuleIds(pageInfo, action, false);
    if (candidates.length === 0) {
      const rule = ctx.functions.rulesForBlock(pageInfo, block.id).find(({ trigger, payload }) =>
        trigger === 'click' && !payload.sourceValue && (!payload.sourceActionId ||
          [action.id, action.actionId, action.label].includes(payload.sourceActionId)));
      if (rule) candidates.push(rule.id);
    }
    return renderActionButton(action, { ruleIds: candidates });
  }).join('');
  return `<div class="fk-card fk-action-bar" role="group" aria-label="操作按钮组">${actions}</div>`;
}

function renderNotice(block) {
  const { kind, title, description } = block.props;
  const icons = { empty: 'folder', success: 'badge-check' };
  const iconName = icons[kind] ?? kind;
  return `<div class="fk-notice fk-notice--${kind}">${icon(iconName, 20)}<div><strong>${esc(title)}</strong>` +
    (description ? `<p>${esc(description)}</p>` : '') + '</div></div>';
}

function renderStatusTabs(block, pageInfo, ctx) {
  const props = block.props || {};
  const activeTabId = props.activeTabId;
  const tabs = asArray(props.tabs);
  const filterTable = pageInfo.primaryTableKey || '';
  const tabsHtml = tabs
    .map((tab) => {
      if (!isObject(tab)) return '';
      const active = tab.id === activeTabId;
      const statusValue = tabStatusValue(tab, pageInfo.statusEntries);
      const ruleIds = ctx.functions.tabRuleIds(pageInfo, tab);
      const ruleAttrs = ruleIds.length > 0 ? ` data-rule-ids="${attr(ruleIds.join(' '))}"` : '';
      return (
        `<button type="button" role="tab" class="fk-tab${active ? ' is-active' : ''}" aria-selected="${
          active ? 'true' : 'false'
        }" data-tab-id="${attr(tab.id)}" data-status-value="${attr(statusValue)}"${ruleAttrs}>` +
        `<span>${esc(tab.label || '')}</span>` +
        (tab.count !== undefined ? `<span class="fk-tab-count">（${esc(tab.count)}）</span>` : '') +
        '</button>'
      );
    })
    .join('');
  const actions = asArray(props.actions).map((action) =>
    renderActionButton(action, {
      variant: action.variant || 'default',
      ruleIds: ctx.functions.actionRuleIds(pageInfo, action, false),
    }),
  );
  return (
    `<section class="fk-tabs" data-filter-table="${attr(filterTable)}">` +
    `<div class="fk-tab-list" role="tablist">${tabsHtml}</div>` +
    (actions.length > 0 ? `<div class="fk-tabs-actions">${actions.join('')}</div>` : '') +
    '</section>'
  );
}

function renderFilterBar(block, pageInfo) {
  const props = block.props || {};
  const items = asArray(props.items)
    .map((item) => {
      if (!isObject(item)) return '';
      const current = item.value === null || item.value === undefined ? '' : String(item.value);
      const type = item.controlType || 'input';
      let control = '';
      if (type === 'select') {
        const options = asArray(item.options);
        const hasCurrent = options.some((option) => String(option.value) === current);
        control =
          `<select class="fk-select" data-filter-control data-default-value="${attr(current)}">` +
          `<option value="">${esc(item.placeholder || '全部')}</option>` +
          (!hasCurrent && current !== ''
            ? `<option value="${attr(current)}" selected>${esc(current)}</option>`
            : '') +
          options
            .map(
              (option) =>
                `<option value="${attr(option.value)}"${String(option.value) === current ? ' selected' : ''}>${esc(
                  option.label,
                )}</option>`,
            )
            .join('') +
          '</select>';
      } else if (type === 'date') {
        const inputType = /^\d{4}-\d{2}$/.test(current) ? 'month' : 'date';
        control =
          `<input class="fk-input" type="${inputType}" value="${attr(current)}" placeholder="${attr(
            item.placeholder || '请选择日期',
          )}" data-filter-control data-default-value="${attr(current)}" />`;
      } else if (type === 'radioCards') {
        const options = asArray(item.options);
        control =
          `<input type="hidden" value="${attr(current)}" data-filter-control data-default-value="${attr(current)}" />` +
          '<span class="fk-radio-group" style="display:inline-grid;grid-template-columns:none;grid-auto-flow:column">' +
          options
            .map((option) => {
              const active = String(option.value) === current;
              return `<button type="button" class="fk-radio-card${active ? ' is-active' : ''}" data-filter-choice data-value="${attr(
                option.value,
              )}">${esc(option.label)}</button>`;
            })
            .join('') +
          '</span>';
      } else {
        control =
          `<input class="fk-input" type="text" value="${attr(current)}" placeholder="${attr(
            item.placeholder || '请输入',
          )}" data-filter-control data-default-value="${attr(current)}" />`;
      }
      return (
        `<div class="fk-filter-item" data-filter-item data-filter-label="${attr(item.label || '')}" data-filter-type="${attr(
          type,
        )}">` +
        `<span class="fk-filter-label">${esc(item.label || '')}</span>` +
        control +
        '</div>'
      );
    })
    .join('');
  return (
    `<section class="fk-card fk-filter" data-filter-for="${attr(pageInfo.primaryTableKey || '')}">` +
    items +
    '<div class="fk-filter-actions">' +
    (props.showReset !== false ? '<button type="button" class="fk-btn" data-filter-reset>重置</button>' : '') +
    (props.showQuery !== false ? '<button type="button" class="fk-btn fk-btn--primary" data-filter-query>查询</button>' : '') +
    '</div></section>'
  );
}

function renderDataTable(block, pageInfo, ctx) {
  const props = block.props || {};
  const columns = asArray(props.columns);
  const rows = asArray(props.rows);
  const selectable = props.selectable === true;
  const showPagination = props.showPagination !== false;
  const pageSize = Math.max(1, Number(props.pageSize) || 10);
  const emptyText = props.emptyText || '暂无数据';
  if (columns.length === 0) {
    return `<section class="fk-card fk-table-card"><div class="fk-table-empty">${esc(emptyText)}</div></section>`;
  }
  const totalWidth =
    columns.reduce((sum, column) => sum + (Number(column.width) || 140), 0) + (selectable ? 44 : 0);
  const widthPercent = (value) => `${((value / totalWidth) * 100).toFixed(3)}%`;
  const headCells = columns
    .map((column, index) => {
      const align = column.align || (column.type === 'number' ? 'right' : 'left');
      const cls = align === 'right' ? 'is-right' : align === 'center' ? 'is-center' : '';
      return `<th class="${cls}" data-col-title="${attr(column.title || '')}" data-col-index="${index + (selectable ? 1 : 0)}">${esc(
        column.title || '',
      )}</th>`;
    })
    .join('');
  const bodyRows = rows
    .map((row) => {
      if (!isObject(row)) return '';
      const cells = isObject(row.cells) ? row.cells : {};
      const statusColumn = columns.find((column) => column.type === 'status');
      const statusValue = statusColumn ? asText(cells[statusColumn.key]) : '';
      const context = {};
      columns.forEach((column) => {
        if (column.type === 'action') return;
        context[column.title || column.key] = displayCell(cells[column.key], column);
      });
      const cellsHtml = columns
        .map((column) => {
          const value = cells[column.key];
          const align = column.align || (column.type === 'number' ? 'right' : 'left');
          const cls = align === 'right' ? 'is-right' : align === 'center' ? 'is-center' : '';
          if (column.type === 'status') {
            const option = asArray(column.statusMap).find((item) => item && item.value === String(value));
            const tagTone = option && option.tone && option.tone !== 'default' ? ` fk-tag--${option.tone}` : '';
            return `<td class="${cls}"><span class="fk-tag${tagTone}">${esc(
              option ? option.label : displayText(value),
            )}</span></td>`;
          }
          if (column.type === 'action') {
            const actions = asArray(column.actions)
              .map((label) => {
                const ruleIds = ctx.functions.tableActionRuleIds(pageInfo, block.id, String(label));
                const ruleAttrs =
                  ruleIds.length > 0 ? ` data-rule-ids="${attr(ruleIds.join(' '))}" data-rule-trigger="click"` : '';
                return `<button type="button" class="fk-link-btn${isDangerAction(String(label)) ? ' is-danger' : ''}" data-action-label="${attr(
                  label,
                )}"${ruleAttrs}>${esc(label)}</button>`;
              })
              .join('');
            return `<td class="${cls}"><span class="fk-row-actions">${actions || '—'}</span></td>`;
          }
          const text = displayCell(value, column);
          return `<td class="${cls}"><span class="is-ellipsis" title="${attr(text)}">${esc(text)}</span></td>`;
        })
        .join('');
      return (
        `<tr data-row-id="${attr(row.id || '')}" data-status-value="${attr(
          statusValue,
        )}" data-row="${attr(JSON.stringify(context))}">` +
        (selectable
          ? '<td class="fk-table-check"><input type="checkbox" data-row-check aria-label="选择此行" /></td>'
          : '') +
        cellsHtml +
        '</tr>'
      );
    })
    .join('');
  const colspan = columns.length + (selectable ? 1 : 0);
  const emptyRow = `<tr class="fk-table-empty" hidden><td colspan="${colspan}">${esc(emptyText)}</td></tr>`;
  const footer = showPagination
    ? '<div class="fk-table-foot">' +
      `<div>共 <span class="fk-table-foot-num" data-table-total>${esc(props.total !== undefined ? props.total : rows.length)}</span> 条</div>` +
      '<div class="fk-pager">' +
      `<span class="fk-table-foot-num">${esc(pageSize)} 条/页</span>` +
      '<span class="fk-table-foot-num" data-table-page>1 / 1</span>' +
      `<button type="button" class="fk-pager-btn" data-table-prev aria-label="上一页">${icon('chevron-left', 14)}</button>` +
      `<button type="button" class="fk-pager-btn" data-table-next aria-label="下一页">${icon('chevron-right', 14)}</button>` +
      '</div></div>'
    : '';
  const tableKey = `${pageInfo.id}::${block.id}`;
  return (
    `<section class="fk-card fk-table-card" data-table-id="${attr(tableKey)}" data-page-size="${attr(
      pageSize,
    )}" data-total="${attr(props.total !== undefined ? props.total : rows.length)}" data-show-pagination="${
      showPagination ? 'true' : 'false'
    }">` +
    '<div class="fk-table-scroll">' +
    `<table class="fk-table" style="min-width:${Math.min(totalWidth, 1080)}px">` +
    `<colgroup>${selectable ? `<col style="width:${widthPercent(44)}" />` : ''}${columns
      .map((column) => `<col style="width:${widthPercent(Number(column.width) || 140)}" />`)
      .join('')}</colgroup>` +
    `<thead><tr>${selectable ? '<th class="fk-table-check"><input type="checkbox" data-select-all aria-label="全选当前页" /></th>' : ''}${headCells}</tr></thead>` +
    `<tbody>${bodyRows}${emptyRow}</tbody>` +
    '</table></div>' +
    footer +
    '</section>'
  );
}

function renderFormSection(block) {
  const props = block.props || {};
  return (
    '<section class="fk-card fk-form-card">' +
    (isNonEmptyString(props.title)
      ? `<div class="fk-form-head"><span class="fk-form-head-bar"></span><span class="fk-form-title">${esc(
          props.title,
        )}</span></div>`
      : '') +
    renderFormFields(props.fields, props.columns || 2) +
    '</section>'
  );
}

function renderGridContainer(block, pageInfo, ctx) {
  const props = block.props || {};
  const layout = props.layout || 'two-col';
  const gap = Number(props.gap) || 16;
  const slots = layout === 'three-col' ? 3 : 2;
  const children = asArray(block.children);
  if (children.length === 0) return '<div class="fk-grid" data-empty="true"></div>';
  return (
    `<div class="fk-grid fk-grid--${layout}" style="--grid-gap:${gap}px">` +
    children
      .map((child) => {
        if (!isObject(child) || child.hidden) return '';
        const colSpan = Math.min(Math.max(Number(child.layout && child.layout.colSpan) || 1, 1), slots);
        return `<div class="fk-grid-item" style="grid-column: span ${colSpan}">${renderBlock(child, pageInfo, ctx)}</div>`;
      })
      .join('') +
    '</div>'
  );
}

function renderFreeHtml(block, pageInfo, ctx) {
  const props = block.props || {};
  let html = '';
  if (props.mode === 'file' && isNonEmptyString(props.filename)) {
    html = resolveWorkspaceFile(ctx.root, path.join('html-blocks', props.filename), ctx.warnings);
    if (html === null) html = '';
  } else {
    html = props.html || '';
  }
  if (!html) {
    return `<div class="fk-free-html-note">${
      props.mode === 'file' ? `HTML 文件未找到：${esc(props.filename || '')}` : '暂无 HTML 内容'
    }</div>`;
  }
  const style = props.height ? ` style="max-height:${Number(props.height)}px;overflow:auto"` : '';
  return `<div class="fk-free-html"${style}>${html}</div>`;
}

function renderDropdownSelect(block, pageInfo, ctx) {
  const props = block.props || {};
  const multiple = props.multiple === true;
  const searchable = props.searchable === true;
  const initial = Array.isArray(props.value) ? props.value.map(String) : isBlank(props.value) ? [] : [String(props.value)];
  const selected = new Set(initial);
  const rules = ctx.functions.rulesForBlock(pageInfo, block.id).filter((rule) => rule.trigger === 'change');
  const ruleAttrs =
    rules.length > 0 ? ` data-rule-ids="${attr(rules.map((rule) => rule.id).join(' '))}" data-rule-trigger="change"` : '';

  function hasSelectedChild(option) {
    if (selected.has(String(option.value))) return true;
    return asArray(option.children).some((child) => hasSelectedChild(child));
  }

  const renderOptions = (options, pathPrefix, depth) =>
    asArray(options)
      .map((option) => {
        if (!isObject(option)) return '';
        const pathText = pathPrefix ? `${pathPrefix} / ${option.label}` : String(option.label || '');
        const children = asArray(option.children);
        const isSelected = selected.has(String(option.value));
        const childOpen = hasSelectedChild(option);
        return (
          '<div class="fk-dd-group">' +
          `<button type="button" class="fk-dd-option${isSelected ? ' is-selected' : ''}${childOpen ? ' is-open' : ''}" data-dd-option data-value="${attr(
            option.value,
          )}" data-label="${attr(option.label || '')}" data-path="${attr(pathText)}" data-selected="${
            isSelected ? 'true' : 'false'
          }"${children.length > 0 ? ' data-children="true"' : ''}>` +
          `<span class="fk-dd-option-label" style="padding-left:${depth * 10}px">${esc(option.label || '')}</span>` +
          (children.length > 0
            ? `<span class="fk-dd-option-caret">${icon('chevron-down', 13)}</span>`
            : `<span class="fk-dd-check">${icon('check', 13)}</span>`) +
          '</button>' +
          (children.length > 0
            ? `<div class="fk-dd-children"${childOpen ? '' : ' hidden'}>${renderOptions(children, pathText, depth + 1)}</div>`
            : '') +
          '</div>'
        );
      })
      .join('');

  return (
    '<section class="fk-card fk-tooltip-card">' +
    `<div class="fk-field-label"><span>${esc(props.label || '')}</span>${
      props.required ? '<span class="fk-required">*</span>' : ''
    }</div>` +
    `<div class="fk-dd" data-dd data-multiple="${multiple ? 'true' : 'false'}" data-placeholder="${attr(
      props.placeholder || '请选择',
    )}"${ruleAttrs}>` +
    '<div class="fk-dd-control" data-dd-control role="combobox" aria-expanded="false" tabindex="0">' +
    '<div class="fk-dd-tags" data-dd-tags></div>' +
    `<span class="fk-dd-caret">${icon('chevron-down', 14)}</span>` +
    '</div>' +
    '<div class="fk-dd-panel" data-dd-panel hidden>' +
    (searchable
      ? `<div class="fk-dd-search"><input class="fk-input" type="text" data-dd-search placeholder="搜索选项" /></div>`
      : '') +
    `<div class="fk-dd-options">${
      asArray(props.options).length > 0 ? renderOptions(props.options, '', 0) : '<div class="fk-dd-empty">暂无可选项</div>'
    }</div>` +
    '</div></div></section>'
  );
}

function renderTooltipField(block) {
  const props = block.props || {};
  const trigger = props.trigger === 'click' ? 'click' : 'hover';
  return (
    '<section class="fk-card fk-tooltip-card">' +
    `<div class="fk-field-label"><span>${esc(props.label || '')}</span>${
      props.required ? '<span class="fk-required">*</span>' : ''
    }</div>` +
    `<div class="fk-tooltip-wrap" data-trigger="${trigger}" data-tooltip-key="${attr(block.id)}">` +
    `<button type="button" class="fk-tooltip-trigger" aria-expanded="false"><span class="fk-tooltip-value">${esc(
      props.value || '',
    )}</span><span class="fk-tooltip-icon">${icon('info', 14)}</span></button>` +
    '<div class="fk-tooltip" role="tooltip">' +
    (isNonEmptyString(props.popoverTitle) ? `<div class="fk-tooltip-title">${esc(props.popoverTitle)}</div>` : '') +
    `<div class="fk-tooltip-content">${esc(props.popoverContent || '')}</div>` +
    '</div></div></section>'
  );
}

function renderExcelAction(block, pageInfo) {
  const props = block.props || {};
  const key = `${pageInfo.id}::${block.id}`;
  return (
    '<section class="fk-card fk-excel-card">' +
    `<span class="fk-excel-icon">${icon('file', 20)}</span>` +
    '<div class="fk-excel-main">' +
    `<div class="fk-excel-title">${esc(props.fileName || 'Excel 导出')}</div>` +
    `<div class="fk-excel-desc">${esc(String(asArray(props.columns).length))} 列 · 示例 ${esc(
      String(asArray(props.sampleRows).length),
    )} 行 · CSV 可直接用 Excel 打开</div>` +
    '</div>' +
    `<button type="button" class="fk-btn fk-btn--primary" data-excel="${attr(key)}">${icon(
      'download',
      14,
    )}<span>${esc(props.buttonText || '下载')}</span></button>` +
    '</section>'
  );
}

function renderOverlayShell(options) {
  const opts = options;
  return (
    `<div class="fk-overlay fk-overlay--${opts.kind}" data-overlay-key="${attr(opts.key)}" data-kind="${
      opts.kind
    }"${opts.synthetic ? ' data-synthetic="true"' : ''} hidden${
      opts.width ? ` style="--overlay-w:${Number(opts.width)}px"` : ''
    }>` +
    '<div class="fk-overlay-mask" data-overlay-close></div>' +
    '<aside class="fk-overlay-panel" role="dialog" aria-modal="true">' +
    '<header class="fk-overlay-head">' +
    `<div class="fk-overlay-title">${esc(opts.title || '')}</div>` +
    `<button type="button" class="fk-icon-btn" data-overlay-close aria-label="关闭">${icon('x', 16)}</button>` +
    '</header>' +
    `<div class="fk-overlay-body">${opts.body || ''}</div>` +
    '<footer class="fk-overlay-foot">' +
    '<button type="button" class="fk-btn" data-overlay-close>取消</button>' +
    '<button type="button" class="fk-btn fk-btn--primary" data-overlay-confirm>确定</button>' +
    '</footer></aside></div>'
  );
}

function renderModalDrawer(block, pageInfo, ctx) {
  const key = `${pageInfo.id}::${block.id}`;
  addRealOverlay(block, key, ctx);
  const kind = block.props.mode === 'modal' ? 'modal' : 'drawer';
  return `<button type="button" class="fk-btn${kind === 'modal' ? ' fk-btn--primary' : ''}" data-overlay-trigger="${attr(
    key,
  )}">${esc(block.props.triggerLabel || '打开')}</button>`;
}

function addRealOverlay(block, key, ctx) {
  if (ctx.renderedOverlayKeys.has(key)) return;
  ctx.renderedOverlayKeys.add(key);
  const props = block.props || {};
  const kind = props.mode === 'modal' ? 'modal' : 'drawer';
  const bodyParts = [];
  if (isNonEmptyString(props.description)) bodyParts.push(`<p class="fk-overlay-desc">${esc(props.description)}</p>`);
  if (isNonEmptyString(props.content)) bodyParts.push(`<p class="fk-overlay-desc">${esc(props.content)}</p>`);
  if (asArray(props.fields).length > 0) bodyParts.push(renderFormFields(props.fields, 1, { noPadding: true }));
  ctx.overlayChunks.push(
    renderOverlayShell({
      key,
      kind,
      title: props.title || props.triggerLabel || '详情',
      width: props.width,
      body: bodyParts.join(''),
    }),
  );
}

function renderSyntheticOverlay(overlay) {
  const bodyParts = [];
  if (overlay.note) bodyParts.push(`<p class="fk-overlay-desc">${esc(overlay.note)}</p>`);
  if (overlay.kind === 'modal') {
    bodyParts.push(
      '<label class="fk-upload" data-action-label="选择文件">' +
        icon('upload', 22) +
        '<strong>点击选择文件</strong>' +
        '<span>支持 .xlsx / .csv 格式</span>' +
        '</label>',
    );
    if (overlay.excelKey) {
      bodyParts.push(
        `<div class="fk-upload-actions"><button type="button" class="fk-btn" data-overlay-excel="${attr(
          overlay.excelKey,
        )}">${icon('download', 14)}<span>下载导入模板</span></button></div>`,
      );
    }
  } else {
    bodyParts.push(
      '<div class="fk-overlay-context" data-overlay-context hidden>' +
        '<div class="fk-overlay-context-title">当前记录</div>' +
        '<dl class="fk-overlay-dl"></dl>' +
        '</div>',
    );
  }
  return renderOverlayShell({
    key: overlay.key,
    kind: overlay.kind,
    title: overlay.title,
    body: bodyParts.join(''),
    synthetic: true,
  });
}

function renderBlock(block, pageInfo, ctx) {
  if (!isObject(block) || block.hidden) return '';
  let inner = '';
  switch (block.type) {
    case 'PageHeader':
      inner = renderPageHeader(block, pageInfo, ctx);
      break;
    case 'KpiGroup':
      inner = renderKpiGroup(block);
      break;
    case 'Chart':
      inner = renderChart(block);
      break;
    case 'ActionBar':
      inner = renderActionBar(block, pageInfo, ctx);
      break;
    case 'Notice':
      inner = renderNotice(block);
      break;
    case 'StatusTabs':
      inner = renderStatusTabs(block, pageInfo, ctx);
      break;
    case 'FilterBar':
      inner = renderFilterBar(block, pageInfo);
      break;
    case 'DataTable':
      inner = renderDataTable(block, pageInfo, ctx);
      break;
    case 'FormSection':
      inner = renderFormSection(block);
      break;
    case 'GridContainer':
      inner = renderGridContainer(block, pageInfo, ctx);
      break;
    case 'FreeHtmlBlock':
      inner = renderFreeHtml(block, pageInfo, ctx);
      break;
    case 'dropdown-select':
      inner = renderDropdownSelect(block, pageInfo, ctx);
      break;
    case 'tooltip-field':
      inner = renderTooltipField(block);
      break;
    case 'excel-action':
      inner = renderExcelAction(block, pageInfo);
      break;
    case 'modal-drawer':
      inner = renderModalDrawer(block, pageInfo, ctx);
      break;
    default:
      inner = '';
      break;
  }
  if (!inner) return '';
  const layout = block.layout || {};
  const styles = [];
  if (Number(layout.minHeight) > 0) styles.push(`min-height:${Number(layout.minHeight)}px`);
  if (layout.fillRemaining === true) styles.push('flex:1 1 auto');
  return (
    `<div class="fk-block fk-block--${typeClass(block.type)}" data-block-type="${attr(block.type)}" data-block-id="${attr(
      block.id,
    )}"${styles.length > 0 ? ` style="${styles.join(';')}"` : ''}>${inner}</div>`
  );
}

/* ---------- 页面 / 装配 ---------- */
function renderPage(pageInfo, index, ctx) {
  const activeNav = activeNavFor(pageInfo, ctx);
  const pageBlocks = asArray(pageInfo.variant ? pageInfo.variant.blocks : [])
    .map((block) => renderBlock(block, pageInfo, ctx))
    .join('');
  return (
    `<div class="fk-page" data-page-id="${attr(pageInfo.id)}" data-page-title="${attr(pageInfo.title)}" data-header-title="${attr(
      headerTitleFor(pageInfo, ctx),
    )}" data-active-nav="${attr(activeNav)}"${index === 0 ? '' : ' hidden'}>${pageBlocks}</div>`
  );
}

export function buildPrototypeHtml(result, options) {
  const ctx = buildContext(result, options || {});
  const pageHtml = ctx.pageInfos.map((pageInfo, index) => renderPage(pageInfo, index, ctx)).join('');
  ctx.pageInfos.forEach((pageInfo) => {
    for (const block of pageInfo.blocks) {
      if (block.type !== 'modal-drawer') continue;
      const key = `${pageInfo.id}::${block.id}`;
      if (ctx.referencedOverlayKeys.has(key)) addRealOverlay(block, key, ctx);
    }
    pageInfo.syntheticOverlays.forEach((overlay) => {
      ctx.overlayChunks = ctx.overlayChunks || [];
      ctx.overlayChunks.push(renderSyntheticOverlay(overlay));
    });
  });
  const overlayHtml = (ctx.overlayChunks || []).join('');
  const firstPageInfo = ctx.pageInfos[0] || null;
  const header = renderHeader(ctx, firstPageInfo);
  const sidebar = renderSidebar(ctx, firstPageInfo);
  const slot = ctx.shell.contentSlot || { mode: 'fill', padding: 24 };
  const slotStyle = [`--slot-pad:${Number(slot.padding) || 0}px`];
  if (slot.mode === 'custom') {
    if (Number(slot.width) > 0) slotStyle.push(`--slot-w:${Number(slot.width)}px`);
    if (Number(slot.height) > 0) slotStyle.push(`--slot-h:${Number(slot.height)}px`);
  }
  const activePageId = firstPageInfo ? firstPageInfo.id : '';
  const projectName =
    (ctx.project && ctx.project.name) || (ctx.shell.header && ctx.shell.header.title) || '原型';
  const data = {
    projectName,
    defaultPageId: activePageId,
    pages: ctx.pageInfos.map((pageInfo) => ({ id: pageInfo.id, title: pageInfo.title })),
    interactions: ctx.embeddedRules,
    excel: ctx.excelFiles,
  };
  const body = ctx.pageInfos.length
    ? pageHtml
    : '<div class="fk-card fk-free-html-note" style="padding:32px;text-align:center">当前工作区没有可渲染的页面</div>';
  const html =
    '<!doctype html>\n' +
    '<html lang="zh-CN">\n' +
    '<head>\n' +
    '<meta charset="utf-8" />\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1" />\n' +
    `<title>${esc(projectName)}</title>\n` +
    '<style>\n' +
    CSS_TEXT +
    '\n</style>\n' +
    '</head>\n' +
    '<body>\n' +
    `<div class="fk-app${ctx.shell.sidebar && ctx.shell.sidebar.collapsed ? ' is-collapsed' : ''}" id="fk-app" data-active-page="${attr(
      activePageId,
    )}">\n` +
    header +
    '\n<div class="fk-body">\n' +
    sidebar +
    '\n<div class="fk-nav-backdrop" id="fk-nav-backdrop"></div>\n' +
    '<main class="fk-main">\n' +
    `<div class="fk-content-slot" data-mode="${attr(slot.mode || 'fill')}" style="${slotStyle.join(';')}">${body}</div>\n` +
    '</main>\n</div>\n' +
    `<div class="fk-overlays">${overlayHtml}</div>\n` +
    '<div class="fk-toast" id="fk-toast" role="status" aria-live="polite"></div>\n' +
    '</div>\n' +
    `<script type="application/json" id="fk-data">${safeJsonForScript(data)}</script>\n` +
    `<script data-fk-runtime>\n${RUNTIME_TEXT}\n</script>\n` +
    '</body>\n</html>\n';

  const realOverlays = ctx.renderedOverlayKeys.size;
  const syntheticOverlays = ctx.pageInfos.reduce((sum, pageInfo) => sum + pageInfo.syntheticOverlays.length, 0);
  return {
    html,
    stats: {
      pageCount: ctx.pageInfos.length,
      blockCount: ctx.pageInfos.reduce((sum, pageInfo) => sum + pageInfo.blocks.filter((block) => !block.hidden).length, 0),
      interactionCount: ctx.embeddedRules.length,
      overlayCount: realOverlays + syntheticOverlays,
      realOverlayCount: realOverlays,
      syntheticOverlayCount: syntheticOverlays,
      excelCount: Object.keys(ctx.excelFiles).length,
      warningCount: ctx.warnings.length,
    },
    warnings: ctx.warnings,
  };
}
