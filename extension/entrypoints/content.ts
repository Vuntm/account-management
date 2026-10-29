import { browser, defineContentScript } from '#imports';
import { getTheme, watchTheme, type Account, type AccountSummary, type ThemePref } from '@/lib/api';
import { send, type TabMessage } from '@/lib/messages';
import { BRAND, hueOf, prefersDark } from '@/lib/theme';

// ponytail: top frame only, so logins inside iframes are not filled. Safer against hostile frames;
// add allFrames + an origin check against the top page if a real site needs it.
export default defineContentScript({
  matches: ['<all_urls>'],
  main() {
    // null until first fetched: pages without a login field never ask the server, so its log is not a browsing history.
    let matches: AccountSummary[] | null = null;
    let loading: Promise<void> | undefined;
    // Shares one in-flight request between the preload and an early focus/click.
    const refresh = () =>
      (loading ??= send<AccountSummary[]>({ type: 'match', url: location.href })
        .then((list) => void (matches = list ?? []))
        .finally(() => (loading = undefined)));

    // ---- field detection ----
    const isVisible = (el: HTMLElement) => el.getClientRects().length > 0;
    const isPassword = (el: unknown): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === 'password';
    const isTextLike = (el: HTMLInputElement) => ['text', 'email', 'tel', ''].includes(el.type);
    const inputsIn = (root: ParentNode) => [...root.querySelectorAll('input')].filter(isVisible);
    const findPassword = (root: ParentNode = document) => inputsIn(root).find(isPassword);

    /** Last visible text-like input before the password field: how almost every login form is laid out. */
    function findUsername(pwd: HTMLInputElement) {
      const inputs = inputsIn(pwd.form ?? document);
      return inputs.slice(0, inputs.indexOf(pwd)).reverse().find(isTextLike);
    }

    function isUsernameField(el: unknown): el is HTMLInputElement {
      if (!(el instanceof HTMLInputElement) || !isTextLike(el)) return false;
      const pwd = findPassword(el.form ?? document);
      if (pwd) return findUsername(pwd) === el;
      // Multi-step login: no password field yet, guess from attributes.
      return el.type === 'email' || /user|email|login|account|tai.?khoan/i.test(el.name + el.id + el.autocomplete);
    }

    // React/Vue track value through the native setter, so assign it that way and fire the events they listen to.
    function setValue(el: HTMLInputElement, value: string) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    async function fill(id: string, near?: HTMLInputElement) {
      const account = await send<Account>({ type: 'get', id });
      if (!account) return;
      const scope = near?.form ?? document;
      const pwd = isPassword(near) ? near : findPassword(scope);
      const user = pwd ? findUsername(pwd) : isUsernameField(near) ? near : undefined;
      if (user) setValue(user, account.username || account.email);
      if (pwd) setValue(pwd, account.password);
    }

    // ---- UI in a shadow root so page CSS cannot touch it ----
    const host = document.createElement('account-vault-ui');
    const shadow = host.attachShadow({ mode: 'closed' });
    const L = BRAND.light;
    const D = BRAND.dark;
    // Theme preference from the options page: data-theme on the host; absent = follow the OS.
    const DARK_VARS = `--bg: ${D.container}; --fg: ${D.text}; --muted: ${D.muted}; --border: ${D.border}; --hover: ${D.hover};
        --primary: ${BRAND.primaryDark}; --on-primary: ${D.layout}; box-shadow: 0 12px 32px rgba(0,0,0,.5);`;
    shadow.innerHTML = `<style>
      .menu, .banner {
        --bg: ${L.container}; --fg: ${L.text}; --muted: ${L.muted}; --border: ${L.border}; --hover: ${L.hover};
        --primary: ${BRAND.primary}; --on-primary: #fff;
        position: fixed; z-index: 2147483647; box-sizing: border-box; overflow: hidden;
        font: 13px/1.4 ${BRAND.font}; color: var(--fg); background: var(--bg);
        border: 1px solid var(--border); border-radius: 12px;
        box-shadow: 0 12px 32px rgba(15,23,42,.18), 0 2px 6px rgba(15,23,42,.08); }
      @media (prefers-color-scheme: dark) { :host(:not([data-theme="light"])) .menu, :host(:not([data-theme="light"])) .banner { ${DARK_VARS} } }
      :host([data-theme="dark"]) .menu, :host([data-theme="dark"]) .banner { ${DARK_VARS} }
      .head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--border);
        font-size: 12px; font-weight: 600; }
      .head .mark { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px;
        border-radius: 6px; background: var(--primary); color: var(--on-primary); }
      .head .mark svg { width: 11px; height: 11px; }
      .head .sub { margin-left: auto; font-weight: 400; color: var(--muted); }
      .menu { min-width: 260px; max-width: 360px; padding-bottom: 6px; }
      .menu button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; padding: 6px 12px;
        border: 0; background: none; text-align: left; cursor: pointer; font: inherit; color: inherit; transition: background .2s; }
      .menu button:hover, .menu button:focus-visible { background: var(--hover); outline: none; }
      .menu button:focus-visible { box-shadow: inset 0 0 0 2px var(--primary); }
      .menu .av { flex: none; width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center;
        justify-content: center; font-weight: 600; font-size: 12px; text-transform: uppercase; }
      .menu .txt { min-width: 0; display: flex; flex-direction: column; }
      .menu .txt b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .menu .txt small { color: var(--muted); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .menu .hint { margin-left: auto; padding-left: 8px; color: var(--muted); font-size: 11px; }
      .banner { top: 16px; right: 16px; width: 340px; }
      .banner p { margin: 0; padding: 12px 14px 4px; }
      .banner .actions { display: flex; gap: 8px; justify-content: flex-end; padding: 8px 14px 14px; }
      .banner .actions button { min-height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--border);
        background: var(--bg); color: var(--fg); cursor: pointer; font: inherit; font-weight: 500; transition: background .2s; }
      .banner .actions button:hover { background: var(--hover); }
      .banner .actions button.primary { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
      .banner .actions button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
      @media (prefers-reduced-motion: reduce) { .menu button, .banner .actions button { transition: none; } }
      [hidden] { display: none !important; }
    </style><div class="menu" role="listbox" hidden></div><div class="banner" role="dialog" aria-label="Account Vault" hidden></div>`;
    const menu = shadow.querySelector<HTMLDivElement>('.menu')!;
    const banner = shadow.querySelector<HTMLDivElement>('.banner')!;
    document.documentElement.append(host);
    const applyTheme = (t: ThemePref) => {
      if (t === 'system') delete host.dataset.theme;
      else host.dataset.theme = t;
    };
    getTheme().then(applyTheme);
    watchTheme(applyTheme);
    const isDark = () => host.dataset.theme === 'dark' || (host.dataset.theme !== 'light' && prefersDark());

    // Branded header so the list is not mistaken for Chrome's own password suggestions.
    function makeHead(sub?: string) {
      const head = document.createElement('div');
      head.className = 'head';
      head.innerHTML =
        '<span class="mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">' +
        '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>Account Vault';
      if (sub) head.append(Object.assign(document.createElement('span'), { className: 'sub', textContent: sub }));
      return head;
    }
    function avatar(label: string) {
      const hue = hueOf(label);
      const dark = isDark();
      const av = Object.assign(document.createElement('span'), { className: 'av', textContent: label.trim()[0] ?? '?' });
      av.style.background = dark ? `hsl(${hue} 30% 26%)` : `hsl(${hue} 50% 91%)`;
      av.style.color = dark ? `hsl(${hue} 60% 82%)` : `hsl(${hue} 45% 32%)`;
      return av;
    }

    function showMenu(input: HTMLInputElement) {
      menu.replaceChildren(
        makeHead('Chọn để điền'),
        ...(matches ?? []).map((a) => {
          const btn = document.createElement('button');
          btn.setAttribute('role', 'option');
          const label = a.username || a.email;
          const txt = document.createElement('span');
          txt.className = 'txt';
          txt.append(Object.assign(document.createElement('b'), { textContent: label }));
          if (a.username && a.email) txt.append(Object.assign(document.createElement('small'), { textContent: a.email }));
          btn.append(avatar(label), txt, Object.assign(document.createElement('span'), { className: 'hint', textContent: 'Điền' }));
          // mousedown fires before the input's blur, so the menu is still there to receive it.
          btn.addEventListener('mousedown', (e) => {
            e.preventDefault();
            menu.hidden = true;
            fill(a.id, input);
          });
          return btn;
        }),
      );
      // To the right of the field, so it never overlaps Chrome's own autofill dropdown below it.
      const r = input.getBoundingClientRect();
      menu.hidden = false;
      const w = menu.offsetWidth;
      let left = r.right + 8;
      let top = r.top;
      if (left + w > innerWidth) left = r.left - 8 - w; // no room on the right: left side
      if (left < 0) [left, top] = [r.left, r.bottom + 4]; // no room either side: below
      Object.assign(menu.style, { top: `${top}px`, left: `${left}px` });
    }

    async function maybeShow(el: unknown) {
      if (!isPassword(el) && !isUsernameField(el)) return;
      if (!matches) await refresh();
      if (matches?.length && el.matches(':focus')) showMenu(el);
    }
    document.addEventListener('focusin', (e) => maybeShow(e.composedPath()[0]));
    // Pages often autofocus the username field on load; clicking an already focused field fires no focusin.
    document.addEventListener('click', (e) => maybeShow(e.composedPath()[0]));
    document.addEventListener('focusout', () => (menu.hidden = true));
    document.addEventListener('keydown', (e) => e.key === 'Escape' && (menu.hidden = true));

    // ---- capture submitted credentials ----
    let lastCapture = 0;
    function capture(root: ParentNode = document) {
      const pwd = inputsIn(root).find((i) => isPassword(i) && i.value);
      if (!pwd || Date.now() - lastCapture < 2000) return;
      lastCapture = Date.now();
      const username = findUsername(pwd)?.value ?? '';
      // Pages that do not navigate after login (SPA) still get the save prompt.
      send({ type: 'submitted', url: location.href, username, password: pwd.value }).then(() => setTimeout(checkPending, 1500));
    }
    document.addEventListener('submit', (e) => capture(e.target as HTMLFormElement), true);
    // A click with a filled password counts as a submit, so SPA logins without a <form> still get the save prompt.
    // Inside a real <form>, an explicit type="button" is a toggle or aux control ("show password"), not a login.
    document.addEventListener(
      'click',
      (e) => {
        const btn = (e.target as Element).closest?.('button, input[type=submit], [role=button]');
        if (!btn) return;
        const form = btn.closest('form');
        if (form && btn instanceof HTMLButtonElement && btn.type === 'button') return;
        capture(form ?? document);
      },
      true,
    );
    document.addEventListener(
      'keydown',
      (e) => {
        const el = e.target;
        if (e.key === 'Enter' && el instanceof HTMLInputElement) capture(el.form ?? document);
      },
      true,
    );

    async function checkPending() {
      const pending = await send<{ kind: 'new' | 'update'; username: string }>({ type: 'pending', url: location.href });
      if (!pending) return;
      const text = document.createElement('p');
      text.textContent =
        pending.kind === 'new'
          ? `Lưu tài khoản "${pending.username || '(không tên)'}" cho ${location.hostname}?`
          : `Cập nhật mật khẩu mới cho "${pending.username}"?`;
      const button = (label: string, accept: boolean, primary = false) => {
        const b = Object.assign(document.createElement('button'), { textContent: label, className: primary ? 'primary' : '' });
        b.addEventListener('click', async () => {
          banner.hidden = true;
          await send({ type: 'resolvePending', accept });
          refresh();
        });
        return b;
      };
      const actions = document.createElement('div');
      actions.className = 'actions';
      actions.append(button('Bỏ qua', false), button(pending.kind === 'new' ? 'Lưu' : 'Cập nhật', true, true));
      banner.replaceChildren(makeHead(), text, actions);
      banner.hidden = false;
    }

    browser.runtime.onMessage.addListener((msg: TabMessage) => {
      if (msg.type === 'fill') fill(msg.id, document.activeElement instanceof HTMLInputElement ? document.activeElement : undefined);
    });

    // ---- quick login: the background opened this window and holds credentials for this tab ----
    function submitNear(input: HTMLInputElement) {
      if (input.form) return input.form.requestSubmit();
      const btn = [...document.querySelectorAll<HTMLElement>('button, input[type=submit], [role=button]')]
        .filter(isVisible)
        .find((b) => /đăng nhập|log ?in|sign ?in|tiếp|next|continue|submit/i.test(b.textContent + ((b as HTMLInputElement).value ?? '')));
      if (btn) btn.click();
      else input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
    }
    async function autoLogin() {
      const creds = await send<{ username: string; password: string }>({ type: 'autologin' });
      if (!creds) return;
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      // SPA login pages render their fields late: poll for up to 10 s.
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const pwd = findPassword();
        const user = pwd ? findUsername(pwd) : inputsIn(document).find(isUsernameField);
        if (pwd || user) {
          if (user) setValue(user, creds.username);
          if (pwd) setValue(pwd, creds.password);
          await sleep(150);
          submitNear((pwd ?? user)!);
          // Username-only first step: keep the hand-over alive for the password page that follows.
          if (pwd) send({ type: 'autologinDone' });
          return;
        }
        await sleep(300);
      }
    }
    autoLogin();

    // Preload only when a password field is already on the page; other pages fetch lazily on focus.
    if (findPassword()) refresh();
    checkPending();
  },
});
