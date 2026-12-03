import { spawn, spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');
const PID_FILE = path.join(ROOT_DIR, '.fk-server.pid');
const LOCK_FILE = path.join(ROOT_DIR, '.fk-launcher.lock');
const LOG_FILE = path.join(ROOT_DIR, '.fk-server.log');
const SERVER_ENTRY = path.join(ROOT_DIR, 'packages', 'server', 'dist', 'index.js');

// 独立桌面启动模式默认使用 4174，避免与开发态 npm run dev (4173/5173) 冲突
const DEFAULT_LAUNCH_PORT = 4174;
const LOCK_TTL_MS = 60_000;

const REQUIRED_OUTPUTS = [
  path.join(ROOT_DIR, 'packages', 'shared', 'dist', 'index.js'),
  SERVER_ENTRY,
  path.join(ROOT_DIR, 'packages', 'web', 'dist', 'index.html'),
];

const SOURCE_TARGETS = [
  path.join(ROOT_DIR, 'packages', 'shared', 'src'),
  path.join(ROOT_DIR, 'packages', 'server', 'src'),
  path.join(ROOT_DIR, 'packages', 'web', 'src'),
  path.join(ROOT_DIR, 'packages', 'web', 'index.html'),
];

const port = Number(process.env.PORT ?? DEFAULT_LAUNCH_PORT);
const url = `http://localhost:${port}`;
const args = process.argv.slice(2);
const command = args.find((arg) => !arg.startsWith('-')) ?? 'start';
const flags = new Set(args.filter((arg) => arg.startsWith('-')));

function appendLog(line) {
  const stamp = new Date().toISOString();
  writeFileSync(LOG_FILE, `[${stamp}] ${line}\n`, { flag: 'a', encoding: 'utf8' });
}

function probeHealth(targetPort, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port: targetPort,
        path: '/api/health',
        timeout: timeoutMs,
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            resolve(null);
            return;
          }
          try {
            const parsed = JSON.parse(raw);
            const valid =
              parsed &&
              parsed.ok === true &&
              typeof parsed.workspaceDir === 'string' &&
              parsed.workspaceDir.length > 0;
            resolve(valid ? parsed : null);
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

function getLatestSourceMtime(targetPath) {
  if (!existsSync(targetPath)) return 0;
  const stats = statSync(targetPath);
  if (!stats.isDirectory()) return stats.mtimeMs;

  let latest = 0;
  for (const entry of readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.name === '__tests__' || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    if (!entry.isDirectory() && /\.test\.[cm]?[jt]sx?$/i.test(entry.name)) {
      continue;
    }
    const childMtime = getLatestSourceMtime(path.join(targetPath, entry.name));
    if (childMtime > latest) latest = childMtime;
  }
  return latest;
}

function needsBuild() {
  if (flags.has('--rebuild')) return true;

  let oldestOutputMtime = Infinity;
  for (const outputPath of REQUIRED_OUTPUTS) {
    if (!existsSync(outputPath)) return true;
    const mtime = statSync(outputPath).mtimeMs;
    if (mtime < oldestOutputMtime) oldestOutputMtime = mtime;
  }

  let latestSourceMtime = 0;
  for (const sourceTarget of SOURCE_TARGETS) {
    const mtime = getLatestSourceMtime(sourceTarget);
    if (mtime > latestSourceMtime) latestSourceMtime = mtime;
  }

  return latestSourceMtime > oldestOutputMtime + 500;
}

function runBuild() {
  appendLog('Build artifacts missing or outdated; running npm run build...');
  console.log('[fk-launcher] 检测到构建产物缺失或源码有更新，正在执行 npm run build ...');
  const result =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm run build'], {
          cwd: ROOT_DIR,
          windowsHide: true,
          encoding: 'utf8',
        })
      : spawnSync('npm', ['run', 'build'], {
          cwd: ROOT_DIR,
          encoding: 'utf8',
        });

  if (result.stdout) appendLog(result.stdout.trimEnd());
  if (result.stderr) appendLog(result.stderr.trimEnd());

  if (result.status !== 0) {
    throw new Error(`构建失败（exit=${result.status ?? 'unknown'}），请查看日志：${LOG_FILE}`);
  }
}

function openBrowser(targetUrl) {
  if (flags.has('--no-open')) return;
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/d', '/c', 'start', '""', targetUrl], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    return;
  }
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(opener, [targetUrl], { detached: true, stdio: 'ignore' });
  child.unref();
}

function showWindowsError(message) {
  if (process.platform !== 'win32' || !flags.has('--notify')) return;
  const escaped = message.replace(/'/g, "''");
  spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-WindowStyle',
      'Hidden',
      '-Command',
      `Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('${escaped}', 'fk-prototype', 'OK', 'Error') | Out-Null`,
    ],
    { windowsHide: true },
  );
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeUnlink(filePath) {
  if (!existsSync(filePath)) return;
  try {
    unlinkSync(filePath);
  } catch {
    // ignore cleanup error
  }
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readPidMeta() {
  if (!existsSync(PID_FILE)) return null;
  try {
    const raw = readFileSync(PID_FILE, 'utf8').trim();
    if (!raw) return null;
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw);
      return Number.isInteger(parsed?.pid) && parsed.pid > 0 ? parsed : null;
    }
    const pid = Number(raw);
    return Number.isInteger(pid) && pid > 0 ? { pid, port } : null;
  } catch {
    return null;
  }
}

function isOwnServerProcess(pid) {
  if (!isProcessAlive(pid)) return false;
  if (process.platform !== 'win32') return true;
  const script = [
    `$proc = Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" -ErrorAction SilentlyContinue`,
    'if ($proc) { Write-Output ($proc.Name + "|" + $proc.CommandLine) }',
  ].join('; ');
  const res = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], {
    windowsHide: true,
    encoding: 'utf8',
  });
  const line = (res.stdout ?? '').trim().toLowerCase();
  if (!line.startsWith('node')) return false;
  const normalizedEntry = SERVER_ENTRY.toLowerCase();
  const normalizedEntrySlash = normalizedEntry.replace(/\\/g, '/');
  return line.includes(normalizedEntry) || line.includes(normalizedEntrySlash);
}

function terminateVerifiedPid(pid) {
  if (!isOwnServerProcess(pid)) return false;
  if (process.platform === 'win32') {
    const res = spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
      windowsHide: true,
      encoding: 'utf8',
    });
    return res.status === 0;
  }
  process.kill(pid, 'SIGTERM');
  return true;
}

function findServerPidByPortWindows(targetPort) {
  const script = [
    `$conn = Get-NetTCPConnection -LocalPort ${targetPort} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1`,
    'if (-not $conn) { exit 0 }',
    'Write-Output $conn.OwningProcess',
  ].join('; ');
  const res = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], {
    windowsHide: true,
    encoding: 'utf8',
  });
  const pid = Number((res.stdout ?? '').trim());
  if (!Number.isInteger(pid) || pid <= 0) return null;
  return isOwnServerProcess(pid) ? pid : null;
}

function acquireLock() {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(LOCK_FILE, 'wx');
      try {
        writeFileSync(fd, JSON.stringify({ pid: process.pid, ts: Date.now() }), 'utf8');
      } finally {
        closeSync(fd);
      }
      return true;
    } catch {
      try {
        const meta = JSON.parse(readFileSync(LOCK_FILE, 'utf8'));
        const expired = typeof meta?.ts !== 'number' || Date.now() - meta.ts > LOCK_TTL_MS;
        const dead = !Number.isInteger(meta?.pid) || !isProcessAlive(meta.pid);
        if (expired || dead) {
          safeUnlink(LOCK_FILE);
          continue;
        }
      } catch {
        safeUnlink(LOCK_FILE);
        continue;
      }
      return false;
    }
  }
  return false;
}

async function waitForHealth(timeoutMs = 15_000, getExitedCode = () => null) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const health = await probeHealth(port, 800);
    if (health) return health;
    const exitedCode = getExitedCode();
    if (exitedCode !== null) {
      throw new Error(`本地服务提前退出（exit=${exitedCode}），可能是端口 ${port} 被占用。请查看日志：${LOG_FILE}`);
    }
    await delay(250);
  }
  return null;
}

async function handleStart() {
  const existing = await probeHealth(port);
  if (existing && !flags.has('--rebuild')) {
    console.log(`[fk-launcher] 工作台已在运行：${url}（workspace=${existing.workspaceDir}）`);
    openBrowser(url);
    return;
  }

  if (!acquireLock()) {
    console.log('[fk-launcher] 检测到另一个启动流程正在进行，等待服务就绪...');
    const health = await waitForHealth(30_000);
    if (health) {
      openBrowser(url);
      return;
    }
    throw new Error(`等待并发启动就绪超时（${url}）。请查看日志：${LOG_FILE}`);
  }

  try {
    const recheck = await probeHealth(port);
    if (recheck && !flags.has('--rebuild')) {
      console.log(`[fk-launcher] 工作台已在运行：${url}（workspace=${recheck.workspaceDir}）`);
      openBrowser(url);
      return;
    }

    if (recheck && flags.has('--rebuild')) {
      await handleStop();
    }

    if (needsBuild()) {
      runBuild();
    }

    appendLog(`Starting fk-server on port ${port}...`);
    const logFd = openSync(LOG_FILE, 'a');
    let child;
    try {
      child = spawn(process.execPath, [SERVER_ENTRY], {
        cwd: ROOT_DIR,
        detached: true,
        windowsHide: true,
        stdio: ['ignore', logFd, logFd],
        env: {
          ...process.env,
          PORT: String(port),
        },
      });
    } finally {
      closeSync(logFd);
    }

    let exitedCode = null;
    child.once('exit', (code) => {
      exitedCode = code ?? 1;
    });

    writeFileSync(
      PID_FILE,
      JSON.stringify({ pid: child.pid, port, startedAt: new Date().toISOString() }, null, 2) + '\n',
      'utf8',
    );
    child.unref();

    const health = await waitForHealth(15_000, () => exitedCode);
    if (!health) {
      throw new Error(`等待本地服务就绪超时（${url}）。请查看日志：${LOG_FILE}`);
    }

    appendLog(`fk-server ready (pid=${child.pid}, url=${url}, workspace=${health.workspaceDir})`);
    console.log(`[fk-launcher] 已启动工作台：${url}（PID=${child.pid}，workspace=${health.workspaceDir}）`);
    openBrowser(url);
  } finally {
    safeUnlink(LOCK_FILE);
  }
}

async function handleStop() {
  let stopped = false;
  const meta = readPidMeta();
  if (meta?.pid && terminateVerifiedPid(meta.pid)) {
    stopped = true;
    console.log(`[fk-launcher] 已停止后台服务（PID=${meta.pid}）`);
  }
  safeUnlink(PID_FILE);

  const stillAlive = await probeHealth(port, 800);
  if (stillAlive && process.platform === 'win32') {
    const pidByPort = findServerPidByPortWindows(port);
    if (pidByPort && terminateVerifiedPid(pidByPort)) {
      stopped = true;
      console.log(`[fk-launcher] 已停止占用端口 ${port} 的工作台服务（PID=${pidByPort}）`);
    }
  }

  if (!stopped) {
    console.log(`[fk-launcher] 当前没有检测到运行中的工作台服务（端口 ${port}）`);
  }
}

async function handleStatus() {
  const health = await probeHealth(port, 1000);
  const meta = readPidMeta();
  if (health) {
    console.log(`[fk-launcher] 运行中：${url}（PID=${meta?.pid ?? '未知'}，workspace=${health.workspaceDir}）`);
  } else {
    console.log(`[fk-launcher] 未运行（目标地址：${url}）`);
    process.exitCode = 1;
  }
}

async function main() {
  if (command === 'start') {
    await handleStart();
  } else if (command === 'stop') {
    await handleStop();
  } else if (command === 'status') {
    await handleStatus();
  } else {
    console.error(`未知命令：${command}（支持 start | stop | status）`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  appendLog(`ERROR: ${message}`);
  console.error(`[fk-launcher] ${message}`);
  showWindowsError(message);
  process.exitCode = 1;
});
