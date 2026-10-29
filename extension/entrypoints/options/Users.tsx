import { PlusOutlined } from '@ant-design/icons';
import { App, Button, Form, Input, Modal, Select, Switch, Table, Tag, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { api, type Role, type User } from '@/lib/api';

const ROLE_OPTIONS = [
  { value: 'user', label: 'Người dùng' },
  { value: 'admin', label: 'Admin hệ thống' },
];

export default function Users({ me }: { me: User }) {
  const { message } = App.useApp();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<User | 'new' | null>(null);

  const load = () =>
    api<User[]>('/users')
      .then(setUsers)
      .finally(() => setLoading(false));
  useEffect(() => {
    load();
  }, []);

  async function patch(id: string, body: Partial<User> & { password?: string }) {
    try {
      await api(`/users/${id}`, { method: 'PATCH', body });
      load();
      return true;
    } catch (e) {
      message.error((e as Error).message);
      return false;
    }
  }

  async function save(v: { email: string; name: string; password?: string; role: Role }) {
    if (modal === 'new') {
      try {
        await api('/users', { method: 'POST', body: v });
      } catch (e) {
        return message.error((e as Error).message);
      }
      load();
    } else if (modal && !(await patch(modal.id, { name: v.name, ...(v.password ? { password: v.password } : {}) }))) {
      return;
    }
    message.success('Đã lưu');
    setModal(null);
  }

  return (
    <>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal('new')} style={{ marginBottom: 16 }}>
        Tạo người dùng
      </Button>
      <Table
        rowKey="id"
        loading={loading}
        dataSource={users}
        pagination={false}
        scroll={{ x: 'max-content' }}
        columns={[
          {
            title: 'Email',
            dataIndex: 'email',
            ellipsis: true,
            render: (e: string, u) => (
              <>
                {e} {u.id === me.id && <Tag>Tôi</Tag>}
              </>
            ),
          },
          { title: 'Tên', dataIndex: 'name', ellipsis: true, render: (n: string) => n || <Typography.Text type="secondary">—</Typography.Text> },
          {
            title: 'Vai trò',
            dataIndex: 'role',
            render: (r: Role, u) => (
              <Select size="small" value={r} options={ROLE_OPTIONS} disabled={u.id === me.id} onChange={(role) => patch(u.id, { role })} style={{ width: 150 }} />
            ),
          },
          {
            title: 'Hoạt động',
            dataIndex: 'active',
            render: (a: boolean, u) => (
              <Switch size="small" checked={a} disabled={u.id === me.id} onChange={(active) => patch(u.id, { active })} />
            ),
          },
          {
            title: '',
            key: 'edit',
            align: 'right',
            render: (_, u) => (
              <Button type="link" onClick={() => setModal(u)}>
                Sửa / đặt lại mật khẩu
              </Button>
            ),
          },
        ]}
      />
      {modal && (
        <Modal open title={modal === 'new' ? 'Tạo người dùng' : `Sửa ${modal.email}`} footer={null} onCancel={() => setModal(null)} destroyOnHidden>
          <Form layout="vertical" onFinish={save} initialValues={modal === 'new' ? { role: 'user' } : modal}>
            <Form.Item label="Email" name="email" rules={[{ required: true, type: 'email' }]}>
              <Input disabled={modal !== 'new'} />
            </Form.Item>
            <Form.Item label="Tên" name="name">
              <Input />
            </Form.Item>
            <Form.Item
              label={modal === 'new' ? 'Mật khẩu' : 'Mật khẩu mới (bỏ trống nếu không đổi)'}
              name="password"
              rules={[{ required: modal === 'new', min: 8 }]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            {modal === 'new' && (
              <Form.Item label="Vai trò" name="role">
                <Select options={ROLE_OPTIONS} />
              </Form.Item>
            )}
            <Button type="primary" htmlType="submit">
              Lưu
            </Button>
          </Form>
        </Modal>
      )}
    </>
  );
}
