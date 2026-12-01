import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('API (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('/search (POST)', () => {
    return request(app.getHttpServer())
      .post('/search')
      .send({
        company: 'Shopify',
        title: 'Marketing Manager',
        role: 'Growth / Marketing',
      })
      .expect(201)
      .expect((res) => {
        expect(Array.isArray(res.body.candidates)).toBe(true);
        expect(res.body.candidates.length).toBeGreaterThan(0);
        expect(res.body.candidates[0].reliabilityScore).toBeGreaterThan(0);
        expect(res.body.candidates[0].prospect.company.value).toBe('Shopify');
      });
  });
});
