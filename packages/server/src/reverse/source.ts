import { parse } from '@babel/parser';
import { VISITOR_KEYS } from '@babel/types';
import type { JSXAttribute, JSXElement, Node } from '@babel/types';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { analyzeHtml } from './dom.js';
import type { Navigation } from './dom.js';
import { buildResult, browserRoute, webLink } from './result.js';
import type { PageScan } from './result.js';

const SOURCE_EXT = /\.(?:[cm]?[jt]sx?|vue|html?)$/i;
const IGNORE = new Set(['node_modules', 'dist', 'build', 'coverage', 'vendor', 'test-workspace', 'reverse-imports']);
const COMPONENT_EXT = ['.tsx', '.jsx', '.ts', '.js', '.vue', '.html'];

interface SourceFile {
  filename: string;
  content: string;
  nodes: Node[];
  template?: string;
  imports: Map<string, string>;
}

interface Route {
  route: string;
  title?: string;
  file: SourceFile;
  parentRoute?: string;
  view?: Node;
}

function children(node: Node): Node[] {
  const fields = node as unknown as Record<string, Node | Node[] | null>;
  return (VISITOR_KEYS[node.type] ?? []).flatMap((key) => fields[key] ?? []).filter(Boolean);
}

function visit(node: Node, callback: (item: Node) => boolean | void) {
  if (callback(node) !== false) children(node).forEach((child) => visit(child, callback));
}

function literal(node: Node | null | undefined): string | undefined {
  if (node?.type === 'StringLiteral' || node?.type === 'JSXText') return node.value;
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked ?? undefined;
  if (node?.type === 'JSXExpressionContainer') return literal(node.expression);
  if (node?.type === 'TSAsExpression' || node?.type === 'TSSatisfiesExpression') return literal(node.expression);
  return undefined;
}

function property(node: Node | undefined, name: string): Node | undefined {
  if (node?.type !== 'ObjectExpression') return;
  const prop = node.properties.find((item) => item.type === 'ObjectProperty' && !item.computed &&
    (item.key.type === 'Identifier' ? item.key.name : literal(item.key)) === name);
  if (prop?.type === 'ObjectProperty') return prop.value;
}

function attr(node: JSXElement, name: string): JSXAttribute | undefined {
  return node.openingElement.attributes.find((item): item is JSXAttribute =>
    item.type === 'JSXAttribute' && item.name.type === 'JSXIdentifier' && item.name.name === name);
}

function jsxName(node: JSXElement): string {
  const name = node.openingElement.name;
  return name.type === 'JSXIdentifier' ? name.name : name.type === 'JSXMemberExpression' ? name.property.name : name.name.name;
}

function combineRoute(parent: string | undefined, child: string): string {
  return '/' + (child.startsWith('/') ? child : `${parent ?? ''}/${child}`).split('/').filter(Boolean).join('/');
}

function routePattern(route: string): RegExp {
  const pattern = route.split('/').slice(1).map((segment) => {
    if (segment === '*' || /^\[\.\.\./.test(segment)) return '/.+';
    if (/^:\w+\?$/.test(segment)) return '(?:/[^/]+)?';
    if (/^:\w+/.test(segment) || /^\[\w+\]$/.test(segment)) return '/[^/]+';
    return '/' + segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('');
  return new RegExp(`^${pattern}$`);
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function markupTag(name: string): [string, string] | undefined {
  switch (name.toLowerCase()) {
    case 'link': case 'navlink': case 'routerlink': case 'router-link': case 'nuxtlink': return ['a', ''];
    case 'dialog': case 'modal': case 'el-dialog': case 'a-modal': return ['dialog', ''];
    case 'drawer': case 'el-drawer': case 'a-drawer': return ['dialog', ' data-drawer'];
    case 'tab': case 'tabtrigger': case 'tabstrigger': case 'el-tab-pane': return ['button', ' role="tab"'];
    case 'tabs': case 'tabslist': case 'el-tabs': return ['section', ' role="tablist"'];
    case 'tabspanel': case 'tabscontent': return ['section', ' role="tabpanel"'];
    case 'table': case 'datatable': case 'el-table': case 'a-table': return ['table', ''];
    case 'form': case 'el-form': case 'a-form': return ['form', ''];
    case 'button': case 'el-button': case 'a-button': return ['button', ''];
    case 'el-select': case 'a-select': return ['select', ''];
    case 'el-input': case 'a-input': return ['input', ''];
    default: return undefined;
  }
}

const HTML_ATTRS = new Set([
  'id', 'role', 'href', 'class', 'name', 'type', 'style', 'title', 'placeholder', 'download', 'popovertarget',
]);

function renderMarkup(file: SourceFile, files: Map<string, SourceFile>, resolve: Resolver, selected?: Node, active = new Set<string>()): string {
  const key = `${file.filename}:${selected?.start ?? 'all'}`;
  if (active.has(key) || active.size >= 12) return '';
  active = new Set(active).add(key);
  if (file.template !== undefined) return file.template.replace(/<(\/?)([\w-]+)([^<>]*?)(\/?)>/g, (all, closing, name, raw, selfClosing) => {
    const mapped = markupTag(name);
    if (!mapped && !name.includes('-')) return all;
    const [tag, decoration] = mapped ?? ['section', ' data-module'];
    if (closing) return `</${tag}>`;
    const target = /(?:v-model(?::open)?|:open|:visible)=["']([\w$]+)["']/.exec(raw)?.[1];
    const handler = /@click=["']\s*([\w$]+)\s*=\s*true\s*["']/.exec(raw)?.[1];
    const destination = /@click=["']\s*(?:\$?router\.push|navigate)\(\s*(['"])(\/[^'"]*)\1/.exec(raw)?.[2];
    const projected = raw.replace(/:(?:to|href)=(["'])(['"])(.*?)\2\1/g, 'href="$3"')
      .replace(/(?:^|\s)to=/g, ' href=')
      .replace(/\slabel=(["'])(.*?)\1/g, ' aria-label="$2"');
    const attributes = (tag === 'dialog' && target ? ` id="state-${target}"` :
      handler ? ` data-target="#state-${handler}"` : '');
    return `<${tag}${decoration}${attributes}${destination ? ` data-route="${escapeHtml(destination)}"` : ''}${projected}>${selfClosing ? `</${tag}>` : ''}`;
  });
  let html = '';
  function render(node: Node): string {
    if (node.type === 'JSXText') return escapeHtml(node.value);
    if (node.type === 'JSXExpressionContainer') return literal(node) !== undefined
      ? escapeHtml(literal(node)!) : render(node.expression);
    if (node.type === 'JSXFragment') return node.children.map(render).join('');
    if (node.type !== 'JSXElement') return children(node).map(render).join('');

    const name = jsxName(node);
    if (name === 'Route') return '';
    const inner = node.children.map(render).join('');
    const imported = file.imports.get(name);
    const path = imported ? resolve(file.filename, imported) : undefined;
    const dependency = path ? files.get(path) : undefined;
    if (dependency) return renderMarkup(dependency, files, resolve, undefined, active) + inner;
    if (/^[A-Z]/.test(name)) {
      const own = componentDeclaration(file, name);
      if (own && own !== selected) return renderMarkup(file, files, resolve, own, active) + inner;
    }
    const [tag, decoration] = markupTag(name) ?? (/^[A-Z]/.test(name) ? ['section', ' data-module'] : [name, '']);
    const attributes: string[] = [];
    for (const item of node.openingElement.attributes) {
      if (item.type !== 'JSXAttribute' || item.name.type !== 'JSXIdentifier') continue;
      const raw = item.name.name;
      const expression = item.value?.type === 'JSXExpressionContainer' ? item.value.expression : undefined;
      const value = literal(item.value) ?? (raw === 'to' ?
        literal(property(expression, 'pathname') ?? property(expression, 'path')) : undefined);
      const key = raw === 'className' ? 'class' : raw === 'to' ? 'href' : raw === 'htmlFor' ? 'for' :
        raw === 'label' ? 'aria-label' : raw;
      if (HTML_ATTRS.has(key) || key === 'for' || key.startsWith('aria-') || key.startsWith('data-')) {
        if (value !== undefined) attributes.push(` ${key}="${escapeHtml(value)}"`);
      }
      const state = item.value?.type === 'JSXExpressionContainer' && item.value.expression.type === 'Identifier'
        ? item.value.expression.name : undefined;
      if (tag === 'dialog' && state && ['open', 'visible', 'isOpen'].includes(raw) && !attr(node, 'id')) {
        attributes.push(` id="state-${state.toLowerCase()}"`);
      }
      if (raw === 'onClick' && item.value) {
        const handler = file.content.slice(item.value.start!, item.value.end!);
        const setter = /\bset([A-Z][\w$]*)\(\s*true\s*\)/.exec(handler);
        if (setter) attributes.push(` data-target="#state-${setter[1].toLowerCase()}"`);
        const destination = /\b(?:navigate|router\.push)\(\s*(['"])(\/[^'"]*)\1/.exec(handler)?.[2];
        if (destination) attributes.push(` data-route="${escapeHtml(destination)}"`);
      }
    }
    return `<${tag}${decoration}${attributes.join('')}>${inner}</${tag}>`;
  }

  for (const node of selected ? [selected] : file.nodes) {
    visit(node, (item) => {
      if (item.type === 'JSXElement' || item.type === 'JSXFragment') {
        html += render(item);
        return false;
      }
    });
  }
  return html;
}

type Resolver = (file: string, specifier: string) => string | undefined;

function componentDeclaration(file: SourceFile, name: string): Node | undefined {
  for (const node of file.nodes) {
    const declaration = node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration' ? node.declaration : node;
    if (declaration?.type === 'FunctionDeclaration' && declaration.id?.name === name) return declaration;
    if (declaration?.type === 'VariableDeclaration') {
      const item = declaration.declarations.find((value) => value.id.type === 'Identifier' && value.id.name === name);
      if (item?.init) return item.init;
    }
  }
}

function defaultView(file: SourceFile): Node | undefined {
  const item = file.nodes.find((node) => node.type === 'ExportDefaultDeclaration');
  if (item?.type !== 'ExportDefaultDeclaration') return;
  return item.declaration.type === 'Identifier' ? componentDeclaration(file, item.declaration.name) : item.declaration;
}

function componentRoute(node: Node | undefined, file: SourceFile, resolve: Resolver, files: Map<string, SourceFile>) {
  if (!node) return { file };
  const value = node.type === 'JSXExpressionContainer' ? node.expression : node;
  const name = value.type === 'Identifier' ? value.name : value.type === 'JSXElement' ? jsxName(value) : undefined;
  let specifier = name ? file.imports.get(name) : undefined;
  const declaration = name && !specifier ? componentDeclaration(file, name) : undefined;
  visit(declaration ?? value, (child) => {
    if (child.type === 'CallExpression' && child.callee.type === 'Import') specifier ??= literal(child.arguments[0]);
  });
  const target = specifier ? resolve(file.filename, specifier) : undefined;
  const imported = target ? files.get(target) : undefined;
  if (imported) return { file: imported, view: defaultView(imported) };
  return { file, view: declaration ?? value };
}

export async function analyzeSource(input: string, options: { id?: string; title?: string; maxPages?: number } = {}) {
  const root = path.resolve(input);
  const files = new Map<string, SourceFile>();
  const notes = ['静态声明分析。动态路由参数、运行时权限和异步数据状态可用 URL 模式补采。'];
  let skipped = 0;
  async function scan(dir: string) {
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (files.size >= 2500) return;
      if (entry.name.startsWith('.') || IGNORE.has(entry.name)) continue;
      const filename = path.join(dir, entry.name);
      if (entry.isDirectory()) await scan(filename);
      if (!entry.isFile() || !SOURCE_EXT.test(entry.name) || /\.(?:test|spec|d)\.[cm]?[jt]sx?$/i.test(entry.name)) continue;
      if ((await stat(filename)).size > 1_000_000) { skipped += 1; continue; }
      const raw = await readFile(filename, 'utf8');
      const vue = filename.endsWith('.vue');
      const template = vue ? /<template\b[^>]*>([\s\S]*)<\/template>/i.exec(raw)?.[1] :
        /\.html?$/i.test(filename) ? raw : undefined;
      const content = vue ? [...raw.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((item) => item[1]).join('\n') : raw;
      const file: SourceFile = { filename, content, nodes: [], template, imports: new Map() };
      if (vue || template === undefined) {
        try {
          file.nodes = parse(content, { sourceType: 'unambiguous',
            plugins: /\.([cm]?ts)$/.test(filename) ? ['typescript'] : ['typescript', 'jsx'] }).program.body;
          for (const item of file.nodes) {
            if (item.type !== 'ImportDeclaration') continue;
            for (const local of item.specifiers) file.imports.set(local.local.name, item.source.value);
          }
        } catch { skipped += 1; }
      }
      files.set(filename, file);
    }
  }
  await scan(root);
  if (files.size >= 2500) notes.push('达到源码文件扫描上限 2500');
  if (skipped) notes.push(`${skipped} 个文件因体积或语法未能完成解析`);

  const resolve: Resolver = (file, specifier) => {
    const base = specifier.startsWith('@/') ? path.join(root, 'src', specifier.slice(2)) :
      specifier.startsWith('.') ? path.resolve(path.dirname(file), specifier) : undefined;
    if (base) return [base, ...COMPONENT_EXT.flatMap((ext) => [base + ext, path.join(base, 'index' + ext)])]
      .find((candidate) => files.has(candidate));
  };
  const routes = new Map<string, Route>();
  const navigation: Navigation[] = [];
  function readMenu(node: Node): Navigation | undefined {
    const label = literal(property(node, 'label')) ?? literal(property(node, 'title'));
    if (!label?.trim()) return;
    const href = literal(property(node, 'href')) ?? literal(property(node, 'path')) ?? literal(property(node, 'to'));
    const childList = property(node, 'children') ?? property(node, 'items');
    const children = childList?.type === 'ArrayExpression' ? childList.elements.flatMap((item) => item ? readMenu(item) ?? [] : []) : [];
    if (href || children.length) return { label, href, children };
  }
  for (const file of files.values()) {
    function read(node: Node, parent?: string) {
      if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' &&
          /menu|nav/i.test(node.id.name) && node.init?.type === 'ArrayExpression') {
        navigation.push(...node.init.elements.flatMap((item) => item ? readMenu(item) ?? [] : []));
      }
      if (node.type === 'JSXElement' && jsxName(node) === 'Route') {
        const value = literal(attr(node, 'path')?.value) ?? (attr(node, 'index') ? '' : undefined);
        const route = value === undefined ? parent : combineRoute(parent, value);
        const element = attr(node, 'element')?.value ?? attr(node, 'Component')?.value;
        if (route && value !== undefined) routes.set(route, { route, parentRoute: parent,
          title: literal(attr(node, 'title')?.value), ...componentRoute(element ?? undefined, file, resolve, files) });
        node.children.forEach((child) => read(child, route));
        return;
      }
      if (node.type === 'ObjectExpression') {
        const routePath = literal(property(node, 'path'));
        const component = property(node, 'component') ?? property(node, 'Component') ??
          property(node, 'element') ?? property(node, 'lazy');
        const nested = property(node, 'children');
        const index = property(node, 'index');
        if ((routePath !== undefined || index?.type === 'BooleanLiteral' && index.value) &&
            (component || nested?.type === 'ArrayExpression' || property(node, 'redirect'))) {
          const route = combineRoute(parent, routePath ?? '');
          const title = literal(property(property(node, 'meta'), 'title')) ?? literal(property(node, 'title')) ??
            literal(property(node, 'name'));
          routes.set(route, { route, title, parentRoute: parent, ...componentRoute(component, file, resolve, files) });
          if (nested) read(nested, route);
          return;
        }
      }
      children(node).forEach((child) => read(child, parent));
    }
    file.nodes.forEach((node) => read(node));
  }

  const useFileRoutes = routes.size === 0;
  for (const file of files.values()) {
    const filename = path.relative(root, file.filename).split(path.sep).join('/');
    let route: string | undefined;
    if (/\.html?$/i.test(filename)) {
      route = filename.endsWith('index.html') ? '/' + filename.slice(0, -'index.html'.length).replace(/\/$/, '') : '/' + filename;
    } else if (useFileRoutes || /(?:^|\/)app\//.test(filename)) {
      const match = /^(?:src\/)?(?:app\/(.*\/)?page|pages\/(?!_)(.+))\.(?:[jt]sx?|vue)$/.exec(filename);
      if (match) route = combineRoute(undefined, (match[1] ?? match[2] ?? '').replace(/(?:^|\/)index$/, '')
        .split('/').filter((part) => !part.startsWith('(')).join('/'));
    }
    if (route && !routes.has(route)) routes.set(route, { route, file, view: defaultView(file) });
  }

  if (!routes.size) {
    const entry = [...files.values()].find(({ filename }) => /(?:^|[\\/])App\.(?:tsx?|jsx?|vue)$/i.test(filename));
    if (entry) routes.set('/', { route: '/', file: entry, view: defaultView(entry) });
  }

  const limit = options.maxPages ?? 250;
  if (routes.size > limit) notes.push(`达到源码页面上限 ${limit}`);
  const patterns = [...routes.keys()].filter((route) => /(?:^|\/)(?::\w|\[|\*)/.test(route))
    .map((route) => [route, routePattern(route)] as const);
  const scans: PageScan[] = [...routes.values()].slice(0, limit).map(({ route, title, file, view, parentRoute }) => {
    const base = new URL(route.startsWith('//') ? '/' : route, 'https://source.invalid');
    const capture = analyzeHtml(renderMarkup(file, files, resolve, view), title || route);
    const makeRelative = (file: string) => path.relative(root, file).split(path.sep).join('/');
    return {
      route, title, parentRoute, sourceFile: makeRelative(file.filename),
      captures: [capture], transitions: [],
      resolveLink: (href) => {
        const target = webLink(base, href);
        if (!target) return;
        const pathname = browserRoute(target);
        return routes.has(pathname) ? pathname : patterns.find(([, pattern]) => pattern.test(pathname))?.[0] ?? pathname;
      },
    };
  });
  const scansByRoute = new Map(scans.map((scan) => [scan.route, scan]));
  for (const scan of scans) {
    let ancestor = scan.parentRoute;
    const visited = new Set([scan.route]);
    while (ancestor && !visited.has(ancestor)) {
      visited.add(ancestor);
      const layout = scansByRoute.get(ancestor)?.captures[0];
      if (layout) {
        scan.captures[0].header ??= layout.header;
        // Route-local hrefs must resolve relative to the layout that declared them.
        const layoutScan = scansByRoute.get(ancestor)!;
        function toAbsolute(items: Navigation[]): Navigation[] {
          return items.map(({ label, href, children }) => ({
            label, href: href ? layoutScan.resolveLink(href) : undefined,
            children: children ? toAbsolute(children) : undefined,
          }));
        }
        if (!scan.captures[0].navigation.length) scan.captures[0].navigation = toAbsolute(layout.navigation);
      }
      ancestor = routes.get(ancestor)?.parentRoute;
    }
  }
  return buildResult({ mode: 'source', path: root }, scans, notes, { ...options, navigation });
}
