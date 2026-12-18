import { describe, expect, it } from 'vitest';
import { pushSenderAllowed } from './pubsub-verify';

const PUSH = 'kanban-push@my-project.iam.gserviceaccount.com';

describe('pushSenderAllowed', () => {
  it('admits the configured service account with a verified email', () => {
    expect(pushSenderAllowed({ email: PUSH, email_verified: true }, PUSH)).toBe(true);
  });

  it('ignores case on either side', () => {
    expect(pushSenderAllowed({ email: PUSH.toUpperCase(), email_verified: true }, PUSH)).toBe(true);
  });

  it('refuses any other Google account, however valid its token', () => {
    expect(pushSenderAllowed({ email: 'someone@gmail.com', email_verified: true }, PUSH)).toBe(
      false,
    );
  });

  it('refuses an unverified email', () => {
    expect(pushSenderAllowed({ email: PUSH, email_verified: false }, PUSH)).toBe(false);
    expect(pushSenderAllowed({ email: PUSH }, PUSH)).toBe(false);
  });

  it('refuses a token with no email or no payload', () => {
    expect(pushSenderAllowed({ email_verified: true }, PUSH)).toBe(false);
    expect(pushSenderAllowed(undefined, PUSH)).toBe(false);
  });
});
