import { AppstoreOutlined, CopyOutlined, KeyOutlined, LoginOutlined, LogoutOutlined, PlusOutlined, SettingOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { App, Button, Divider, Empty, Flex, Form, Input, Space, Spin, Tag, theme, Tooltip, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { browser } from '#imports';
import { Brand, Initial } from '@/components/Brand';
import Login from '@/components/Login';
import { mount } from '@/components/Root';
import { api, logout, type Account, type AccountSummary } from '@/lib/api';
import { quickLogin, type TabMessage } from '@/lib/messages';
import { hostOf } from '@/lib/theme';
import { useAuth } from '@/lib/useAuth';

function Popup() {
  const user = useAuth();
  if (user === undefined) return <Spin style={{ margin: 24 }} />;
  return (
    <div style={{ width: 380, padding: 16 }}>
      {user ? <Vault email={user.email} /> : <Login onSetup={() => browser.runtime.openOptionsPage()} />}
    </div>
  );
}

const openManage = () => browser.runtime.openOptionsPage();

function Vault({ email }: { email: string }) {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [tab, setTab] = useState<{ id: number; url: string; origin: string } | null>(null);
  const [accounts, setAccounts] = useState<AccountSummary[] | null>(null);
  const [adding, setAdding] = useState(false);

  async function load() {
    const [t] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!t?.id || !t.url?.startsWith('http')) return setAccounts([]);
    const origin = new URL(t.url).origin;
    setTab({ id: t.id, url: t.url, origin });
    setAccounts(await api<AccountSummary[]>(`/accounts?origin=${encodeURIComponent(origin)}`));
  }
  useEffect(() => {
    load().catch((e) => message.error(e.message));
  }, []);

  async function copy(text: string, label: string) {
    await navigator.clipboard.writeText(text);
    message.success(`Đã copy ${label}`);
  }

  async function fill(id: string) {
    try {
      await browser.tabs.sendMessage(tab!.id, { type: 'fill', id } satisfies TabMessage);
    } catch {
      // No content script in this tab (opened before the extension was installed/updated).
      return message.error('Tải lại trang rồi thử lại');
    }
    window.close();
  }

  async function openQuick(id: string) {
    const warning = await quickLogin(id);
    if (warning) message.warning(warning, 6);
    else window.close();
  }

  async function add(values: { username?: string; email?: string; password: string }) {
    await api('/accounts', { method: 'POST', body: { url: tab!.url, ...values } });
    message.success('Đã lưu');
    setAdding(false);
    load();
  }

  const host = tab ? hostOf(tab.origin) : null;
  const card = { background: token.colorBgContainer, border: `1px solid ${token.colorBorderSecondary}`, borderRadius: token.borderRadiusLG };

  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" align="center">
        <Brand size={26} />
        <Space size={0}>
          <Tooltip title="Trang quản lý">
            <Button type="text" icon={<SettingOutlined />} aria-label="Trang quản lý" onClick={openManage} />
          </Tooltip>
          <Tooltip title="Đăng xuất">
            <Button type="text" icon={<LogoutOutlined />} aria-label="Đăng xuất" onClick={logout} />
          </Tooltip>
        </Space>
      </Flex>

      {accounts === null ? (
        <Spin style={{ margin: '16px auto' }} />
      ) : !tab ? (
        // New tab page, chrome:// and the like: nothing to fill, so point to the manage page instead of a dead end.
        <div style={{ ...card, padding: 16, textAlign: 'center' }}>
          <Typography.Text strong style={{ display: 'block' }}>
            Mở một trang web để tự điền
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>
            Toàn bộ tài khoản, nhóm, người dùng và lịch sử nằm ở trang quản lý.
          </Typography.Text>
          <Button type="primary" block icon={<AppstoreOutlined />} onClick={openManage}>
            Mở trang quản lý
          </Button>
        </div>
      ) : (
        <Flex align="center" gap={10} style={{ ...card, padding: '10px 12px' }}>
          <Initial text={host!} size={36} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
              Trang hiện tại
            </Typography.Text>
            <Typography.Text strong ellipsis style={{ display: 'block' }}>
              {host}
            </Typography.Text>
          </div>
          {accounts.length > 0 && <Tag style={{ marginInlineEnd: 0 }}>{accounts.length} tài khoản</Tag>}
        </Flex>
      )}

      {accounts === null || !tab ? null : accounts.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có tài khoản cho trang này" style={{ margin: '8px 0' }} />
      ) : (
        <Flex vertical gap={8}>
          {accounts.map((a) => (
            <Flex key={a.id} align="center" gap={10} style={{ ...card, padding: '8px 8px 8px 12px' }}>
              <Initial text={a.username || a.email} size={32} round />
              <div style={{ flex: 1, minWidth: 0 }}>
                <Typography.Text strong ellipsis style={{ display: 'block' }}>
                  {a.username || a.email}
                </Typography.Text>
                {a.username && a.email && (
                  <Typography.Text type="secondary" ellipsis style={{ display: 'block', fontSize: 12 }}>
                    {a.email}
                  </Typography.Text>
                )}
              </div>
              <Space size={0}>
                <Tooltip title="Copy tên đăng nhập">
                  <Button type="text" icon={<CopyOutlined />} aria-label="Copy tên đăng nhập" onClick={() => copy(a.username || a.email, 'tên đăng nhập')} />
                </Tooltip>
                <Tooltip title="Copy mật khẩu">
                  <Button
                    type="text"
                    icon={<KeyOutlined />}
                    aria-label="Copy mật khẩu"
                    onClick={async () => copy((await api<Account>(`/accounts/${a.id}`)).password, 'mật khẩu')}
                  />
                </Tooltip>
                <Tooltip title="Đăng nhập nhanh trong cửa sổ ẩn danh">
                  <Button type="text" icon={<ThunderboltOutlined />} aria-label="Đăng nhập nhanh" onClick={() => openQuick(a.id)} />
                </Tooltip>
                <Button type="primary" icon={<LoginOutlined />} onClick={() => fill(a.id)}>
                  Điền
                </Button>
              </Space>
            </Flex>
          ))}
        </Flex>
      )}

      {tab &&
        (adding ? (
          <div style={{ ...card, padding: 12 }}>
            <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
              Thêm tài khoản cho {host}
            </Typography.Text>
            <Form layout="vertical" onFinish={add} requiredMark={false}>
              <Form.Item label="Tên đăng nhập" name="username" style={{ marginBottom: 12 }}>
                <Input autoFocus />
              </Form.Item>
              <Form.Item label="Email" name="email" rules={[{ type: 'email', message: 'Email không hợp lệ' }]} style={{ marginBottom: 12 }}>
                <Input />
              </Form.Item>
              <Form.Item label="Mật khẩu" name="password" rules={[{ required: true, message: 'Nhập mật khẩu' }]} style={{ marginBottom: 12 }}>
                <Input.Password />
              </Form.Item>
              <Space>
                <Button type="primary" htmlType="submit">
                  Lưu
                </Button>
                <Button onClick={() => setAdding(false)}>Hủy</Button>
              </Space>
            </Form>
          </div>
        ) : (
          <Button icon={<PlusOutlined />} onClick={() => setAdding(true)} block>
            Thêm tài khoản cho trang này
          </Button>
        ))}

      <Divider style={{ margin: '4px 0 0' }} />
      <Flex justify="space-between" align="center" gap={8}>
        <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>
          {email}
        </Typography.Text>
        <Button type="link" size="small" icon={<AppstoreOutlined />} onClick={openManage} style={{ paddingInline: 0, flexShrink: 0 }}>
          Trang quản lý
        </Button>
      </Flex>
    </Flex>
  );
}

mount(<Popup />);
