import { App as AntApp, ConfigProvider, theme, type ThemeConfig } from 'antd';
import viVN from 'antd/locale/vi_VN';
import { createContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { getTheme, watchTheme, type ThemePref } from '@/lib/api';
import { BRAND, prefersDark, reducedMotion } from '@/lib/theme';

/** Effective scheme plus the stored preference, for components that cannot read antd tokens (avatars, the theme picker). */
export const ThemeContext = createContext<{ dark: boolean; pref: ThemePref }>({ dark: false, pref: 'system' });

function makeTheme(dark: boolean): ThemeConfig {
  const surface = dark ? BRAND.dark : BRAND.light;
  const primary = dark ? BRAND.primaryDark : BRAND.primary;
  return {
    algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: {
      colorPrimary: primary,
      colorInfo: primary,
      colorLink: primary,
      colorSuccess: BRAND.accent,
      colorError: BRAND.danger,
      colorBgLayout: surface.layout,
      colorBgContainer: surface.container,
      colorTextSecondary: surface.muted,
      fontFamily: BRAND.font,
      borderRadius: 8,
      borderRadiusLG: 12,
      motion: !reducedMotion(),
    },
    components: {
      Layout: { siderBg: surface.container, headerBg: surface.container, bodyBg: surface.layout },
      Menu: {
        itemBorderRadius: 8,
        itemMarginInline: 12,
        itemHeight: 40,
        iconSize: 16,
        itemSelectedBg: dark ? 'rgba(127,167,221,0.16)' : '#E8EFF7',
        itemSelectedColor: primary,
        itemHoverBg: surface.hover,
      },
      Table: { headerBg: dark ? '#10192E' : '#F8FAFC', headerSplitColor: 'transparent' },
      Button: { fontWeight: 500 },
    },
  };
}

/** Stored preference, falling back to the OS scheme; both can change while a page is open. */
function useThemePref() {
  const [pref, setPref] = useState<ThemePref>('system');
  const [system, setSystem] = useState(prefersDark);
  useEffect(() => {
    getTheme().then(setPref);
    const unwatch = watchTheme(setPref);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystem(e.matches);
    mq.addEventListener('change', onChange);
    return () => {
      unwatch();
      mq.removeEventListener('change', onChange);
    };
  }, []);
  return { pref, dark: pref === 'system' ? system : pref === 'dark' };
}

/** Body background and font follow the theme; any async handler that forgets try/catch still shows its error as a toast. */
function Chrome({ dark }: { dark: boolean }) {
  const { message } = AntApp.useApp();
  const { token } = theme.useToken();
  useEffect(() => {
    Object.assign(document.body.style, { margin: '0', background: token.colorBgLayout, fontFamily: token.fontFamily, color: token.colorText });
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  }, [token, dark]);
  useEffect(() => {
    const onReject = (e: PromiseRejectionEvent) => message.error(e.reason?.message ?? String(e.reason));
    window.addEventListener('unhandledrejection', onReject);
    return () => window.removeEventListener('unhandledrejection', onReject);
  }, [message]);
  return null;
}

function Providers({ children }: { children: ReactNode }) {
  const value = useThemePref();
  const themeConfig = useMemo(() => makeTheme(value.dark), [value.dark]);
  return (
    <ThemeContext value={value}>
      <ConfigProvider locale={viVN} theme={themeConfig}>
        <AntApp>
          <Chrome dark={value.dark} />
          {children}
        </AntApp>
      </ConfigProvider>
    </ThemeContext>
  );
}

export function mount(node: ReactNode) {
  createRoot(document.getElementById('root')!).render(<Providers>{node}</Providers>);
}
