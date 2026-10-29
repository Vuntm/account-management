import { Flex, Typography } from 'antd';
import { useContext, type CSSProperties } from 'react';
import { ThemeContext } from '@/components/Root';
import { BRAND, hueOf } from '@/lib/theme';

const LOCK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="4" y="10" width="16" height="11" rx="2" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
);

/** Logo mark: lock on a navy tile. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: `linear-gradient(135deg, ${BRAND.primary}, #2E5A8E)`,
        color: '#fff',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        boxShadow: '0 1px 2px rgba(15,23,42,.2)',
      }}
    >
      <span style={{ width: size * 0.55, height: size * 0.55, display: 'inline-flex' }}>{LOCK}</span>
    </span>
  );
}

export function Brand({ size = 24, tagline }: { size?: number; tagline?: string }) {
  return (
    <Flex align="center" gap={size >= 36 ? 12 : 10}>
      <Mark size={size} />
      <div style={{ lineHeight: 1.2 }}>
        <Typography.Text strong style={{ fontSize: size >= 36 ? 18 : 15, letterSpacing: -0.2, display: 'block' }}>
          Account Vault
        </Typography.Text>
        {tagline && (
          <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>
            {tagline}
          </Typography.Text>
        )}
      </div>
    </Flex>
  );
}

/** Initial-letter avatar with a stable hue. Used instead of favicons so no site origin is sent to a third party. */
export function Initial({ text, size = 32, round = false, style }: { text: string; size?: number; round?: boolean; style?: CSSProperties }) {
  const hue = hueOf(text);
  const { dark } = useContext(ThemeContext);
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: round ? '50%' : size * 0.3,
        flexShrink: 0,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 600,
        fontSize: size * 0.42,
        textTransform: 'uppercase',
        background: dark ? `hsl(${hue} 30% 26%)` : `hsl(${hue} 50% 91%)`,
        color: dark ? `hsl(${hue} 60% 82%)` : `hsl(${hue} 45% 32%)`,
        ...style,
      }}
    >
      {text.trim()[0] ?? '?'}
    </span>
  );
}
