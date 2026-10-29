import { buildApp } from './app.ts';

const app = buildApp();
// `docker stop` sends SIGTERM: finish in-flight requests instead of dying mid-request.
process.on('SIGTERM', () => app.close());
await app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' });
