// Brand tokens shared by antd (components/Root.tsx) and the content script CSS (entrypoints/content.ts).
// No antd import here: content.ts bundles this file. Rationale in design-system/account-vault/MASTER.md.
export const BRAND = {
  primary: '#1E3A5F', // navy on light surfaces
  primaryDark: '#7FA7DD', // lifted navy for dark surfaces (4.5:1 on #192134)
  accent: '#059669', // "secure" green: success, saved
  danger: '#DC2626',
  font: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  light: { layout: '#F4F6FA', container: '#FFFFFF', text: '#0F172A', muted: '#64748B', border: 'rgba(15,23,42,0.12)', hover: '#EEF3F9' },
  dark: { layout: '#0F172A', container: '#192134', text: '#F8FAFC', muted: '#94A3B8', border: 'rgba(255,255,255,0.10)', hover: 'rgba(255,255,255,0.06)' },
} as const;

export const prefersDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Stable hue (0-359) for a label, so the same site or user always gets the same avatar colour. */
export const hueOf = (s: string) => [...s.toLowerCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export const hostOf = (origin: string) => {
  try {
    return new URL(origin).hostname.replace(/^www\./, '');
  } catch {
    return origin;
  }
};
