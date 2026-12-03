import { describe, expect, it } from 'vitest';
import { buildExplorationAgentPrompt } from '../explorationPrompt';

describe('buildExplorationAgentPrompt 标准 Agent 探索指令', () => {
  it('包含主题、想法、目标页面、方案数、批次文件路径与 JSON 结构', () => {
    const prompt = buildExplorationAgentPrompt({
      batchId: 'exp-abc123',
      title: '首页数据概览区探索',
      idea: '想在账号归属首页加一块数据概览区，既能快速看出总量和异常，又能直接下钻到明细。',
      targetPageId: 'account-claim',
      targetSlotId: 'slot-overview',
      variantCount: 4,
      healthUrl: 'http://127.0.0.1:4188/api/health',
    });

    expect(prompt).toContain('【探索主题】首页数据概览区探索');
    expect(prompt).toContain('【模糊想法】想在账号归属首页加一块数据概览区');
    expect(prompt).toContain('【目标页面】account-claim');
    expect(prompt).toContain('【目标槽位】slot-overview');
    expect(prompt).toContain('恰好产出 4 套候选方案');
    expect(prompt).toContain('v1、v2、v3、v4');
    expect(prompt).toContain('http://127.0.0.1:4188/api/health 的 workspaceDir');
    expect(prompt).toContain('该工作区的 explorations/exp-abc123.json');
    expect(prompt).toContain('--exploration exp-abc123');
    expect(prompt).not.toContain('workspace-demo/explorations/');
    expect(prompt).toContain('"id": "exp-abc123"');
    expect(prompt).toContain('可独立勾选');
    expect(prompt).toContain('不要修改 pages/ 下的页面文件');
    expect(prompt).not.toContain('undefined');
  });

  it('未指定槽位时不输出目标槽位行，缺省标题使用「未命名探索」', () => {
    const prompt = buildExplorationAgentPrompt({
      batchId: 'exp-1',
      title: '   ',
      idea: '做一个更紧凑的看板',
      targetPageId: 'account-control',
      variantCount: 3,
    });

    expect(prompt).toContain('【探索主题】未命名探索');
    expect(prompt).not.toContain('【目标槽位】');
    expect(prompt).toContain('恰好产出 3 套候选方案');
  });
});
