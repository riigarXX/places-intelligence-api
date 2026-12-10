import { fileURLToPath } from 'node:url';
import { createWebServer } from './app.ts';
import { loadConfig } from './config.ts';

const log = (message: string) => console.log(message);

try {
  const config = loadConfig(process.env);
  const server = await createWebServer(config, fileURLToPath(new URL('../dist/', import.meta.url)), log);
  server.listen(config.port, () => log(`Prospect Radar escuchando en el puerto ${config.port}.`));

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 10_000).unref();
    });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
