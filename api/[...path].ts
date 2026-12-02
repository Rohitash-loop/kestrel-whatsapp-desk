import type { Express, Request, Response } from 'express';
import { createApiApp } from '../server.ts';

let appPromise: Promise<Express> | undefined;

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    appPromise ??= createApiApp();
    const app = await appPromise;
    app(req, res);
  } catch (error) {
    appPromise = undefined;
    console.error('Failed to initialize API app:', error);
    res.status(500).json({ error: 'The API service could not be initialized.' });
  }
}
