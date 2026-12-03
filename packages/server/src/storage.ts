import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REVERSE_IMPORTS_DIR } from '@fk/shared';

export const DEFAULT_WORKSPACE_DIR = fileURLToPath(new URL('../../../workspace-demo', import.meta.url));

const SELF_WRITE_TTL_MS = 5000;
const RENAME_RETRIES = 3;
const RENAME_RETRY_DELAY_MS = 20;
const FORBIDDEN_SEGMENT_CHARS = /[\\/:*?"<>|\u0000]/;
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export type StorageErrorCode = 'invalid_path' | 'invalid_data' | 'not_found' | 'conflict';

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  readonly status: number;

  constructor(code: StorageErrorCode, message: string) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
    this.status = code === 'not_found' ? 404 : code === 'conflict' ? 409 : 400;
  }
}

export function resolveDefaultWorkspaceDir(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env.WORKSPACE_DIR?.trim() || env.FK_WORKSPACE_DIR?.trim();
  return fromEnv ? path.resolve(fromEnv) : DEFAULT_WORKSPACE_DIR;
}

export function isErrno(error: unknown, codes: readonly string[]): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  const { code } = error as { code?: unknown };
  return typeof code === 'string' && codes.includes(code);
}

export function assertSafeSegment(segment: string, label = '路径片段'): string {
  if (typeof segment !== 'string' || segment.length === 0) {
    throw new StorageError('invalid_path', `${label}不能为空`);
  }
  if (segment === '.' || segment === '..' || segment.startsWith('.')) {
    throw new StorageError('invalid_path', `${label}不能以 "." 开头：${segment}`);
  }
  if (FORBIDDEN_SEGMENT_CHARS.test(segment)) {
    throw new StorageError('invalid_path', `${label}包含非法字符：${segment}`);
  }
  if (segment.endsWith(' ') || segment.endsWith('.')) {
    throw new StorageError('invalid_path', `${label}不能以空格或 "." 结尾：${segment}`);
  }
  if (WINDOWS_RESERVED_NAMES.test(segment)) {
    throw new StorageError('invalid_path', `${label}是系统保留名称：${segment}`);
  }
  return segment;
}

function normalizeKey(absolutePath: string): string {
  const resolved = path.resolve(absolutePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function randomSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      if (attempt >= RENAME_RETRIES || !isErrno(error, ['EPERM', 'EACCES', 'EBUSY'])) throw error;
      await delay(RENAME_RETRY_DELAY_MS);
    }
  }
}

export class WorkspaceStorage {
  readonly workspaceDir: string;
  private readonly recentWrites = new Map<string, number>();

  constructor(workspaceDir: string = resolveDefaultWorkspaceDir()) {
    this.workspaceDir = path.resolve(workspaceDir);
  }

  resolveSafe(...segments: string[]): string {
    const absolute = path.resolve(this.workspaceDir, ...segments);
    const relative = path.relative(this.workspaceDir, absolute);
    if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new StorageError('invalid_path', `路径越界：${segments.join('/')}`);
    }
    return absolute;
  }

  async ensureDirs(): Promise<void> {
    await mkdir(this.workspaceDir, { recursive: true });
    await Promise.all(
      [
        'pages',
        'html-blocks',
        'templates',
        'explorations',
        REVERSE_IMPORTS_DIR,
        '.snapshots',
        path.join('assets', 'excel'),
      ].map((dir) => mkdir(path.join(this.workspaceDir, dir), { recursive: true })),
    );
  }

  async exists(...segments: string[]): Promise<boolean> {
    try {
      await stat(this.resolveSafe(...segments));
      return true;
    } catch (error) {
      if (isErrno(error, ['ENOENT', 'ENOTDIR'])) return false;
      throw error;
    }
  }

  async readJson<T>(segments: string[]): Promise<T> {
    const text = await this.readText(segments);
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new StorageError('invalid_data', `${segments.join('/')} 不是合法 JSON`);
    }
  }

  async readText(segments: string[]): Promise<string> {
    const absolute = this.resolveSafe(...segments);
    try {
      return await readFile(absolute, 'utf8');
    } catch (error) {
      if (isErrno(error, ['ENOENT', 'ENOTDIR'])) {
        throw new StorageError('not_found', `文件不存在：${segments.join('/')}`);
      }
      throw error;
    }
  }

  async readBinary(segments: string[]): Promise<Buffer> {
    const absolute = this.resolveSafe(...segments);
    try {
      return await readFile(absolute);
    } catch (error) {
      if (isErrno(error, ['ENOENT', 'ENOTDIR'])) {
        throw new StorageError('not_found', `文件不存在：${segments.join('/')}`);
      }
      throw error;
    }
  }

  async writeJson(segments: string[], data: unknown): Promise<void> {
    await this.writeText(segments, `${JSON.stringify(data, null, 2)}\n`);
  }

  async writeText(segments: string[], content: string): Promise<void> {
    await this.writeBinary(segments, Buffer.from(content, 'utf8'));
  }

  async writeBinary(segments: string[], data: Uint8Array): Promise<void> {
    const absolute = this.resolveSafe(...segments);
    await mkdir(path.dirname(absolute), { recursive: true });
    const tempPath = path.join(path.dirname(absolute), `.fk-tmp-${process.pid}-${randomSuffix()}`);
    const handle = await open(tempPath, 'w');
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await renameWithRetry(tempPath, absolute);
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }
    this.markSelfWrite(absolute);
  }

  async remove(segments: string[]): Promise<void> {
    const absolute = this.resolveSafe(...segments);
    try {
      await rm(absolute, { force: false });
    } catch (error) {
      if (isErrno(error, ['ENOENT', 'ENOTDIR'])) {
        throw new StorageError('not_found', `文件不存在：${segments.join('/')}`);
      }
      throw error;
    }
    this.markSelfWrite(absolute);
  }

  markSelfWrite(absolutePath: string): void {
    this.pruneRecentWrites();
    this.recentWrites.set(normalizeKey(absolutePath), Date.now());
  }

  isRecentSelfWrite(absolutePath: string, windowMs = 500): boolean {
    const key = normalizeKey(absolutePath);
    const timestamp = this.recentWrites.get(key);
    if (timestamp === undefined) return false;
    if (Date.now() - timestamp > windowMs) {
      this.recentWrites.delete(key);
      return false;
    }
    return true;
  }

  private pruneRecentWrites(): void {
    const threshold = Date.now() - SELF_WRITE_TTL_MS;
    for (const [key, timestamp] of this.recentWrites) {
      if (timestamp < threshold) this.recentWrites.delete(key);
    }
  }
}
