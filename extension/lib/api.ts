// The only module that touches extension storage. Pages and components call these helpers,
// so the manage page can later be rebuilt as a plain web app by swapping this file.
import { storage } from '#imports';

export type Role = 'admin' | 'user';
export type User = { id: string; email: string; name: string; role: Role; active?: boolean };
export type Permission = 1 | 2 | 3;
export type AccountSummary = {
  id: string;
  url: string;
  loginUrl: string;
  origin: string;
  username: string;
  email: string;
  ownerId: string;
  ownerEmail: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
  permission: Permission;
};
export type Account = AccountSummary & { password: string };
export type Share = { id: string; permission: Permission; userId: string | null; userEmail: string | null; groupId: string | null; groupName: string | null };
export type Group = { id: string; name: string; memberCount: number | null; myPermission: Permission | null; isAdmin: boolean | null };
export type Member = { userId: string; email: string; name: string; permission: Permission; isAdmin: boolean };
export type LoginEvent = {
  id: string;
  url: string;
  ip: string;
  userAgent: string;
  createdAt: string;
  accountId: string | null;
  origin: string | null;
  username: string | null;
  userId: string;
  userEmail: string;
};

export const PERMISSION_LABEL: Record<Permission, string> = { 1: 'Xem', 2: 'Sửa', 3: 'Quản lý' };

// Production API; developers type http://localhost:3000 into the login form instead.
export const DEFAULT_SERVER = 'https://vault.vuntm03.work.gd';
const serverItem = storage.defineItem<string>('local:server', { fallback: DEFAULT_SERVER });
// Session storage: cleared when the browser closes, never written to disk.
const authItem = storage.defineItem<{ token: string; user: User } | null>('session:auth', { fallback: null });

export const getServer = () => serverItem.getValue();
export const getAuth = () => authItem.getValue();
export const watchAuth = (cb: (auth: { token: string; user: User } | null) => void) => authItem.watch(cb);
export const logout = () => authItem.setValue(null);

/** Colour scheme: explicit, or follow the OS. Read by every page and by the content script (storage only, no API). */
export type ThemePref = 'light' | 'dark' | 'system';
const themeItem = storage.defineItem<ThemePref>('local:theme', { fallback: 'system' });
export const getTheme = () => themeItem.getValue();
export const setTheme = (t: ThemePref) => themeItem.setValue(t);
export const watchTheme = (cb: (t: ThemePref) => void) => themeItem.watch((t) => cb(t ?? 'system'));

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const [server, auth] = await Promise.all([getServer(), getAuth()]);
  const res = await fetch(server.replace(/\/$/, '') + path, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(auth ? { authorization: `Bearer ${auth.token}` } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  if (res.status === 401 && auth) await logout();
  if (!res.ok) throw new ApiError(res.status, data?.message ?? `HTTP ${res.status}`);
  return data as T;
}

export async function login(server: string, email: string, password: string) {
  await serverItem.setValue(server);
  const data = await api<{ token: string; user: User }>('/auth/login', { method: 'POST', body: { email, password } });
  await authItem.setValue(data);
  return data.user;
}

/** First run only: the server accepts this while it has no users. */
export async function setupAdmin(server: string, email: string, password: string) {
  await serverItem.setValue(server);
  await api('/users', { method: 'POST', body: { email, password } });
  return login(server, email, password);
}
