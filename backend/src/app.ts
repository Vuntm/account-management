import jwt from '@fastify/jwt';
import Fastify from 'fastify';
import { authenticate } from './access.ts';
import accountRoutes from './routes/accounts.ts';
import eventRoutes from './routes/events.ts';
import groupRoutes from './routes/groups.ts';
import userRoutes from './routes/users.ts';

export function buildApp() {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

  // trustProxy only behind a reverse proxy; otherwise clients can forge X-Forwarded-For and the audit IP.
  const app = Fastify({ logger: !process.env.NODE_TEST_CONTEXT, trustProxy: process.env.TRUST_PROXY === '1' });
  app.register(jwt, { secret: jwtSecret, sign: { expiresIn: '12h' } });

  app.addHook('onRequest', async (req) => {
    if (!req.routeOptions.config.public) await authenticate(req);
  });

  // Fastify's default handler echoes 5xx messages (pg constraint names, stack hints) to the client.
  app.setErrorHandler((err, req, reply) => {
    const e = err as { statusCode?: number; message?: string; cause?: { code?: string } };
    const fk = e.cause?.code === '23503'; // Drizzle wraps pg errors; 23503 = a referenced userId/groupId/accountId does not exist
    const status = fk ? 400 : (e.statusCode ?? 500);
    if (status >= 500) req.log.error(err);
    reply.code(status).send({ statusCode: status, message: fk ? 'Referenced record does not exist' : status >= 500 ? 'Internal Server Error' : e.message });
  });

  app.get('/health', { config: { public: true } }, async () => ({ ok: true }));
  // People open the API URL in a browser expecting a UI; point them to the extension instead of a bare 401.
  app.get('/', { config: { public: true } }, async (_req, reply) =>
    reply
      .type('text/html; charset=utf-8')
      .send(
        '<meta name="color-scheme" content="light dark"><body style="font:16px system-ui;max-width:560px;margin:48px auto;padding:0 16px">' +
          '<h1>Account Vault API</h1><p>Server đang chạy. Đây là API, không có giao diện.</p>' +
          '<p>Đăng nhập bằng <b>extension Account Vault</b>: bấm icon extension trên thanh công cụ, ' +
          'hoặc mở trang quản lý (chuột phải icon → <i>Tùy chọn</i>).</p></body>',
      ),
  );
  app.register(userRoutes);
  app.register(accountRoutes);
  app.register(groupRoutes);
  app.register(eventRoutes);
  return app;
}
