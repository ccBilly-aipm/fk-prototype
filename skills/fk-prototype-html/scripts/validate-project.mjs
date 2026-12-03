#!/usr/bin/env node
// fk-prototype-html · 工作区结构与引用完整性校验（零依赖）
import path from 'node:path';
import { FkError, formatReport, validateProject } from './lib/project.mjs';

const USAGE = `用法：node scripts/validate-project.mjs <workspace-dir> [选项]

校验 app-shell.json、site-tree.json、pages/*.json 的结构与引用完整性。

选项：
  --strict     将 warning 视为 error（退出码 1）
  --exploration <id>  额外校验指定批次、目标页面和候选积木
  --json       以 JSON 输出完整报告（便于 CI / smoke-test 解析）
  -h, --help   显示帮助

退出码：0 通过；1 存在 error；2 参数 / 工作区错误`;

function parseArgs(argv) {
  const options = { workspace: '', strict: false, json: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '-h' || arg === '--help') options.help = true;
    else if (arg === '--strict') options.strict = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--exploration') {
      const id = argv[++index];
      if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('--exploration 需要有效批次 id');
      options.exploration = id;
    }
    else if (arg.startsWith('-')) throw new Error(`未知选项：${arg}`);
    else if (!options.workspace) options.workspace = arg;
    else throw new Error(`多余参数：${arg}`);
  }
  if (!options.workspace) options.workspace = '.';
  return options;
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
    const result = validateProject(options.workspace, options);
    if (options.json) {
      process.stdout.write(
        `${JSON.stringify(
          {
            ok: result.ok,
            workspace: path.resolve(options.workspace),
            strict: options.strict,
            stats: result.stats,
            errors: result.report.errors,
            warnings: result.report.warnings,
          },
          null,
          2,
        )}\n`,
      );
    } else {
      process.stdout.write(`[fk-prototype] validate: ${path.resolve(options.workspace)}\n`);
      process.stdout.write(`${formatReport(result.report, result.stats, result.root)}\n`);
    }
    process.exitCode = result.ok ? 0 : 1;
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
