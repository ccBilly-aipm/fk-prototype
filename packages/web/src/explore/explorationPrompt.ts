export interface AgentExplorationPromptInput {
  batchId: string;
  title: string;
  idea: string;
  targetPageId: string;
  targetSlotId?: string;
  variantCount: number;
}

export function buildExplorationAgentPrompt(input: AgentExplorationPromptInput): string {
  const variantCount = Math.min(8, Math.max(1, Math.trunc(input.variantCount) || 3));
  const variantIds = Array.from({ length: variantCount }, (_, index) => `v${index + 1}`).join('、');
  const title = input.title.trim() || '未命名探索';
  const idea = input.idea.trim();
  const targetPageId = input.targetPageId.trim();
  const targetSlotId = input.targetSlotId?.trim();
  const lines = [
    '你是 HTML 原型工作台的 AI 多方案探索助手。请围绕下面的模糊想法，并行产出多套结构明显不同的候选方案并落盘。',
    '',
    `【探索主题】${title}`,
    `【模糊想法】${idea}`,
    `【目标页面】${targetPageId}`,
  ];
  if (targetSlotId) lines.push(`【目标槽位】${targetSlotId}`);
  lines.push(
    '',
    '【产出要求】',
    `1. 恰好产出 ${variantCount} 套候选方案，variantId 依次为 ${variantIds}，label 形如「方案 A · 一句话风格名」，summary 用一句话说明取舍。`,
    '2. 每套方案包含 2~4 个可独立勾选的顶层模块（blocks），模块在方案内按顺序编号为模块 1、2、3…。',
    '3. 每个 block.id 必须全局唯一（建议 v1-kpi、v2-table 这种前缀），type 使用工作台已有的积木类型，props 结构与 @fk/shared 的 BlockNode 一致。',
    '4. 模块之间保持可独立拼装：不要跨模块依赖同一个内部 id，也不要把多个模块塞进同一个 GridContainer。',
    '5. 只写探索批次文件，不要修改 pages/ 下的页面文件；目标页面只由用户在前端拼装篮确认合入。',
    '',
    '【落盘文件】',
    `workspace-demo/explorations/${input.batchId}.json`,
    '',
    '【JSON 结构（禁止注释）】',
    '{',
    `  "id": "${input.batchId}",`,
    `  "title": "${title}",`,
    '  "prompt": "原始模糊想法",',
    `  "targetPageId": "${targetPageId}",`,
    '  "variants": [',
    '    { "variantId": "v1", "label": "方案 A · …", "summary": "…", "blocks": [ /* BlockNode 列表 */ ] }',
    '  ],',
    '  "createdAt": "ISO 时间"',
    '}',
  );
  return lines.join('\n');
}
