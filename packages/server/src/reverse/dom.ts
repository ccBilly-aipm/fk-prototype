import { JSDOM } from 'jsdom';
import type { BlockType, ReverseCrawlBlock } from '@fk/shared';

export interface Navigation {
  label: string;
  href?: string;
  children?: Navigation[];
}

export type Module = Pick<ReverseCrawlBlock, 'type' | 'label' | 'summary' | 'mode' | 'html'> & {
  key: string;
  parentKey?: string;
  tab?: boolean;
  hidden?: boolean;
};

export interface Control {
  key: string;
  label: string;
  index: number;
  href?: string;
  target?: string;
  probe: boolean;
  tab?: boolean;
  inNavigation?: boolean;
  intent?: 'create' | 'read' | 'update' | 'delete';
}

export interface DomCapture {
  title: string;
  header: { title: string; actions: string[] } | null;
  navigation: Navigation[];
  modules: Module[];
  controls: Control[];
  activeTab?: string;
}

export const CONTROL_SELECTOR = 'a[href], button, [role="button"], [role="tab"], [data-route], input[type="submit"]';
const NAV_SELECTOR = 'nav, [role="navigation"], aside, [role="menubar"]';
const OVERLAY_SELECTOR = 'dialog, [role="dialog"], [role="alertdialog"], [data-drawer], [data-modal]';
const PAGE_SELECTOR = 'main, [role="main"], #content';
const lines = (items: string[]) => items.filter(Boolean).slice(0, 20).join('、');
const FRAGMENT_ATTRS = new Set([
  'id', 'class', 'role', 'title', 'for', 'name', 'type', 'placeholder', 'colspan', 'rowspan',
  'open', 'hidden', 'multiple', 'disabled', 'required', 'aria-label', 'aria-labelledby',
  'aria-selected', 'aria-controls', 'data-drawer', 'data-modal', 'data-grid', 'data-kpi',
]);

function structuralFragment(element: Element): string | undefined {
  const fragment = element.cloneNode(true) as Element;
  fragment.querySelectorAll('script, style, link, meta, template, iframe, object, embed, noscript, input[type="hidden"]')
    .forEach((child) => child.remove());
  for (const node of [fragment, ...fragment.querySelectorAll('*')]) {
    if (node.matches('textarea, [contenteditable]')) node.textContent = '';
    for (const { name } of [...node.attributes]) {
      if (!FRAGMENT_ATTRS.has(name)) node.removeAttribute(name);
    }
  }
  const markup = fragment.outerHTML;
  return markup.length <= 12_000 ? markup : undefined;
}

function clean(value: string | null | undefined, limit = 100): string {
  return (value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function nameOf(element: Element): string {
  return clean(element.getAttribute('aria-label') || element.getAttribute('title') ||
    element.getAttribute('value') && element.matches('input[type="submit"]') && element.getAttribute('value') ||
    element.textContent);
}

function readNav(container: Element): Navigation[] {
  const list = container.matches('ul, ol') ? container : container.querySelector('ul, ol');
  const links = (root: Element): Navigation[] => [...root.querySelectorAll('a[href], [data-route]')]
    .map((a) => ({ label: nameOf(a), href: a.getAttribute('data-route') ?? a.getAttribute('href') ?? undefined }))
    .filter((a) => a.label);
  if (!list) return links(container);
  return [...list.children].flatMap((item) => {
    const childList = item.querySelector('ul, ol');
    const anchor = [...item.querySelectorAll('a[href], [data-route]')].find((a) => !childList?.contains(a));
    const direct = [...item.childNodes].filter((child) => child !== childList && child.nodeName !== 'A');
    const label = anchor ? nameOf(anchor) : clean(item.getAttribute('aria-label') ||
      direct.map((child) => child.textContent).join(' '));
    const children = childList ? readNav(childList) : [];
    if (!label) return children;
    return [{ label, href: anchor?.getAttribute('data-route') ?? anchor?.getAttribute('href') ?? undefined, children }];
  });
}

function classify(element: Element): Pick<Module, 'type' | 'label' | 'summary' | 'mode' | 'tab'> | undefined {
  const classes = element.getAttribute('class') ?? '';
  const caption = clean(element.querySelector('legend, caption, h1, h2, h3, [role="heading"]')?.textContent);
  const label = clean(element.getAttribute('aria-label')) || caption;
  const fields = () => lines([...element.querySelectorAll('label, input[placeholder], textarea[placeholder]')]
    .map((field) => clean(field.getAttribute('placeholder') ?? field.textContent)));
  const block = (type: BlockType, fallback: string, summary = '') => ({ type, label: label || fallback, summary });
  if (element.matches(OVERLAY_SELECTOR)) {
    const mode = element.hasAttribute('data-drawer') || /drawer/i.test(classes) ? 'drawer' : 'modal';
    const labelledBy = element.ownerDocument.getElementById(element.getAttribute('aria-labelledby') ?? '');
    return { ...block('modal-drawer', nameOf(labelledBy ?? element.querySelector('header') ?? element) ||
      (mode === 'drawer' ? '抽屉' : '弹窗'), fields()), mode };
  }
  if (element.matches('[role="tab"]')) {
    return { ...block('StatusTabs', nameOf(element) || 'Tab'), tab: true };
  }
  if (element.matches('[role="tablist"], [data-tabs]')) return block('StatusTabs', 'Tab 列表');
  if (element.matches('table, [role="table"], [role="grid"]')) {
    return block('DataTable', '数据表格', lines([...element.querySelectorAll('th, [role="columnheader"]')].map(nameOf)));
  }
  if (element.matches('[data-filters], form[role="search"], [role="search"]') ||
      element.matches('form') && /filter|search|筛选/.test(classes)) {
    return block('FilterBar', '筛选栏', fields());
  }
  if (element.matches('form, fieldset')) return block('FormSection', '表单', fields());
  if (element.matches('select, [role="combobox"]')) return block('dropdown-select', '下拉选择', clean(element.getAttribute('name')));
  if (element.matches('[role="tooltip"], [data-tooltip], [title]:not([role="tab"])')) {
    return block('tooltip-field', '悬浮说明', clean(element.getAttribute('title') ?? element.getAttribute('data-tooltip')));
  }
  if (element.matches('a, button') && /(?:\.xlsx?(?:$|\?)|excel|\.csv(?:$|\?))/i.test(
    `${nameOf(element)} ${element.getAttribute('href') ?? ''} ${element.getAttribute('download') ?? ''}`.trim(),
  )) return block('excel-action', nameOf(element) || 'Excel 操作');
  if (element.matches('h1, [data-page-header]')) return block('PageHeader', nameOf(element) || '页面标题');
  if (element.matches('[data-kpi]') || /(?:^|\s)(?:kpi-group|statistics|metrics)(?:\s|$)/i.test(classes)) {
    return block('KpiGroup', '统计指标', lines([...element.querySelectorAll('dt, [data-label], h3')].map(nameOf)));
  }
  if (element.matches('[data-grid], [style*="display:grid"], [style*="display: grid"]') || /(?:^|\s)grid(?:\s|$)/.test(classes)) {
    return block('GridContainer', '网格区域');
  }
  if (element.matches('section, article, [role="tabpanel"], [data-module]')) {
    return block('FreeHtmlBlock', '内容区块');
  }
  if (element.matches('[role="status"], [role="alert"], [data-empty-state], [data-error-state]')) {
    return block('FreeHtmlBlock', nameOf(element) || '页面状态');
  }
  if (element.matches('p') && !element.closest('section, article, form, table')) return block('FreeHtmlBlock', '正文');
  return undefined;
}

function controlIntent(label: string): Control['intent'] {
  if (/删除|移除|作废|\b(delete|remove|archive)\b/i.test(label)) return 'delete';
  if (/新增|新建|创建|添加|\b(add|create|new)\b/i.test(label)) return 'create';
  if (/编辑|修改|\b(edit|update)\b/i.test(label)) return 'update';
  if (/详情|查看|预览|\b(view|details|preview)\b/i.test(label)) return 'read';
}

export function analyzeHtml(html: string, fallbackTitle: string, rendered = false): DomCapture {
  const dom = new JSDOM(html);
  try {
    const { document } = dom.window;
    const main = document.querySelector(PAGE_SELECTOR) ?? document.body;
    const header = [...document.querySelectorAll('header, [role="banner"]')]
      .find((item) => item !== main && !item.closest(`${PAGE_SELECTOR}, ${OVERLAY_SELECTOR}`));
    const navs = [...document.querySelectorAll(NAV_SELECTOR)]
      .filter((item) => !item.parentElement?.closest(NAV_SELECTOR) &&
        !item.closest(`${PAGE_SELECTOR}, ${OVERLAY_SELECTOR}`) &&
        !(item.matches('aside') && !item.querySelector('a[href], [data-route]')));
    const title = clean(main.querySelector('h1, [role="heading"][aria-level="1"]')?.textContent) ||
      clean(document.title) || fallbackTitle;
    const modules: Module[] = [];
    const keys = new Map<Element, string>();
    const overlay = [...document.querySelectorAll(OVERLAY_SELECTOR)].filter((el) => !el.closest(PAGE_SELECTOR));
    const elements = [...main.querySelectorAll('*'), ...overlay.flatMap((el) => [el, ...el.querySelectorAll('*')])];
    for (const element of new Set(elements)) {
      if (modules.length >= 150 || element.closest('template, script, style, noscript') ||
          navs.some((nav) => nav.contains(element)) || header?.contains(element) ||
          rendered && element.closest('[data-r21-hidden]')) continue;
      const info = classify(element);
      if (!info) continue;
      const id = element.id && /^[\w:-]{1,100}$/.test(element.id) ? element.id : undefined;
      const renderKey = element.getAttribute('data-r21-position');
      let key = id && !modules.some((module) => module.key === id) ? id :
        renderKey ? `dom-${renderKey}-${info.type}` : `module-${modules.length + 1}`;
      while (modules.some((module) => module.key === key)) key += '-';
      let parent = element.parentElement;
      while (parent && !keys.has(parent)) parent = parent.parentElement;
      const hidden = !rendered && Boolean(element.closest('[hidden], [aria-hidden="true"], dialog:not([open])'));
      const html = structuralFragment(element);
      modules.push({ key, ...info, html, hidden, parentKey: parent ? keys.get(parent) : undefined });
      keys.set(element, key);
    }

    const controls = [...document.querySelectorAll(CONTROL_SELECTOR)].slice(0, 1500).flatMap((element, index) => {
      const label = nameOf(element);
      if (!label || rendered && element.closest('[data-r21-hidden]') ||
          element.closest('template, noscript')) return [];
      const rawHref = element.getAttribute('href') ?? element.getAttribute('data-route') ?? undefined;
      const href = rawHref && rawHref !== '#' && !/^\s*(javascript|mailto|tel|data):/i.test(rawHref) &&
        !element.hasAttribute('download') && !/\.(?:csv|xlsx?|zip|pdf)(?:[?#]|$)/i.test(rawHref) ? rawHref : undefined;
      const target = element.getAttribute('aria-controls') ??
        element.getAttribute('popovertarget') ??
        element.getAttribute('data-bs-target') ?? element.getAttribute('data-target') ??
        element.getAttribute('aria-describedby') ??
        (href?.startsWith('#') && !href.startsWith('#/') ? href : undefined);
      const id = target?.replace(/^#/, '');
      const intent = controlIntent(label);
      const tab = element.matches('[role="tab"]');
      const selected = element.matches('[aria-selected="true"], [aria-current="page"]');
      const localTarget = id && document.getElementById(id)?.matches(`${OVERLAY_SELECTOR}, [role="tabpanel"], [popover]`);
      const submit = element.matches('input[type="submit"], button[type="submit"]') ||
        (element.matches('button:not([type])') && (element.closest('form') || element.hasAttribute('form')));
      const imperativeNav = element.matches('[data-route]') && !element.matches('a[href]');
      const closeOverlay = element.closest(OVERLAY_SELECTOR) &&
        /^(?:关闭|取消|返回|close|cancel|back)$/i.test(label) && element.matches('button[type="button"], [role="button"]');
      const probe = Boolean(!selected && !submit && intent !== 'delete' && !element.hasAttribute('data-r21-inert') &&
        !/保存|提交|确认|登出|退出|下载|导出|发布|停用|启用|\b(save|submit|confirm|logout|sign out|download|export|publish|disable|enable)\b/i.test(label) &&
        (tab || localTarget || imperativeNav || closeOverlay || !href && intent && !element.closest(OVERLAY_SELECTOR) &&
          element.matches('button, [role="button"]')));
      return [{
        key: keys.get(element) ?? `control-${index + 1}`,
        label, index, href: intent === 'delete' || /退出|登出|log.?out|sign.?out/i.test(label) ? undefined : href,
        target: id ? keys.get(document.getElementById(id)!) ?? id : undefined,
        probe, intent, tab, inNavigation: navs.some((nav) => nav.contains(element)),
      }];
    });
    return {
      title,
      header: header ? {
        title: clean(header.getAttribute('aria-label') ?? header.querySelector('h1, [data-brand], .brand')?.textContent ??
          [...header.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join(' ')) ||
          clean(document.title) || fallbackTitle,
        actions: [...header.querySelectorAll('button, a[href]')].map(nameOf).filter(Boolean).slice(0, 20),
      } : null,
      navigation: navs.flatMap(readNav),
      modules,
      controls,
      activeTab: [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
        .filter((tab) => !rendered || !tab.closest('[data-r21-hidden]')).map(nameOf).filter(Boolean).join(' / ') || undefined,
    };
  } finally {
    dom.window.close();
  }
}
