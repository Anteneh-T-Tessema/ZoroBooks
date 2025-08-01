import request from 'supertest';
import { app } from '../index';
// ...existing code...

describe('Analytics Endpoints', () => {
  it('GET /analytics/health should return status ok', async () => {
    const res = await request(app).get('/analytics/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body).toHaveProperty('timestamp');
  });

  // Add more endpoint tests here as you export app from index.ts
});
