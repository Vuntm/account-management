import { DeleteOutlined, EditOutlined, EyeInvisibleOutlined, EyeOutlined, PlusOutlined, ShareAltOutlined, TeamOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { App, Button, Drawer, Flex, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { Initial } from '@/components/Brand';
import { api, PERMISSION_LABEL, type Account, type AccountSummary, type Group, type Permission, type Share, type User } from '@/lib/api';
import { quickLogin } from '@/lib/messages';
import { hostOf } from '@/lib/theme';

const PERMISSION_OPTIONS = ([1, 2, 3] as const).map((p) => ({ value: p, label: PERMISSION_LABEL[p] }));
const PERMISSION_COLOR: Record<Permission, string> = { 1: 'default', 2: 'processing', 3: 'success' };

export default function Accounts({ me }: { me: User }) {
  const { message } = App.useApp();
  const [rows, setRows] = useState<AccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [sharing, setSharing] = useState<string[] | null>(null);
  const [sharesOf, setSharesOf] = useState<AccountSummary | null>(null);

  async function load() {
    setLoading(true);
    try {
      setRows(await api<AccountSummary[]>('/accounts'));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function toggleReveal(id: string) {
    if (revealed[id] !== undefined) {
      const { [id]: _, ...rest } = revealed;
      return setRevealed(rest);
    }
    const a = await api<Account>(`/accounts/${id}`);
    setRevealed({ ...revealed, [id]: a.password });
  }

  async function remove(id: string) {
    await api(`/accounts/${id}`, { method: 'DELETE' });
    message.success('Đã xóa');
    load();
  }

  async function openQuick(id: string) {
    const warning = await quickLogin(id);
    if (warning) message.warning(warning, 6);
  }

  const q = search.trim().toLowerCase();
  const visible = q ? rows.filter((r) => [r.origin, r.username, r.email].some((v) => v.toLowerCase().includes(q))) : rows;
  const canShareSelected = selected.length > 0 && selected.every((id) => rows.find((r) => r.id === id)?.permission === 3);

  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 16 }}>
        <Input.Search placeholder="Tìm theo trang, tên đăng nhập, email" allowClear onChange={(e) => setSearch(e.target.value)} style={{ width: 320 }} />
        <Space>
          <Tooltip title={selected.length && !canShareSelected ? 'Cần quyền Quản lý trên mọi tài khoản đã chọn' : ''}>
            <Button icon={<ShareAltOutlined />} disabled={!canShareSelected} onClick={() => setSharing(selected)}>
              Chia sẻ {selected.length ? `(${selected.length})` : ''}
            </Button>
          </Tooltip>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing('new')}>
            Thêm tài khoản
          </Button>
        </Space>
      </Flex>

      <Table
        rowKey="id"
        loading={loading}
        dataSource={visible}
        rowSelection={{ selectedRowKeys: selected, onChange: (keys) => setSelected(keys as string[]) }}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        columns={[
          {
            title: 'Trang web',
            dataIndex: 'origin',
            ellipsis: true,
            sorter: (a, b) => a.origin.localeCompare(b.origin),
            render: (o: string, r) => (
              <Flex align="center" gap={10}>
                <Initial text={hostOf(o)} size={30} />
                <div style={{ minWidth: 0 }}>
                  <Typography.Link href={r.url} target="_blank" rel="noreferrer" title={r.url} ellipsis style={{ display: 'block', fontWeight: 500 }}>
                    {hostOf(o)}
                  </Typography.Link>
                  <Typography.Text type="secondary" ellipsis style={{ display: 'block', fontSize: 12 }}>
                    {r.url.replace(/^https?:\/\/[^/]+/, '') || '/'}
                  </Typography.Text>
                </div>
              </Flex>
            ),
          },
          {
            title: 'Tài khoản',
            dataIndex: 'username',
            ellipsis: true,
            sorter: (a, b) => (a.username || a.email).localeCompare(b.username || b.email),
            render: (u: string, r) => (
              <div style={{ minWidth: 0 }}>
                <Typography.Text ellipsis style={{ display: 'block', fontWeight: 500 }}>
                  {u || r.email}
                </Typography.Text>
                {u && r.email && (
                  <Typography.Text type="secondary" ellipsis style={{ display: 'block', fontSize: 12 }}>
                    {r.email}
                  </Typography.Text>
                )}
              </div>
            ),
          },
          {
            title: 'Mật khẩu',
            key: 'password',
            render: (_, r) => (
              <Space size={2}>
                <Typography.Text code copyable={revealed[r.id] !== undefined ? { text: revealed[r.id] } : false}>
                  {revealed[r.id] ?? '••••••'}
                </Typography.Text>
                <Button size="small" type="text" aria-label="Hiện mật khẩu" icon={revealed[r.id] !== undefined ? <EyeInvisibleOutlined /> : <EyeOutlined />} onClick={() => toggleReveal(r.id)} />
              </Space>
            ),
          },
          {
            title: 'Chủ sở hữu · Quyền',
            dataIndex: 'ownerEmail',
            ellipsis: true,
            render: (e: string, r) => (
              <div style={{ minWidth: 0 }}>
                <Typography.Text ellipsis style={{ display: 'block' }} title={e}>
                  {r.ownerId === me.id ? 'Tôi' : e}
                </Typography.Text>
                <Tag color={PERMISSION_COLOR[r.permission]} style={{ marginTop: 2, marginInlineEnd: 0, fontSize: 11, lineHeight: '18px' }}>
                  {PERMISSION_LABEL[r.permission]}
                </Tag>
              </div>
            ),
          },
          {
            title: 'Dùng lần cuối',
            dataIndex: 'lastLoginAt',
            ellipsis: true,
            responsive: ['xl'],
            sorter: (a, b) => (a.lastLoginAt ?? '').localeCompare(b.lastLoginAt ?? ''),
            render: (t: string | null, r) => (
              <div>
                {t ? (
                  new Date(t).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
                ) : (
                  <Typography.Text type="secondary">Chưa dùng</Typography.Text>
                )}
                <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>
                  Tạo {new Date(r.createdAt).toLocaleDateString('vi-VN')}
                </Typography.Text>
              </div>
            ),
          },
          {
            title: '',
            key: 'actions',
            align: 'right',
            render: (_, r) => (
              <Space size={0}>
                <Tooltip title="Đăng nhập nhanh: mở cửa sổ ẩn danh và tự đăng nhập">
                  <Button type="text" icon={<ThunderboltOutlined />} aria-label="Đăng nhập nhanh" onClick={() => openQuick(r.id)} />
                </Tooltip>
                {r.permission >= 2 && (
                  <Tooltip title="Sửa">
                    <Button type="text" icon={<EditOutlined />} onClick={async () => setEditing(await api<Account>(`/accounts/${r.id}`))} />
                  </Tooltip>
                )}
                {r.permission === 3 && (
                  <Tooltip title="Ai đang được chia sẻ">
                    <Button type="text" icon={<TeamOutlined />} onClick={() => setSharesOf(r)} />
                  </Tooltip>
                )}
                {r.permission === 3 && (
                  <Popconfirm title="Xóa tài khoản này?" description="Mọi người được chia sẻ sẽ mất quyền truy cập." onConfirm={() => remove(r.id)}>
                    <Button type="text" danger icon={<DeleteOutlined />} aria-label="Xóa" />
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />

      {editing && (
        <AccountForm
          account={editing === 'new' ? null : editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) load();
          }}
        />
      )}
      {sharing && (
        <ShareModal
          accountIds={sharing}
          me={me}
          onClose={(saved) => {
            setSharing(null);
            if (saved) setSelected([]);
          }}
        />
      )}
      {sharesOf && <SharesDrawer account={sharesOf} me={me} onClose={() => setSharesOf(null)} />}
    </>
  );
}

function AccountForm({ account, onClose }: { account: Account | null; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  async function save(values: { url: string; loginUrl?: string; username: string; email: string; password: string }) {
    setSaving(true);
    try {
      await api(account ? `/accounts/${account.id}` : '/accounts', { method: account ? 'PATCH' : 'POST', body: values });
      message.success('Đã lưu');
      onClose(true);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={account ? 'Sửa tài khoản' : 'Thêm tài khoản'} onCancel={() => onClose(false)} onOk={form.submit} confirmLoading={saving} okText="Lưu" destroyOnHidden>
      <Form
        form={form}
        layout="vertical"
        initialValues={account ?? { url: 'https://', loginUrl: 'https://' }}
        onFinish={save}
        // The login link mirrors the site URL until the user edits it (or had set a different one before).
        onValuesChange={(changed) => {
          if ('url' in changed && !form.isFieldTouched('loginUrl') && (!account || account.loginUrl === account.url)) {
            form.setFieldValue('loginUrl', changed.url);
          }
        }}
      >
        <Form.Item label="Địa chỉ trang web" name="url" rules={[{ required: true, type: 'url' }]}>
          <Input placeholder="https://example.com" />
        </Form.Item>
        <Form.Item
          label="Link màn hình đăng nhập"
          name="loginUrl"
          rules={[{ type: 'url', message: 'URL không hợp lệ' }]}
          extra="Dùng cho Đăng nhập nhanh. Mặc định lấy theo địa chỉ trang web."
        >
          <Input placeholder="https://example.com/login" />
        </Form.Item>
        <Form.Item label="Tên đăng nhập" name="username">
          <Input />
        </Form.Item>
        <Form.Item label="Email" name="email" rules={[{ type: 'email' }]}>
          <Input />
        </Form.Item>
        <Form.Item label="Mật khẩu" name="password" rules={[{ required: true }]}>
          <Input.Password />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function ShareModal({ accountIds, me, onClose }: { accountIds: string[]; me: User; onClose: (saved: boolean) => void }) {
  const { message } = App.useApp();
  const [users, setUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [targets, setTargets] = useState<string[]>([]);
  const [permission, setPermission] = useState<Permission>(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([api<User[]>('/users'), api<Group[]>('/groups')]).then(([u, g]) => {
      // Sharing with yourself is a no-op and disabled users cannot log in anyway.
      setUsers(u.filter((x) => x.id !== me.id && x.active !== false));
      setGroups(g);
    });
  }, []);

  async function save() {
    setSaving(true);
    try {
      const pick = (prefix: string) => targets.filter((t) => t.startsWith(prefix)).map((t) => t.slice(2));
      const res = await api<{ shared: number }>('/shares', {
        method: 'POST',
        body: { accountIds, userIds: pick('u:'), groupIds: pick('g:'), permission },
      });
      message.success(`Đã chia sẻ (${res.shared} lượt)`);
      onClose(true);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={`Chia sẻ ${accountIds.length} tài khoản`} onCancel={() => onClose(false)} onOk={save} okText="Chia sẻ" okButtonProps={{ disabled: !targets.length }} confirmLoading={saving}>
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Typography.Text>Chia sẻ cho người dùng hoặc nhóm</Typography.Text>
        <Select
          mode="multiple"
          style={{ width: '100%' }}
          placeholder="Chọn người hoặc nhóm"
          value={targets}
          onChange={setTargets}
          optionFilterProp="label"
          options={[
            { label: 'Nhóm', options: groups.map((g) => ({ value: `g:${g.id}`, label: `Nhóm: ${g.name}` })) },
            { label: 'Người dùng', options: users.map((u) => ({ value: `u:${u.id}`, label: u.name ? `${u.name} (${u.email})` : u.email })) },
          ]}
        />
        <Typography.Text>Quyền</Typography.Text>
        <Select style={{ width: '100%' }} value={permission} onChange={setPermission} options={PERMISSION_OPTIONS} />
        <Typography.Text type="secondary">
          Với nhóm, mỗi thành viên nhận quyền thấp hơn giữa quyền chia sẻ này và quyền của họ trong nhóm. Chia sẻ lại cho cùng người/nhóm sẽ ghi đè quyền cũ.
        </Typography.Text>
      </Space>
    </Modal>
  );
}

function SharesDrawer({ account, me, onClose }: { account: AccountSummary; me: User; onClose: () => void }) {
  const { message } = App.useApp();
  const [shares, setShares] = useState<Share[]>([]);
  const [adding, setAdding] = useState(false);
  const load = () => api<Share[]>(`/accounts/${account.id}/shares`).then(setShares);
  useEffect(() => {
    load();
  }, []);

  async function revoke(id: string) {
    await api(`/shares/${id}`, { method: 'DELETE' });
    message.success('Đã thu hồi. Nên đổi mật khẩu nếu người đó đã từng xem.');
    load();
  }

  return (
    <Drawer open title={`Chia sẻ: ${account.username || account.email} @ ${account.origin}`} size={520} onClose={onClose} extra={<Button icon={<ShareAltOutlined />} onClick={() => setAdding(true)}>Chia sẻ thêm</Button>}>
      <Table
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={shares}
        columns={[
          { title: 'Người/Nhóm', key: 'target', render: (_, s) => (s.groupName ? <span><TeamOutlined /> {s.groupName}</span> : s.userEmail) },
          { title: 'Quyền', dataIndex: 'permission', render: (p: Permission) => PERMISSION_LABEL[p] },
          {
            title: '',
            key: 'x',
            render: (_, s) => (
              <Popconfirm title="Thu hồi quyền?" onConfirm={() => revoke(s.id)}>
                <Button type="text" danger size="small">Thu hồi</Button>
              </Popconfirm>
            ),
          },
        ]}
      />
      {adding && (
        <ShareModal
          accountIds={[account.id]}
          me={me}
          onClose={(saved) => {
            setAdding(false);
            if (saved) load();
          }}
        />
      )}
    </Drawer>
  );
}
