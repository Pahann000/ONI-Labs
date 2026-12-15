import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { MicroserviceOptions } from '@nestjs/microservices';
import { ValidationPipe } from '@nestjs/common';
import { kafkaOptionsFactory } from './config/kafka/kafka.config.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.setGlobalPrefix(config.get('HTTP_PREFIX') ?? '/api/transaction');

  //установка соединения с Kafka
  app.connectMicroservice<MicroserviceOptions>(kafkaOptionsFactory());

  app.useGlobalPipes(
  new ValidationPipe({
    transform: true,
      whitelist: true,
    transformOptions: { enableImplicitConversion: true },
  }),
);

  //настройка Swagger
  const configSwagger = new DocumentBuilder()
    .setTitle(`${config.get('SERVICE_NAME')} microservice`)
    .setDescription('API Documentation')
    .addServer('/')
    .build();

  const document = SwaggerModule.createDocument(app, configSwagger);

  SwaggerModule.setup(`${config.get('HTTP_PREFIX')}/docs`, app, document);
  //подписка на брокер сообщений
  await app.startAllMicroservices();
  await app.listen(config.get('HTTP_PORT') ?? 9002);
}
await bootstrap();
