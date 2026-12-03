import type { InteractionRule, SiteTreeNode } from '@fk/shared';

export const SITE_NODE_WIDTH = 184;
export const SITE_NODE_HEIGHT = 48;
export const SITE_NODE_X_GAP = 88;
export const SITE_NODE_Y_GAP = 18;
const ROOT_GAP = 36;

export interface SiteLayoutNode {
  node: SiteTreeNode;
  depth: number;
  parentId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SiteLayoutLink {
  parentId: string;
  childId: string;
  path: string;
}

export interface SiteTreeLayout {
  nodes: SiteLayoutNode[];
  byId: Map<string, SiteLayoutNode>;
  links: SiteLayoutLink[];
  width: number;
  height: number;
}

export interface InteractionLayout {
  rule: InteractionRule;
  source: SiteLayoutNode;
  target: SiteLayoutNode;
  path: string;
  badgeX: number;
  badgeY: number;
}

function treeLinkPath(parent: SiteLayoutNode, child: SiteLayoutNode): string {
  const x1 = parent.x + parent.width;
  const y1 = parent.y + parent.height / 2;
  const x2 = child.x;
  const y2 = child.y + child.height / 2;
  const midX = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
}

// 思维导图式横排布局：叶子按顺序纵向排开，父节点垂直居中于首尾子节点
export function buildSiteTreeLayout(
  nodes: SiteTreeNode[],
  collapsed: ReadonlySet<string> = new Set(),
): SiteTreeLayout {
  const placed: SiteLayoutNode[] = [];
  let cursor = 0;

  const layoutNode = (node: SiteTreeNode, depth: number, parentId: string | null): SiteLayoutNode => {
    const visibleChildren = collapsed.has(node.id) ? [] : node.children ?? [];
    const layout: SiteLayoutNode = {
      node,
      depth,
      parentId,
      x: depth * (SITE_NODE_WIDTH + SITE_NODE_X_GAP),
      y: 0,
      width: SITE_NODE_WIDTH,
      height: SITE_NODE_HEIGHT,
    };
    if (visibleChildren.length === 0) {
      layout.y = cursor;
      cursor += SITE_NODE_HEIGHT + SITE_NODE_Y_GAP;
    } else {
      const childLayouts = visibleChildren.map((child) => layoutNode(child, depth + 1, node.id));
      const first = childLayouts[0]!;
      const last = childLayouts[childLayouts.length - 1]!;
      layout.y = (first.y + last.y) / 2;
    }
    placed.push(layout);
    return layout;
  };

  for (const root of nodes) {
    layoutNode(root, 0, null);
    cursor += ROOT_GAP;
  }

  const byId = new Map(placed.map((entry) => [entry.node.id, entry]));
  const links: SiteLayoutLink[] = [];
  for (const entry of placed) {
    const parent = entry.parentId ? byId.get(entry.parentId) : undefined;
    if (!parent) continue;
    links.push({
      parentId: parent.node.id,
      childId: entry.node.id,
      path: treeLinkPath(parent, entry),
    });
  }

  const width = placed.reduce((max, entry) => Math.max(max, entry.x + entry.width), 0);
  const height = placed.reduce((max, entry) => Math.max(max, entry.y + entry.height), 0);
  return { nodes: placed, byId, links, width, height };
}

const BEND = SITE_NODE_X_GAP / 4;
const GAP_MID = SITE_NODE_X_GAP / 2;
// 徽章按「点击 → 切页」这类标签估算的占位盒，用于避让节点和其他徽章
const BADGE_HALF_WIDTH = 52;
const BADGE_HALF_HEIGHT = 11;
const LANE_MARGIN = 14;
const VERTICAL_SHIFTS = Array.from({ length: 10 }, (_, index) => {
  const step = 24 * (index + 1);
  return index % 2 === 0 ? step : -step;
});
const HORIZONTAL_SHIFTS = Array.from({ length: 6 }, (_, index) => {
  const step = 32 * (index + 1);
  return index % 2 === 0 ? step : -step;
});

interface BadgePoint {
  x: number;
  y: number;
}

function hitsNode(point: BadgePoint, nodes: SiteLayoutNode[]): boolean {
  return nodes.some(
    (entry) =>
      point.x + BADGE_HALF_WIDTH > entry.x &&
      point.x - BADGE_HALF_WIDTH < entry.x + entry.width &&
      point.y + BADGE_HALF_HEIGHT > entry.y &&
      point.y - BADGE_HALF_HEIGHT < entry.y + entry.height,
  );
}

// 依次尝试候选偏移，返回第一个不压节点、不压已放置徽章的位置
function placeBadge(
  base: BadgePoint,
  shifts: BadgePoint[],
  nodes: SiteLayoutNode[],
  taken: BadgePoint[],
): BadgePoint {
  const candidates = [{ x: 0, y: 0 }, ...shifts];
  const hit = (point: BadgePoint) =>
    hitsNode(point, nodes) ||
    taken.some(
      (item) =>
        Math.abs(item.x - point.x) < BADGE_HALF_WIDTH * 2 + 8 &&
        Math.abs(item.y - point.y) < BADGE_HALF_HEIGHT * 2 + 6,
    );
  const shift = candidates.find((item) => !hit({ x: base.x + item.x, y: base.y + item.y })) ?? {
    x: 0,
    y: 0,
  };
  const point = { x: base.x + shift.x, y: base.y + shift.y };
  taken.push(point);
  return point;
}

// 跨列连线在中间列寻找一条不穿过节点的水平通道，优先沿用来源节点所在行
function pickLane(y1: number, y2: number, intermediate: SiteLayoutNode[]): number {
  const clear = (y: number) =>
    intermediate.every((entry) => y - LANE_MARGIN >= entry.y + entry.height || y + LANE_MARGIN <= entry.y);
  const candidates = [y1, y2];
  let prevBottom = Number.NEGATIVE_INFINITY;
  for (const entry of [...intermediate].sort((a, b) => a.y - b.y)) {
    if (entry.y - prevBottom > LANE_MARGIN * 2) {
      candidates.push(prevBottom === Number.NEGATIVE_INFINITY ? entry.y - LANE_MARGIN - 12 : (prevBottom + entry.y) / 2);
    }
    prevBottom = entry.y + entry.height;
  }
  if (intermediate.length) candidates.push(prevBottom + LANE_MARGIN + 12);
  return (
    candidates
      .filter(clear)
      .sort((a, b) => Math.abs(a - y1) - Math.abs(b - y1))[0] ?? (y1 + y2) / 2
  );
}

export function buildInteractionLayouts(
  interactions: InteractionRule[],
  byId: Map<string, SiteLayoutNode>,
): InteractionLayout[] {
  const result: InteractionLayout[] = [];
  const nodes = Array.from(byId.values());
  const taken: BadgePoint[] = [];
  const detourLanes = new Map<number, number>();
  for (const rule of interactions) {
    const source = byId.get(rule.sourceNodeId);
    if (!source) continue;
    const target = byId.get(rule.targetNodeId ?? rule.sourceNodeId);
    if (!target) continue;

    const x1 = source.x + source.width;
    const y1 = source.y + source.height / 2;

    if (source.node.id === target.node.id) {
      const loop = placeBadge({ x: x1 + 62, y: y1 - 26 }, VERTICAL_SHIFTS.map((y) => ({ x: 0, y })), nodes, taken);
      result.push({
        rule,
        source,
        target,
        path: `M ${x1} ${y1 - 10} C ${x1 + 64} ${y1 - 44}, ${x1 + 64} ${y1 + 44}, ${x1 + 6} ${y1 + 10}`,
        badgeX: loop.x,
        badgeY: loop.y,
      });
      continue;
    }

    const x2 = target.x;
    const y2 = target.y + target.height / 2;
    const verticalShifts = VERTICAL_SHIFTS.map((y) => ({ x: 0, y }));

    // 目标在来源左侧或同列：走右侧的一条独立竖向通道，圆角直角折回目标右边缘
    if (x2 < x1 - 1) {
      const columnRight = Math.max(x1, target.x + target.width);
      const laneIndex = detourLanes.get(columnRight) ?? 0;
      detourLanes.set(columnRight, laneIndex + 1);
      const lane = columnRight + 30 + 22 * laneIndex;
      const radius = Math.min(BEND, Math.abs(y2 - y1) / 2);
      const sign = y2 >= y1 ? 1 : -1;
      const badge = placeBadge({ x: lane, y: (y1 + y2) / 2 }, verticalShifts, nodes, taken);
      result.push({
        rule,
        source,
        target,
        path:
          `M ${x1} ${y1} H ${lane - radius} Q ${lane} ${y1} ${lane} ${y1 + radius * sign} ` +
          `V ${y2 - radius * sign} Q ${lane} ${y2} ${lane - radius} ${y2} H ${x2 + target.width}`,
        badgeX: badge.x,
        badgeY: badge.y,
      });
      continue;
    }

    // 相邻列：连线只经过列间空隙，徽章落在连线拐点上
    if (x2 - x1 <= SITE_NODE_X_GAP + 1) {
      const badge = placeBadge({ x: (x1 + x2) / 2, y: (y1 + y2) / 2 }, verticalShifts, nodes, taken);
      result.push({
        rule,
        source,
        target,
        path:
          `M ${x1} ${y1} C ${x1 + BEND} ${y1}, ${badge.x - BEND} ${badge.y}, ${badge.x} ${badge.y} ` +
          `C ${badge.x + BEND} ${badge.y}, ${x2 - BEND} ${y2}, ${x2} ${y2}`,
        badgeX: badge.x,
        badgeY: badge.y,
      });
      continue;
    }

    // 跨多列：先沿水平通道横穿中间列，再在目标前列的空隙里转向目标
    const intermediate = nodes.filter(
      (entry) => entry !== source && entry.x + entry.width > x1 + 1 && entry.x < x2 - 1,
    );
    const lane = pickLane(y1, y2, intermediate);
    const laneStart = x1 + GAP_MID;
    const laneEnd = x2 - GAP_MID;
    const badge = placeBadge(
      { x: (laneStart + laneEnd) / 2, y: lane },
      [
        ...HORIZONTAL_SHIFTS.map((x) => ({ x, y: 0 })),
        ...verticalShifts,
      ],
      nodes,
      taken,
    );
    result.push({
      rule,
      source,
      target,
      path:
        `M ${x1} ${y1} L ${x1 + BEND} ${y1} ` +
        `C ${x1 + BEND * 2} ${y1}, ${laneStart - BEND} ${lane}, ${laneStart} ${lane} ` +
        `L ${laneEnd} ${lane} C ${laneEnd + BEND} ${lane}, ${x2 - BEND} ${y2}, ${x2} ${y2}`,
      badgeX: badge.x,
      badgeY: badge.y,
    });
  }
  return result;
}

export function collectCollapsibleIds(nodes: SiteTreeNode[]): string[] {
  const ids: string[] = [];
  const walk = (list: SiteTreeNode[]) => {
    for (const node of list) {
      if (node.children?.length) {
        ids.push(node.id);
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return ids;
}
