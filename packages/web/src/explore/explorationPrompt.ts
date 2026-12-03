import { API_ROUTES } from '@fk/shared';

export interface AgentExplorationPromptInput {
  batchId: string;
  title: string;
  idea: string;
  targetPageId: string;
  targetSlotId?: string;
  variantCount: number;
  healthUrl?: string;
}

export function buildExplorationAgentPrompt(input: AgentExplorationPromptInput): string {
  const variantCount = Math.min(8, Math.max(1, Math.trunc(input.variantCount) || 3));
  const variantIds = Array.from({ length: variantCount }, (_, index) => `v${index + 1}`).join('、');
  const title = input.title.trim() || '未命名探索';
  const idea = input.idea.trim();
  const targetPageId = input.targetPageId.trim();
  const targetSlotId = input.targetSlotId?.trim();
  const lines = [
    '请用 fk-prototype 工作台为这条需求产出可并排比较的候选模块。',
    '',
    `【探索主题】${title}`,
    `【模糊想法】${idea}`,
    `【目标页面】${targetPageId}`,
  ];
  if (targetSlotId) lines.push(`【目标槽位】${targetSlotId}`);
  lines.push(
    '',
    '【准备】',
    '先读项目内 skills/fk-prototype-html/SKILL.md 的「方案探索」和积木参考。',
    `从 ${input.healthUrl ?? API_ROUTES.health} 的 workspaceDir 确认当前打开的工作区，读其中的 project.json 与目标页面。`,
    `批次文件位于该工作区的 explorations/${input.batchId}.json，保留已有批次元数据。`,
    '',
    '【产出要求】',
    `1. 恰好产出 ${variantCount} 套候选方案，variantId 依次为 ${variantIds}。各方案沿用同一业务样例，分别体现不同的信息优先级或操作路径，summary 一句话说明取舍。`,
    '2. 每套方案包含 2~4 个可独立勾选的顶层模块。优先复用原生积木，每个 block.id 在批次内唯一。',
    '3. 有绑定依赖的模块一起放进同一个 GridContainer，或者引用目标页面已有的稳定 id。',
    '4. 只写探索批次文件，不要修改 pages/ 下的页面文件。用户在拼装篮选择后合入。',
    `5. 写入后运行 node skills/fk-prototype-html/scripts/validate-project.mjs "<工作区>" --exploration ${input.batchId}，再打开「方案探索」检查候选是否出现。`,
    '',
    '【批次结构示意】',
    JSON.stringify({
      id: input.batchId, title, prompt: idea, targetPageId,
      ...(targetSlotId ? { targetSlotId } : {}),
      variants: [{ variantId: 'v1', label: '方案 A', summary: '一句话说明取舍', blocks: [] }],
      createdAt: '填入 ISO 时间',
    }, null, 2),
  );
  return lines.join('\n');
}
