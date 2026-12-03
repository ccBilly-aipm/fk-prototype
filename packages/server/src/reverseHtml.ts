import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { ReverseSection } from '@fk/shared';

type Parent = DefaultTreeAdapterTypes.ParentNode;
type Child = DefaultTreeAdapterTypes.ChildNode;
type Element = DefaultTreeAdapterTypes.Element;

const isElement = (node: Child): node is Element => 'tagName' in node;
const elements = (node: Parent) => node.childNodes.filter(isElement);
const textOf = (node: Child): string =>
  'value' in node ? node.value : 'childNodes' in node ? node.childNodes.map(textOf).join('') : '';
const attr = (node: Element, name: string) => node.attrs.find((item) => item.name === name)?.value;
const plain = (node: Element) => node.childNodes.every((child) => child.nodeName === '#text');

function simpleTable(table: Element): ReverseSection | undefined {
  if (table.attrs.length || elements(table).some((child) => !['thead', 'tbody'].includes(child.tagName))) return;
  const rows = elements(table).flatMap(elements);
  const heading = rows[0];
  if (!heading || rows.some((row) => row.tagName !== 'tr' || row.attrs.length)) return;
  const headers = elements(heading);
  if (!headers.length || headers.some((cell) => cell.tagName !== 'th' || cell.attrs.length || !plain(cell))) return;
  const body = rows.slice(1).map(elements);
  if (body.some((row) => row.length !== headers.length || row.some((cell) =>
    cell.tagName !== 'td' || cell.attrs.length || !plain(cell),
  ))) return;
  const columns = headers.map((cell, index) => ({
    id: `col-${index + 1}`, key: `col-${index + 1}`, title: textOf(cell).trim(), type: 'text',
  }));
  return { type: 'DataTable', props: {
    columns, showPagination: false,
    rows: body.map((row, index) => ({
      id: `row-${index + 1}`,
      cells: Object.fromEntries(row.map((cell, col) => [columns[col]!.key, textOf(cell).trim()])),
    })),
  } };
}

function htmlSection(node: Element): ReverseSection | undefined {
  const title = textOf(node).trim();
  if (node.tagName === 'h1' && title && plain(node) && !node.attrs.length) {
    return { type: 'PageHeader', props: { title } };
  }
  if (node.tagName === 'table') return simpleTable(node);
  const type = attr(node, 'data-fk-type');
  const propsText = attr(node, 'data-fk-props');
  if (type && propsText) {
    try {
      const props: unknown = JSON.parse(propsText);
      if (typeof props === 'object' && props !== null && !Array.isArray(props)) {
        return { type, id: attr(node, 'id') || undefined, props: props as Record<string, unknown> };
      }
    } catch {
      // Keep invalid annotations as original HTML.
    }
  }
}

export function readReverseHtml(html: string): { title?: string; blocks: ReverseSection[] } {
  const document = parse(html, { sourceCodeLocationInfo: true, scriptingEnabled: false });
  const root = elements(document).find((node) => node.tagName === 'html');
  const head = root && elements(root).find((node) => node.tagName === 'head');
  const body = root && elements(root).find((node) => node.tagName === 'body');
  const titleNode = head && elements(head).find((node) => node.tagName === 'title');
  const heading = body && elements(body).flatMap((node) => node.tagName === 'main' ? elements(node) : [node])
    .find((node) => node.tagName === 'h1');
  const title = (titleNode && textOf(titleNode).trim()) || (heading && textOf(heading).trim()) || undefined;
  const fallback = [{ type: 'free-html', html }];
  if (!body || body.attrs.length || root?.attrs.some((item) => !['lang', 'dir'].includes(item.name))
      || head && elements(head).some((node) => !['meta', 'title'].includes(node.tagName))) {
    return { title, blocks: fallback };
  }
  const main = elements(body)[0];
  let content = body.childNodes;
  if (main?.tagName === 'main' && !main.attrs.length &&
      content.every((node) => node === main || ('value' in node && !node.value.trim()))) {
    content = main.childNodes;
  }
  const blocks: ReverseSection[] = [];
  for (const node of content) {
    if ('value' in node && !node.value.trim()) continue;
    const location = node.sourceCodeLocation;
    if (!location) return { title, blocks: fallback };
    const original = html.slice(location.startOffset, location.endOffset);
    const mapped = isElement(node) ? htmlSection(node) : undefined;
    blocks.push(mapped ? { ...mapped, html: original } : { type: 'free-html', html: original });
  }
  return { title, blocks: blocks.some((block) => block.type !== 'free-html') ? blocks : fallback };
}
