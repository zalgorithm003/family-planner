import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  webDir: string | null;
  initialAdminPin: string;
  logLevel: string;
  trustProxy: boolean;
  pluginWorkerUrl: string;
}

const here = path.dirname(fileURLToPath(import.meta.url));

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = path.resolve(env.DATA_DIR ?? path.join(process.cwd(), 'data'));
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '0.0.0.0',
    dataDir,
    // In production the web bundle sits next to the server bundle; in dev Vite serves it.
    webDir: env.WEB_DIR ? path.resolve(env.WEB_DIR) : path.resolve(here, '../../web/dist'),
    initialAdminPin: env.ADMIN_PIN ?? '1234',
    logLevel: env.LOG_LEVEL ?? 'info',
    trustProxy: env.TRUST_PROXY === '1',
    pluginWorkerUrl: env.PLUGIN_WORKER_URL ?? 'http://127.0.0.1:8000',
  };
}
