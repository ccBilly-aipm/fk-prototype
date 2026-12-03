#!/usr/bin/env node
// fk-prototype-html · 单文件可交互原型 HTML 编译（零依赖）
import fs from 'node:fs';
import path from 'node:path';
import { FkError, formatReport, validateProject } from './lib/project.mjs';
import { buildPrototypeHtml } from './lib/render.mjs';

const USAGE = `用法：node scripts/build-prototype-html.mjs <workspace-dir> [选项]

读取 app-shell.json、site-tree.json 与 pages/*.json，编译单文件可交互原型 HTML。
产物内置：固定顶栏、可折叠侧边栏切页、子容器自适应布局、Tab 切换、
Modal/Drawer、Dropdown 下拉、Tooltip 悬浮窗、Excel 按钮下载 CSV。

选项：
  -o, --out <file>      输出文件路径（默认 <workspace>/dist/prototype.html）
  --variant <variantId> 指定页面优先渲染的变体 id（默认 activeVariantId）
  --strict              将校验 warning 视为 error，存在 warning 即失败
  --json                以 JSON 输出构建摘要
  -h, --help            显示帮助

退出码：0 编译成功；1 校验失败或产物完整性异常；2 参数 / 工作区错误`;

function parseArgs(argv) {
  const options = { workspace: '', out: '', variantId: '', strict: false, json: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '-h' || arg === '--help') options.help = true;
    else if (arg === '--strict') options.strict = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '-o' || arg === '--out') {
      const value = argv[index + 1];
      if (!value || value.startsWith('-')) throw new Error(`${arg} 需要一个文件路径`);
      options.out = value;
      index += 1;
    } else if (arg === '--variant') {
      const value = argv[index + 1];
      if (!value || value.startsWith('-')) throw new Error('--variant 需要一个变体 id');
      options.variantId = value;
      index += 1;
    } else if (arg.startsWith('-')) throw new Error(`未知选项：${arg}`);
    else if (!options.workspace) options.workspace = arg;
    else throw new Error(`多余参数：${arg}`);
  }
  if (!options.workspace) options.workspace = '.';
  return options;
}

function checkHtmlIntegrity(html) {
  const problems = [];
  if (!html.startsWith('<!doctype html>')) problems.push('缺少 <!doctype html> 声明');
  if (!html.includes('</html>')) problems.push('缺少 </html> 收尾');
  if (!html.includes('id="fk-data"')) problems.push('缺少 fk-data 数据块');
  if (!html.includes('data-fk-runtime')) problems.push('缺少运行时脚本');
  if (!html.includes('class="fk-app"') && !html.includes('fk-app ')) problems.push('缺少 fk-app 根节点');
  const divOpen = (html.match(/<div\b/g) || []).length;
  const divClose = (html.match(/<\/div>/g) || []).length;
  if (divOpen !== divClose) problems.push(`div 标签不平衡：${divOpen} 开 / ${divClose} 关`);
  const scriptOpen = (html.match(/<script\b/g) || []).length;
  const scriptClose = (html.match(/<\/script>/g) || []).length;
  if (scriptOpen !== scriptClose) problems.push(`script 标签不平衡：${scriptOpen} 开 / ${scriptClose} 关`);
  const dataMatch = html.match(/<script type="application\/json" id="fk-data">([\s\S]*?)<\/script>/);
  if (!dataMatch) {
    problems.push('无法解析 fk-data 数据块');
  } else {
    try {
      const data = JSON.parse(dataMatch[1]);
      if (!Array.isArray(data.pages) || data.pages.length === 0) problems.push('fk-data.pages 为空');
      if (!Array.isArray(data.interactions)) problems.push('fk-data.interactions 缺失');
      if (!data.excel || typeof data.excel !== 'object') problems.push('fk-data.excel 缺失');
    } catch (error) {
      problems.push(`fk-data 不是合法 JSON：${error.message}`);
    }
  }
  return problems;
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }

  try {
    const result = validateProject(options.workspace, { strict: options.strict });
    if (!result.ok) {
      process.stderr.write(`[fk-prototype] validate: ${result.root}\n`);
      process.stderr.write(`${formatReport(result.report, result.stats, result.root)}\n`);
      process.stderr.write('[fk-prototype] 校验未通过，已终止编译。请先修复上述 error。\n');
      process.exitCode = 1;
      return;
    }

    const built = buildPrototypeHtml(result, { variantId: options.variantId });
    const problems = checkHtmlIntegrity(built.html);
    if (problems.length > 0) {
      process.stderr.write(`[fk-prototype] 产物完整性检查失败：\n${problems.map((item) => `  - ${item}`).join('\n')}\n`);
      process.exitCode = 1;
      return;
    }

    const outFile = path.resolve(options.out || path.join(result.root, 'dist', 'prototype.html'));
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, built.html, 'utf8');
    const bytes = Buffer.byteLength(built.html, 'utf8');

    if (options.json) {
      process.stdout.write(
        `${JSON.stringify(
          {
            ok: true,
            workspace: result.root,
            output: outFile,
            bytes,
            stats: built.stats,
            validation: { errors: 0, warnings: result.report.warnings.length },
          },
          null,
          2,
        )}\n`,
      );
    } else {
      process.stdout.write(`[fk-prototype] build: ${result.root}\n`);
      process.stdout.write(
        `pages ${built.stats.pageCount} · blocks ${built.stats.blockCount} · interactions ${built.stats.interactionCount} · overlays ${built.stats.overlayCount}（占位 ${built.stats.syntheticOverlayCount}） · excel ${built.stats.excelCount} · warnings ${result.report.warnings.length}\n`,
      );
      process.stdout.write(`output: ${outFile} (${(bytes / 1024).toFixed(1)} KB)\n`);
      process.stdout.write(`PASS 单文件原型已生成，可直接双击打开。\n`);
    }
    process.exitCode = 0;
  } catch (error) {
    if (error instanceof FkError) {
      process.stderr.write(`[fk-prototype] ${error.code}: ${error.message}\n`);
    } else {
      process.stderr.write(`[fk-prototype] 未预期错误：${error && error.stack ? error.stack : error}\n`);
    }
    process.exitCode = 2;
  }
}

main();
