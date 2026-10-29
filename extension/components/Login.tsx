import { Alert, Button, Checkbox, Flex, Form, Input, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { Mark } from '@/components/Brand';
import { DEFAULT_SERVER, getServer, login, setupAdmin } from '@/lib/api';

type Values = { server: string; email: string; password: string; setup: boolean };

/** `onSetup` runs after the first admin is created (popup uses it to open the manage page). */
export default function Login({ onSetup }: { onSetup?: () => void } = {}) {
  const [form] = Form.useForm<Values>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getServer().then((server) => form.setFieldValue('server', server));
  }, [form]);

  async function submit({ server, email, password, setup }: Values) {
    setLoading(true);
    setError('');
    try {
      await (setup ? setupAdmin : login)(server, email, password);
      if (setup) onSetup?.();
    } catch (e) {
      setError((e as Error).message === 'Failed to fetch' ? 'Không kết nối được server' : (e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Flex vertical gap={20}>
      <Flex vertical align="center" gap={10} style={{ textAlign: 'center', paddingTop: 4 }}>
        <Mark size={48} />
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Account Vault
          </Typography.Title>
          <Typography.Text type="secondary">Kho tài khoản dùng chung của team</Typography.Text>
        </div>
      </Flex>
      <Form form={form} layout="vertical" size="large" onFinish={submit} initialValues={{ server: DEFAULT_SERVER, setup: false }} requiredMark={false}>
        {error && <Alert type="error" title={error} showIcon style={{ marginBottom: 16 }} />}
        <Form.Item label="Email" name="email" rules={[{ required: true, type: 'email', message: 'Nhập email hợp lệ' }]}>
          <Input autoComplete="username" placeholder="ban@congty.vn" />
        </Form.Item>
        <Form.Item label="Mật khẩu" name="password" rules={[{ required: true, min: 8, message: 'Ít nhất 8 ký tự' }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Form.Item label="Server" name="server" rules={[{ required: true, type: 'url', message: 'Nhập URL, ví dụ https://vault.congty.vn' }]} style={{ marginBottom: 12 }}>
          <Input placeholder="https://vault.congty.vn" />
        </Form.Item>
        <Form.Item name="setup" valuePropName="checked" style={{ marginBottom: 16 }}>
          <Checkbox>Lần đầu cài đặt: tạo tài khoản admin</Checkbox>
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={loading} block>
          Đăng nhập
        </Button>
      </Form>
    </Flex>
  );
}
