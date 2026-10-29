import { DesktopOutlined, HistoryOutlined, KeyOutlined, LogoutOutlined, MoonOutlined, SunOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons';
import { Button, Card, Flex, Layout, Menu, Segmented, Spin, Tag, theme, Tooltip, Typography } from 'antd';
import { useContext, useState, type ComponentType, type ReactNode } from 'react';
import { Brand, Initial } from '@/components/Brand';
import Login from '@/components/Login';
import { mount, ThemeContext } from '@/components/Root';
import { logout, setTheme, type ThemePref, type User } from '@/lib/api';

// Icon-only: three labels do not fit the 240px sider; the title shows on hover and to screen readers.
const THEME_OPTIONS = [
  { value: 'light', icon: <SunOutlined />, title: 'Sáng' },
  { value: 'dark', icon: <MoonOutlined />, title: 'Tối' },
  { value: 'system', icon: <DesktopOutlined />, title: 'Theo hệ thống' },
];
const THEME_LABEL: Record<ThemePref, string> = { light: 'Sáng', dark: 'Tối', system: 'Hệ thống' };
import { useAuth } from '@/lib/useAuth';
import Accounts from './Accounts';
import Events from './Events';
import Groups from './Groups';
import Users from './Users';

type PageDef = { label: string; description: string; icon: ReactNode; Page: ComponentType<{ me: User }>; adminOnly?: boolean };
const PAGES: Record<string, PageDef> = {
  accounts: { label: 'Tài khoản', description: 'Tài khoản bạn sở hữu hoặc được chia sẻ. Chọn nhiều dòng để chia sẻ hàng loạt.', icon: <KeyOutlined />, Page: Accounts },
  groups: { label: 'Nhóm', description: 'Gom người dùng thành nhóm để chia sẻ một lần cho cả nhóm.', icon: <TeamOutlined />, Page: Groups },
  events: { label: 'Lịch sử đăng nhập', description: 'Ai đã dùng tài khoản nào, ở đâu, khi nào.', icon: <HistoryOutlined />, Page: Events },
  users: { label: 'Người dùng', description: 'Tạo, vô hiệu hoặc đặt lại mật khẩu cho thành viên.', icon: <UserOutlined />, Page: Users, adminOnly: true },
};

function Manage() {
  const user = useAuth();
  if (user === undefined) return <Spin style={{ margin: 48 }} />;
  if (!user) {
    return (
      <Flex justify="center" align="center" style={{ minHeight: '100vh' }}>
        <Card style={{ width: 420, margin: 16 }} styles={{ body: { padding: 28 } }}>
          <Login />
        </Card>
      </Flex>
    );
  }
  return <Shell me={user} />;
}

function Shell({ me }: { me: User }) {
  const { token } = theme.useToken();
  const { pref } = useContext(ThemeContext);
  const [page, setPage] = useState('accounts');
  const { Page, label, description } = PAGES[page]!;
  const items = Object.entries(PAGES)
    .filter(([, p]) => !p.adminOnly || me.role === 'admin')
    .map(([key, p]) => ({ key, icon: p.icon, label: p.label }));
  const border = `1px solid ${token.colorBorderSecondary}`;

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {/* Sticky so the theme picker and user block stay visible however long the table is. */}
      <Layout.Sider width={240} breakpoint="lg" collapsedWidth={0} theme="light" style={{ borderRight: border, position: 'sticky', top: 0, height: '100vh' }}>
        <Flex vertical style={{ height: '100%' }}>
          <div style={{ padding: '20px 20px 12px' }}>
            <Brand size={30} tagline="Kho tài khoản của team" />
          </div>
          <Menu mode="inline" selectedKeys={[page]} items={items} onClick={(e) => setPage(e.key)} style={{ borderInlineEnd: 0, flex: 1 }} />
          <Flex align="center" justify="space-between" gap={8} style={{ padding: '0 16px 12px' }}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Giao diện: {THEME_LABEL[pref]}
            </Typography.Text>
            <Segmented size="small" value={pref} options={THEME_OPTIONS} onChange={(v) => setTheme(v as ThemePref)} />
          </Flex>
          <Flex align="center" gap={10} style={{ padding: 16, borderTop: border }}>
            <Initial text={me.name || me.email} size={34} round />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Typography.Text strong ellipsis style={{ display: 'block', fontSize: 13 }}>
                {me.name || me.email}
              </Typography.Text>
              <Flex gap={6} align="center">
                {me.name && (
                  <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>
                    {me.email}
                  </Typography.Text>
                )}
                <Tag color={me.role === 'admin' ? 'gold' : undefined} style={{ marginInlineEnd: 0, fontSize: 11, lineHeight: '18px' }}>
                  {me.role === 'admin' ? 'Admin' : 'Thành viên'}
                </Tag>
              </Flex>
            </div>
            <Tooltip title="Đăng xuất">
              <Button type="text" icon={<LogoutOutlined />} aria-label="Đăng xuất" onClick={logout} />
            </Tooltip>
          </Flex>
        </Flex>
      </Layout.Sider>
      <Layout>
        <Layout.Content style={{ padding: '24px 28px', minWidth: 0 }}>
          <div style={{ marginBottom: 20 }}>
            <Typography.Title level={3} style={{ margin: 0, letterSpacing: -0.3 }}>
              {label}
            </Typography.Title>
            <Typography.Text type="secondary">{description}</Typography.Text>
          </div>
          <Card styles={{ body: { padding: 20 } }}>
            <Page key={page} me={me} />
          </Card>
        </Layout.Content>
      </Layout>
    </Layout>
  );
}

mount(<Manage />);
