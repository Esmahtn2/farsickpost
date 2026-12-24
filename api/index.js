// Vercel işlevi: yalnızca bekleme listesi ve panel. Yönlendirmeler vercel.json içinde (/api/*, /k/*).
import express from 'express';
import { createWaitlistRouter } from '../server/waitlist.js';
import { getDb } from '../server/waitlistDb.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(createWaitlistRouter({ getDb }));
app.use((req, res) => res.status(404).json({ error: 'not_found' }));

export default app;
