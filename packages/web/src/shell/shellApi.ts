import { API_ROUTES } from '@fk/shared';
import type { AppShellSchema } from '@fk/shared';

// api/client.ts 属于集成阶段的公共文件，壳层在自己的目录内直连 REST 接口，避免越界改动
export async function fetchAppShell(): Promise<AppShellSchema> {
  const res = await fetch(API_ROUTES.appShell, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`加载应用壳层失败：HTTP ${res.status}`);
  return (await res.json()) as AppShellSchema;
}

export async function putAppShell(shell: AppShellSchema): Promise<AppShellSchema> {
  const res = await fetch(API_ROUTES.appShell, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
    body: JSON.stringify(shell),
  });
  if (!res.ok) throw new Error(`保存应用壳层失败：HTTP ${res.status}`);
  return (await res.json()) as AppShellSchema;
}
