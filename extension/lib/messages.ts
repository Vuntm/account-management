import { browser } from '#imports';

export type VaultMessage =
  | { type: 'match'; url: string }
  | { type: 'get'; id: string }
  | { type: 'submitted'; url: string; username: string; password: string }
  | { type: 'pending'; url: string }
  | { type: 'resolvePending'; accept: boolean }
  /** Popup/options: open the account's login page in a new (incognito when allowed) window and sign in. */
  | { type: 'quickLogin'; id: string }
  /** Content script in that window: asks for the credentials, then reports the password was submitted. */
  | { type: 'autologin' }
  | { type: 'autologinDone' };

/** Credentials captured on submit that are not saved yet, kept per tab until the next page asks. */
export type Pending = {
  kind: 'new' | 'update';
  accountId?: string;
  origin: string;
  url: string;
  username: string;
  password: string;
};

/** Popup to content script. */
export type TabMessage = { type: 'fill'; id: string };

export async function send<T>(msg: VaultMessage): Promise<T | null> {
  const res = (await browser.runtime.sendMessage(msg)) as { data?: T; error?: string } | undefined;
  if (res?.error) console.warn('[vault]', res.error);
  return res?.data ?? null;
}

/** Opens a signed-in window for the account. Returns the warning to show when incognito was not available, if any. */
export async function quickLogin(id: string): Promise<string | null> {
  const res = await send<{ incognito: boolean }>({ type: 'quickLogin', id });
  if (!res) throw new Error('Không mở được cửa sổ đăng nhập');
  return res.incognito ? null : 'Mở cửa sổ thường vì chưa bật "Cho phép ở chế độ ẩn danh" cho Account Vault trong chrome://extensions';
}
