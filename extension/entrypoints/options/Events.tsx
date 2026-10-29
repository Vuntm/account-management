import { Alert, DatePicker, Select, Space, Table, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { api, type AccountSummary, type LoginEvent, type User } from '@/lib/api';

type Filters = { accountId?: string; userId?: string; from?: string; to?: string };
const PAGE_SIZE = 50;

export default function Events({ me }: { me: User }) {
  const [filters, setFilters] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: LoginEvent[]; total: number }>({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  useEffect(() => {
    api<AccountSummary[]>('/accounts').then(setAccounts);
    api<User[]>('/users').then(setUsers);
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
    for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
    api<typeof data>(`/events?${params}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [filters, page]);

  const update = (patch: Filters) => {
    setPage(1);
    setFilters({ ...filters, ...patch });
  };

  return (
    <>
      <Space style={{ marginBottom: 16 }} wrap>
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Tài khoản"
          style={{ width: 280 }}
          onChange={(accountId) => update({ accountId })}
          options={accounts.map((a) => ({ value: a.id, label: `${a.username || a.email} @ ${a.origin}` }))}
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Người dùng"
          style={{ width: 220 }}
          onChange={(userId) => update({ userId })}
          options={users.map((u) => ({ value: u.id, label: u.email }))}
        />
        <DatePicker.RangePicker
          onChange={(range) => update({ from: range?.[0]?.startOf('day').toISOString(), to: range?.[1]?.endOf('day').toISOString() })}
        />
      </Space>
      {me.role !== 'admin' && (
        <Alert type="info" showIcon title="Bạn thấy lượt đăng nhập của chính mình và của mọi người trên các tài khoản bạn có quyền Quản lý." style={{ marginBottom: 16 }} />
      )}
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={data.items}
        scroll={{ x: 'max-content' }}
        pagination={{ current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }}
        columns={[
          { title: 'Thời gian', dataIndex: 'createdAt', render: (t: string) => new Date(t).toLocaleString('vi-VN') },
          { title: 'Người dùng', dataIndex: 'userEmail' },
          {
            title: 'Tài khoản',
            key: 'account',
            render: (_, e) => (e.accountId ? e.username || '(theo email)' : <Typography.Text type="secondary">đã xóa</Typography.Text>),
          },
          { title: 'Trang', dataIndex: 'url', render: (u: string) => <Typography.Text ellipsis style={{ maxWidth: 320 }}>{u}</Typography.Text> },
          { title: 'IP', dataIndex: 'ip' },
          {
            title: 'Trình duyệt',
            dataIndex: 'userAgent',
            render: (ua: string) => (
              <Typography.Text type="secondary" ellipsis style={{ maxWidth: 240 }}>
                {ua}
              </Typography.Text>
            ),
          },
        ]}
      />
    </>
  );
}
