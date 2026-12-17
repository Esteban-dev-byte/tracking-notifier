import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { Pool } from 'pg';
import { AppModule } from './app.module';
import { AppConfig } from './infrastructure/config/app-config';
import { ErrorFilter } from './infrastructure/http/error.filter';
import { createValidationPipe } from './infrastructure/http/validation';
import { migrate } from './infrastructure/postgres/migrate';

/** Builds the whole application. Used by both `main` and the tests. */
export async function createApp(config: AppConfig): Promise<NestExpressApplication> {
  const pool = new Pool({ connectionString: config.databaseUrl, connectionTimeoutMillis: 5000 });
  const app = await NestFactory.create<NestExpressApplication>(AppModule.create(config, pool), {
    bufferLogs: true,
  });
  const logger = app.get(Logger);
  app.useLogger(logger);
  // Without this handler, losing an idle connection would crash the process.
  pool.on('error', (err) => logger.error({ err }, 'database connection lost'));

  await migrate(pool);

  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '16kb' });
  app.useGlobalFilters(new ErrorFilter());
  app.useGlobalPipes(createValidationPipe());
  app.enableShutdownHooks();
  setUpOpenApi(app);
  return app;
}

function setUpOpenApi(app: NestExpressApplication): void {
  const options = new DocumentBuilder().setTitle('tracking-notifier').setVersion('1.0').build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, options));
}
