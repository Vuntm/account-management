// Content scripts cannot reach the API (page CORS) or session storage, so they talk to this worker.
import { browser, defineBackground, storage } from '#imports';
import { api, getAuth, type Account, type AccountSummary } from '@/lib/api';
import type { Pending, VaultMessage } from '@/lib/messages';

const pendingKey = (tabId: number) => `session:pending:${tabId}` as const;
const autoKey = (tabId: number) => `session:autologin:${tabId}` as const;
/** Credentials hand-over for a window opened by quick login; expires so a stuck tab never keeps it alive. */
type AutoLogin = { accountId: string; origin: string; until: number };
const originOf = (url: string) => new URL(url).origin;
const logLogin = (accountId: string, url: string) => api('/events', { method: 'POST', body: { accountId, url } });

async function matchesFor(url: string) {
  return api<AccountSummary[]>(`/accounts?origin=${encodeURIComponent(originOf(url))}`);
}

async function handle(msg: VaultMessage, tabId: number | undefined, senderUrl: string | undefined): Promise<unknown> {
  if (!(await getAuth())) return null;
  switch (msg.type) {
    case 'match':
      return matchesFor(msg.url);
    case 'get': {
      const account = await api<Account>(`/accounts/${msg.id}`);
      // A content script only ever gets passwords for the page it runs on.
      if (!senderUrl || account.origin !== originOf(senderUrl)) throw new Error('origin mismatch');
      return account;
    }
    case 'submitted': {
      if (tabId === undefined) return null;
      const list = await matchesFor(msg.url);
      const typed = msg.username.trim().toLowerCase();
      // Multi-step logins often hide the username on the password page: fall back to the only account.
      const found = typed
        ? list.find((a) => a.username.toLowerCase() === typed || a.email.toLowerCase() === typed)
        : list.length === 1 ? list[0] : undefined;
      if (found) {
        const account = await api<Account>(`/accounts/${found.id}`);
        if (account.password === msg.password) return logLogin(account.id, msg.url);
        if (account.permission < 2) return null;
      }
      const pending: Pending = {
        kind: found ? 'update' : 'new',
        accountId: found?.id,
        origin: originOf(msg.url),
        url: msg.url,
        username: msg.username || found?.username || '',
        password: msg.password,
      };
      return storage.setItem(pendingKey(tabId), pending);
    }
    case 'pending': {
      if (tabId === undefined) return null;
      const pending = await storage.getItem<Pending>(pendingKey(tabId));
      return pending?.origin === originOf(msg.url) ? { kind: pending.kind, username: pending.username } : null;
    }
    case 'quickLogin': {
      const account = await api<Account>(`/accounts/${msg.id}`);
      const url = account.loginUrl || account.url;
      // Incognito needs the user's "Allow in Incognito" toggle; fall back to a normal window and let the UI say so.
      const incognito = await browser.extension.isAllowedIncognitoAccess();
      const win = await browser.windows.create({ url, incognito, focused: true });
      if (!win) throw new Error('Không mở được cửa sổ mới');
      const tab = win.tabs?.[0] ?? (await browser.tabs.query({ windowId: win.id }))[0];
      if (tab?.id !== undefined) {
        const hand: AutoLogin = { accountId: account.id, origin: originOf(url), until: Date.now() + 90_000 };
        await storage.setItem(autoKey(tab.id), hand);
      }
      return { incognito };
    }
    case 'autologin': {
      if (tabId === undefined || !senderUrl) return null;
      const hand = await storage.getItem<AutoLogin>(autoKey(tabId));
      if (!hand || hand.until < Date.now() || hand.origin !== originOf(senderUrl)) return null;
      const account = await api<Account>(`/accounts/${hand.accountId}`);
      return { username: account.username || account.email, password: account.password };
    }
    case 'autologinDone':
      if (tabId !== undefined) await storage.removeItem(autoKey(tabId));
      return null;
    case 'resolvePending': {
      if (tabId === undefined) return null;
      const pending = await storage.getItem<Pending>(pendingKey(tabId));
      await storage.removeItem(pendingKey(tabId));
      if (!pending || !msg.accept) return null;
      let accountId = pending.accountId;
      if (pending.kind === 'update' && accountId) {
        await api(`/accounts/${accountId}`, { method: 'PATCH', body: { password: pending.password } });
      } else {
        const isEmail = pending.username.includes('@');
        ({ id: accountId } = await api<{ id: string }>('/accounts', {
          method: 'POST',
          body: { url: pending.url, username: pending.username, email: isEmail ? pending.username : '', password: pending.password },
        }));
      }
      return logLogin(accountId!, pending.url);
    }
  }
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: VaultMessage, sender, sendResponse) => {
    handle(msg, sender.tab?.id, sender.url).then(
      (data) => sendResponse({ data }),
      (e: Error) => sendResponse({ error: e.message }),
    );
    return true; // keep the channel open for the async response
  });
  browser.tabs.onRemoved.addListener((tabId) => Promise.all([storage.removeItem(pendingKey(tabId)), storage.removeItem(autoKey(tabId))]));
  // First install: open the manage page, since Chrome hides a new extension's icon behind the puzzle menu.
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') browser.runtime.openOptionsPage();
  });
});
