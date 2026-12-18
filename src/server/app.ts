import express from 'express';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { apiRouter, publicAuthRouter, publicFeedbackRouter } from './api.ts';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  app.get('/api/health', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      res.json({
        ok: true,
        db: 'connected',
        runtime: process.env['VERCEL'] ? 'vercel-serverless' : 'node-server',
      });
    } catch (error) {
      console.error('Health check database ping failed:', error);
      res.status(500).json({
        ok: false,
        db: 'disconnected',
        runtime: process.env['VERCEL'] ? 'vercel-serverless' : 'node-server',
      });
    }
  });

  app.use('/api/public/auth', publicAuthRouter);
  app.use('/api/public', publicFeedbackRouter);
  app.use('/api', apiRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  return app;
}
