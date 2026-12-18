import { OAuth2Client } from 'google-auth-library';
import { logger } from '@shared/logger';

const client = new OAuth2Client();

/** The claims of a verified token that say who signed it. */
export interface PushTokenClaims {
  email?: string;
  email_verified?: boolean;
}

/**
 * Is this the push subscription's own service account? Google signs an ID
 * token for any account that asks, with any audience it names, so a valid
 * signature and audience alone admit anyone with a Google account. Only the
 * service account the subscription pushes as may call the webhook.
 */
export function pushSenderAllowed(claims: PushTokenClaims | undefined, expected: string): boolean {
  const email = claims?.email?.trim().toLowerCase();
  return claims?.email_verified === true && email !== undefined && email === expected.toLowerCase();
}

/** The caller's token does not admit it: answered 401. A missing setting is not this, and stays a 500. */
export class PushTokenRefused extends Error {}

export async function verifyPubSubPushJwt(
  authHeader: string | undefined,
  audience: string,
  serviceAccount: string | undefined,
): Promise<void> {
  if (process.env.GMAIL_PUBSUB_SKIP_VERIFY === 'true') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('GMAIL_PUBSUB_SKIP_VERIFY cannot be used in production');
    }
    logger.warn('GMAIL_PUBSUB_SKIP_VERIFY: skipping Pub/Sub OIDC verification');
    return;
  }
  if (!serviceAccount) {
    throw new Error(
      'GMAIL_PUBSUB_SERVICE_ACCOUNT must be set to the email of the service account the push subscription authenticates as',
    );
  }
  if (!authHeader?.startsWith('Bearer ')) {
    throw new PushTokenRefused('Missing Bearer Authorization');
  }
  const token = authHeader.slice('Bearer '.length);
  let claims: PushTokenClaims | undefined;
  try {
    claims = (await client.verifyIdToken({ idToken: token, audience })).getPayload();
  } catch (e) {
    throw new PushTokenRefused(`Pub/Sub push token did not verify: ${(e as Error).message}`);
  }
  if (!pushSenderAllowed(claims, serviceAccount)) {
    throw new PushTokenRefused(
      'Pub/Sub push token was not signed for the configured service account',
    );
  }
}
