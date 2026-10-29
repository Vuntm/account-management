import { buildApp } from './app.ts';

const app = buildApp();
// `docker stop` sends SIGTERM: finish in-flight requests instead of dying mid-request.
process.on('SIGTERM', () => app.close());
await app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' });

// Free hosts (Render) sleep after 15 min without inbound traffic; hitting our own public URL counts as traffic.
// ponytail: self-ping; switch to an external monitor (cron-job.org, UptimeRobot) if the host stops counting it.
const keepalive = process.env.KEEPALIVE_URL;
if (keepalive) setInterval(() => fetch(keepalive).catch(() => {}), 10 * 60_000).unref();
