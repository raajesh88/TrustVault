import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import env from './config/env.js';
import { rejectNoSqlInjection } from './middleware/sanitize.js';
import { createApiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'", ...env.allowedOrigins],
        },
      },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS policy'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
      exposedHeaders: ['Content-Disposition'],
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(rejectNoSqlInjection);

  const sessionStore =
    mongoose.connection.readyState === 1
      ? MongoStore.create({
          client: mongoose.connection.getClient(),
          dbName: env.mongodbDbName,
          collectionName: 'sessions',
          ttl: env.sessionTtlSeconds,
          autoRemove: 'native',
        })
      : MongoStore.create({
          mongoUrl: env.mongodbUri,
          dbName: env.mongodbDbName,
          collectionName: 'sessions',
          ttl: env.sessionTtlSeconds,
          autoRemove: 'native',
        });

  const sameSite = process.env.COOKIE_SAMESITE || (env.isProduction ? 'none' : 'lax');

  app.use(
    session({
      name: env.cookieName,
      secret: env.sessionSecret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      rolling: false,
      cookie: {
        httpOnly: true,
        secure: env.isProduction,
        sameSite,
        maxAge: env.sessionTtlSeconds * 1000,
        path: '/',
      },
    })
  );

  app.use('/api', createApiLimiter());

  app.get('/', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'trustvault-api',
      health: '/api/health',
    });
  });

  app.get('/favicon.ico', (_req, res) => {
    res.status(204).end();
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'trustvault-api',
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      databaseName: mongoose.connection.name || null,
    });
  });

  app.use('/api/auth', createAuthRouter());
  app.use('/api/users', userRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
