import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import type { Server } from 'node:http';

const mockSync = vi.hoisted(() => vi.fn());
vi.mock('../gmail/history-sync', () => ({ syncAfterPubSubNotification: mockSync }));

// Google's token check, stubbed: `claims` is what a verified token says, or
// null for a token that does not verify. Everything else in the verifier runs.
const google = vi.hoisted(() => ({
  claims: null as { email: string; email_verified: boolean } | null,
}));
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    verifyIdToken() {
      if (!google.claims) return Promise.reject(new Error('Invalid token signature'));
      const claims = google.claims;
      return Promise.resolve({ getPayload: () => claims });
    }
  },
}));

import { registerGmailPubSubWebhook, GMAIL_PUBSUB_WEBHOOK_PATH } from './gmail-pubsub';
import { serveOnLoopback, closeServer } from '../test-support/loopback';

const PUSH = 'kanban-push@my-project.iam.gserviceaccount.com';
const MAILBOX = 'board@example.com';

function push(emailAddress: string) {
  const data = Buffer.from(JSON.stringify({ emailAddress, historyId: 42 })).toString('base64');
  return { message: { data, messageId: 'm-1' }, subscription: 'projects/p/subscriptions/s' };
}

let app: Server;

beforeEach(async () => {
  mockSync.mockReset();
  mockSync.mockResolvedValue(undefined);
  google.claims = { email: PUSH, email_verified: true };
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('GMAIL_PUBSUB_AUDIENCE', 'https://board.example/api/webhooks/gmail-pubsub');
  vi.stubEnv('GMAIL_PUBSUB_SERVICE_ACCOUNT', PUSH);
  vi.stubEnv('GMAIL_PUBSUB_SKIP_VERIFY', '');
  vi.stubEnv('GMAIL_MAILBOX', MAILBOX);
  vi.stubEnv('GMAIL_LABEL_ID', 'Label_1');
  const server = express();
  server.use(express.json());
  registerGmailPubSubWebhook(server);
  app = await serveOnLoopback(server);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await closeServer(app);
});

const post = (body: object, auth = 'Bearer t') =>
  request(app).post(GMAIL_PUBSUB_WEBHOOK_PATH).set('Authorization', auth).send(body);

describe('POST /api/webhooks/gmail-pubsub', () => {
  it('syncs a push from the configured service account', async () => {
    const res = await post(push(MAILBOX));
    expect(res.status).toBe(204);
    expect(mockSync).toHaveBeenCalledWith(
      expect.objectContaining({
        mailbox: MAILBOX,
        notificationHistoryId: '42',
        labelId: 'Label_1',
      }),
    );
  });

  it('refuses, with 401, a valid token signed for any other account', async () => {
    google.claims = { email: 'someone@gmail.com', email_verified: true };
    const res = await post(push(MAILBOX));
    expect(res.status).toBe(401);
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('refuses, with 401, a token that does not verify or is missing', async () => {
    google.claims = null;
    expect((await post(push(MAILBOX))).status).toBe(401);
    expect((await request(app).post(GMAIL_PUBSUB_WEBHOOK_PATH).send(push(MAILBOX))).status).toBe(
      401,
    );
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('answers 500 when GMAIL_PUBSUB_SERVICE_ACCOUNT is not set', async () => {
    vi.stubEnv('GMAIL_PUBSUB_SERVICE_ACCOUNT', '');
    expect((await post(push(MAILBOX))).status).toBe(500);
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('still skips verification in development without the service account', async () => {
    vi.stubEnv('GMAIL_PUBSUB_SKIP_VERIFY', 'true');
    vi.stubEnv('GMAIL_PUBSUB_SERVICE_ACCOUNT', '');
    google.claims = null;
    expect((await request(app).post(GMAIL_PUBSUB_WEBHOOK_PATH).send(push(MAILBOX))).status).toBe(
      204,
    );
    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  it('syncs GMAIL_MAILBOX whatever mailbox the notification names', async () => {
    const res = await post(push('attacker@example.net'));
    expect(res.status).toBe(204);
    expect(mockSync).toHaveBeenCalledWith(expect.objectContaining({ mailbox: MAILBOX }));
  });
});
