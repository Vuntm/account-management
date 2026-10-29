import { DeleteOutlined, PlusOutlined, TeamOutlined } from '@ant-design/icons';
import { App, Button, Checkbox, Drawer, Flex, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { api, PERMISSION_LABEL, type Group, type Member, type Permission, type User } from '@/lib/api';

const PERMISSION_OPTIONS = ([1, 2, 3] as const).map((p) => ({ value: p, label: PERMISSION_LABEL[p] }));

export default function Groups({ me }: { me: User }) {
  const { message } = App.useApp();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<Group | null>(null);

  const load = () =>
    api<Group[]>('/groups')
      .then(setGroups)
      .catch((e) => message.error(e.message))
      .finally(() => setLoading(false));
  useEffect(() => {
    load();
  }, []);

  const canAdmin = (g: Group) => me.role === 'admin' || !!g.isAdmin;

  async function create({ name }: { name: string }) {
    await api('/groups', { method: 'POST', body: { name } });
    setCreating(false);
    load();
  }

  async function remove(id: string) {
    await api(`/groups/${id}`, { method: 'DELETE' });
    message.success('Đã xóa nhóm');
    load();
  }

  return (
    <>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)} style={{ marginBottom: 16 }}>
        Tạo nhóm
      </Button>
      <Table
        rowKey="id"
        loading={loading}
        dataSource={groups}
        pagination={false}
        columns={[
          { title: 'Tên nhóm', dataIndex: 'name', ellipsis: true, sorter: (a, b) => a.name.localeCompare(b.name), render: (n: string) => <span style={{ fontWeight: 500 }}>{n}</span> },
          { title: 'Thành viên', dataIndex: 'memberCount', render: (n: number | null) => n ?? 0 },
          {
            title: 'Vai trò của tôi',
            key: 'mine',
            render: (_, g) =>
              g.myPermission ? (
                <Space size={4}>
                  <Tag>{PERMISSION_LABEL[g.myPermission]}</Tag>
                  {g.isAdmin && <Tag color="gold">Admin nhóm</Tag>}
                </Space>
              ) : (
                <Tag>Không là thành viên</Tag>
              ),
          },
          {
            title: '',
            key: 'actions',
            align: 'right',
            render: (_, g) => (
              <Space size={0}>
                <Button type="text" icon={<TeamOutlined />} onClick={() => setOpen(g)}>
                  Thành viên
                </Button>
                {canAdmin(g) && (
                  <Popconfirm title="Xóa nhóm?" description="Các tài khoản đã chia sẻ cho nhóm sẽ bị thu hồi." onConfirm={() => remove(g.id)}>
                    <Button type="text" danger icon={<DeleteOutlined />} aria-label="Xóa nhóm" />
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />

      <Modal open={creating} title="Tạo nhóm" footer={null} onCancel={() => setCreating(false)} destroyOnHidden>
        <Form layout="vertical" onFinish={create}>
          <Form.Item label="Tên nhóm" name="name" rules={[{ required: true, max: 100 }]}>
            <Input autoFocus />
          </Form.Item>
          <Button type="primary" htmlType="submit">
            Tạo
          </Button>
        </Form>
      </Modal>

      {open && (
        <MembersDrawer
          group={open}
          editable={canAdmin(open)}
          onClose={() => {
            setOpen(null);
            load();
          }}
        />
      )}
    </>
  );
}

function MembersDrawer({ group, editable, onClose }: { group: Group; editable: boolean; onClose: () => void }) {
  const { message } = App.useApp();
  const [members, setMembers] = useState<Member[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [form] = Form.useForm<{ userIds: string[]; permission: Permission; isAdmin: boolean }>();

  const load = () => api<Member[]>(`/groups/${group.id}/members`).then(setMembers);
  useEffect(() => {
    load();
    if (editable) api<User[]>('/users').then(setUsers);
  }, []);

  async function upsert(userIds: string[], permission: Permission, isAdmin: boolean) {
    try {
      await api(`/groups/${group.id}/members`, { method: 'PUT', body: { userIds, permission, isAdmin } });
      load();
    } catch (e) {
      message.error((e as Error).message);
    }
  }

  async function removeMember(userId: string) {
    await api(`/groups/${group.id}/members/${userId}`, { method: 'DELETE' });
    message.success('Đã xóa khỏi nhóm. Nên đổi mật khẩu các tài khoản người đó từng xem.');
    load();
  }

  const memberIds = new Set(members.map((m) => m.userId));

  return (
    <Drawer open title={`Nhóm: ${group.name}`} size={640} onClose={onClose}>
      {editable && (
        <Form
          form={form}
          layout="vertical"
          initialValues={{ permission: 1, isAdmin: false }}
          onFinish={async (v) => {
            await upsert(v.userIds, v.permission, v.isAdmin);
            form.resetFields(['userIds']);
          }}
        >
          <Form.Item label="Thêm thành viên" name="userIds" rules={[{ required: true, message: 'Chọn ít nhất 1 người' }]}>
            <Select
              mode="multiple"
              placeholder="Chọn người dùng"
              optionFilterProp="label"
              options={users.filter((u) => !memberIds.has(u.id)).map((u) => ({ value: u.id, label: u.name ? `${u.name} (${u.email})` : u.email }))}
            />
          </Form.Item>
          <Flex gap={12} align="center" wrap>
            <Form.Item label="Quyền" name="permission" style={{ minWidth: 140 }}>
              <Select options={PERMISSION_OPTIONS} />
            </Form.Item>
            <Form.Item name="isAdmin" valuePropName="checked" label=" ">
              <Checkbox>Admin nhóm (thêm/xóa thành viên)</Checkbox>
            </Form.Item>
            <Form.Item label=" ">
              <Button type="primary" htmlType="submit">
                Thêm
              </Button>
            </Form.Item>
          </Flex>
        </Form>
      )}
      <Table
        rowKey="userId"
        size="small"
        pagination={false}
        dataSource={members}
        columns={[
          { title: 'Thành viên', dataIndex: 'email', render: (e: string, m) => (m.name ? `${m.name} (${e})` : e) },
          {
            title: 'Quyền',
            dataIndex: 'permission',
            render: (p: Permission, m) =>
              editable ? (
                <Select size="small" value={p} options={PERMISSION_OPTIONS} onChange={(v) => upsert([m.userId], v, m.isAdmin)} style={{ width: 110 }} />
              ) : (
                PERMISSION_LABEL[p]
              ),
          },
          {
            title: 'Admin nhóm',
            dataIndex: 'isAdmin',
            render: (a: boolean, m) => <Checkbox checked={a} disabled={!editable} onChange={(e) => upsert([m.userId], m.permission, e.target.checked)} />,
          },
          ...(editable
            ? [
                {
                  title: '',
                  key: 'x',
                  render: (_: unknown, m: Member) => (
                    <Popconfirm title="Xóa khỏi nhóm?" onConfirm={() => removeMember(m.userId)}>
                      <Button type="text" danger size="small">
                        Xóa
                      </Button>
                    </Popconfirm>
                  ),
                },
              ]
            : []),
        ]}
      />
    </Drawer>
  );
}
