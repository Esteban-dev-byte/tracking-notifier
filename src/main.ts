import 'reflect-metadata';
import { createApp } from './create-app';
import { loadConfig } from './infrastructure/config/app-config';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const app = await createApp(config);
  await app.listen(config.port);
}

bootstrap().catch((error: Error) => {
  console.error(JSON.stringify({ level: 60, msg: 'could not start', error: error.message }));
  process.exit(1);
});
