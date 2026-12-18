/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-misused-promises, @typescript-eslint/no-floating-promises, @typescript-eslint/no-confusing-void-expression, @typescript-eslint/prefer-nullish-coalescing, @typescript-eslint/return-await, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-function, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-conversion, @typescript-eslint/no-unnecessary-boolean-literal-compare, @typescript-eslint/require-await, @typescript-eslint/no-unused-expressions, @typescript-eslint/no-non-null-assertion, @typescript-eslint/prefer-optional-chain -- R2 baseline: strict fixes deferred to follow-up tasks */
import 'dotenv/config';
// Before anything that can throw while loading: a fatal error must reach the
// log as its message, not as Node's default dump of the minified source line.
import './fatal-errors.install';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { registerRoutes } from './routes';
import { seedDatabase } from './seed';
import { storage } from './storage';
import { serveStatic } from './static';
import { errorHandler } from './errors';
import { createServer } from 'http';
import { logger } from '@shared/logger';
import { startInboundEmailWorker } from './jobs/inbound-email-worker';
import { runMigrations } from './migrate';
import { extractInlineAttachments, startAttachmentSweeper } from './attachments';
import { listenHost, loopbackHostOnly } from './listen-host';
import { assertSettingsSecret } from './settings';

const app = express();
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}
const listen = listenHost();
if (listen.loopbackOnly) {
  // First, before anything reads the request: see server/listen-host.ts.
  app.use(loopbackHostOnly);
}
const httpServer = createServer(app);

declare module 'http' {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  helmet({
    contentSecurityPolicy: process.env.NODE_ENV === 'production',
  }),
);

app.use(
  '/api/',
  rateLimit({
    windowMs: 60_000,
    limit: 100,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  }),
);

app.use(
  express.json({
    // 10mb: descriptions no longer carry files, but import files written
    // before task_attachments still embed them as data: URLs, which the task
    // routes move into rows on save.
    limit: '10mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false, limit: '10mb' }));

export function log(message: string, source = 'express') {
  const formattedTime = new Date().toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  logger.info(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  res.on('finish', () => {
    const duration = Date.now() - start;
    if (path.startsWith('/api')) {
      log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
    }
  });

  next();
});

(async () => {
  // Fails closed, like CODE_HASH_KEY: production does not start without it.
  assertSettingsSecret(process.env);
  await runMigrations();
  await seedDatabase(storage);
  // Files still embedded in descriptions from before task_attachments move
  // into rows before the first request reads them.
  await extractInlineAttachments(storage);
  await registerRoutes(httpServer, app);

  app.use(errorHandler);

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === 'production') {
    serveStatic(app);
  } else {
    const { setupVite } = await import('./vite');
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  httpServer.listen(port, listen.host, () => {
    log(`serving on ${listen.host}:${port}`);
    if (
      !listen.loopbackOnly &&
      process.env.NODE_ENV !== 'production' &&
      !process.env.CODE_HASH_KEY
    ) {
      logger.warn(
        `HOST=${listen.host} with no CODE_HASH_KEY: anyone who can reach this address can read and change the board.`,
      );
    }
    startInboundEmailWorker();
    startAttachmentSweeper(storage);
  });
})();
