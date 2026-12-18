import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { eq } from 'drizzle-orm';
import { appSettings } from '@shared/schema';
import {
  CURATED_OPENAI_MODELS,
  DEFAULT_GOAL_PLAN_MODEL,
  isPlanningModel,
  type AiModelOption,
  type AiSettingsResponse,
} from '@shared/goal-plan';
import { DEFAULT_POLISH_MODEL } from '@shared/description-polish';
import { logger } from '@shared/logger';
import { db } from './db';
import { describeSetting } from './access';

const KEY_MODEL = 'ai.openai_model';
const KEY_POLISH_MODEL = 'ai.openai_polish_model';
const KEY_API_KEY = 'ai.openai_api_key';
const OPENAI_MODELS_URL = 'https://api.openai.com/v1/models';

/** The key derived from DATABASE_URL, used when SETTINGS_SECRET is not set (outside production only). */
function databaseDerivedKey(): Buffer {
  const material = `kanban-settings-v1:${process.env.DATABASE_URL ?? ''}`;
  return createHash('sha256').update(material).digest();
}

/**
 * The 32-byte key that encrypts secrets at rest. SETTINGS_SECRET when set;
 * otherwise (development only: production will not start without it, see
 * settingsSecretProblem) derived from DATABASE_URL. A key saved under the
 * derived key before SETTINGS_SECRET was set is still read, and re-saved
 * under SETTINGS_SECRET the first time it is (readStoredApiKey). Changing
 * SETTINGS_SECRET itself makes a saved key unreadable; the Admin page then
 * asks for it again.
 */
function encryptionKey(): { key: Buffer; source: 'settings-secret' | 'database-derived' } {
  const secret = process.env.SETTINGS_SECRET;
  if (secret && secret.length >= 16) {
    return { key: createHash('sha256').update(secret).digest(), source: 'settings-secret' };
  }
  return { key: databaseDerivedKey(), source: 'database-derived' };
}

/**
 * What is wrong with SETTINGS_SECRET for this environment, or null. In
 * production the secret is required: the derived key's material,
 * DATABASE_URL, is held by everything that can reach the database.
 */
export function settingsSecretProblem(env: NodeJS.ProcessEnv): string | null {
  if (env.NODE_ENV !== 'production') return null;
  return describeSetting('SETTINGS_SECRET', env.SETTINGS_SECRET, 16);
}

/** Throws at startup when production has no usable SETTINGS_SECRET. */
export function assertSettingsSecret(env: NodeJS.ProcessEnv): void {
  const problem = settingsSecretProblem(env);
  if (problem) {
    throw new Error(
      `Saved secrets will not be encrypted under a weak key in production: ${problem}.`,
    );
  }
}

/**
 * Decrypts with the first key that opens the value. `index` says which, so a
 * value opened only by a fallback key can be re-encrypted under the first.
 */
export function decryptWithAny(
  stored: string,
  keys: readonly Buffer[],
): { plain: string; index: number } | null {
  for (const [index, key] of keys.entries()) {
    const plain = decryptSecret(stored, key);
    if (plain !== null) return { plain, index };
  }
  return null;
}

export function encryptSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':');
}

export function decryptSecret(stored: string, key: Buffer): string | null {
  const [version, iv, tag, data] = stored.split(':');
  if (version !== 'v1' || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    return null;
  }
}

async function readSetting(key: string): Promise<string | null> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key));
  return row?.value ?? null;
}

async function writeSetting(key: string, value: string | null): Promise<void> {
  if (value === null) {
    await db.delete(appSettings).where(eq(appSettings.key, key));
    return;
  }
  await db
    .insert(appSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

export interface AiConfig {
  model: string;
  polishModel: string;
  apiKey: string | null;
  keySource: AiSettingsResponse['keySource'];
}

/** The models and key the AI assistant uses: the Admin key first, then OPENAI_API_KEY. */
export async function getAiConfig(): Promise<AiConfig> {
  const storedModel = await readSetting(KEY_MODEL);
  // A model saved before the GPT-5+ rule (or retired) falls back to the default.
  const model = storedModel && isPlanningModel(storedModel) ? storedModel : DEFAULT_GOAL_PLAN_MODEL;
  const storedPolish = await readSetting(KEY_POLISH_MODEL);
  const polishModel =
    storedPolish && isPlanningModel(storedPolish) ? storedPolish : DEFAULT_POLISH_MODEL;
  const models = { model, polishModel };
  const stored = await readSetting(KEY_API_KEY);
  const adminKey = stored ? await readStoredApiKey(stored) : null;
  if (adminKey) return { ...models, apiKey: adminKey, keySource: 'admin' };
  const envKey = process.env.OPENAI_API_KEY?.trim();
  if (envKey) return { ...models, apiKey: envKey, keySource: stored ? 'unreadable' : 'env' };
  return { ...models, apiKey: null, keySource: stored ? 'unreadable' : 'none' };
}

/**
 * The saved API key in plain text, or null when no key in use opens it. One
 * saved under the database-derived key before SETTINGS_SECRET was set is
 * re-saved under SETTINGS_SECRET, so setting the secret costs nothing.
 */
async function readStoredApiKey(stored: string): Promise<string | null> {
  const current = encryptionKey();
  const keys =
    current.source === 'settings-secret' ? [current.key, databaseDerivedKey()] : [current.key];
  const opened = decryptWithAny(stored, keys);
  if (!opened) return null;
  if (opened.index > 0) {
    await writeSetting(KEY_API_KEY, encryptSecret(opened.plain, current.key));
    logger.info('AI settings: saved API key re-encrypted under SETTINGS_SECRET');
  }
  return opened.plain;
}

/** A key or request the user can fix; the route answers 400 with the message. */
export class SettingsRequestError extends Error {}

/**
 * The account's model ids, from OpenAI. Used both to check a key before it is
 * saved (a rejected key is never stored) and to list the models that key can
 * actually call.
 */
async function fetchAccountModels(apiKey: string): Promise<string[]> {
  const res = await fetch(OPENAI_MODELS_URL, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401) throw new SettingsRequestError('OpenAI rejected this API key.');
  if (!res.ok) throw new Error(`OpenAI /v1/models answered ${res.status}`);
  const body = (await res.json()) as { data?: { id: string }[] };
  return (body.data ?? []).map((m) => m.id);
}

let modelCache: { keyHint: string; at: number; ids: string[] } | null = null;
const MODEL_CACHE_MS = 10 * 60_000;

async function modelOptions(
  apiKey: string | null,
): Promise<{ models: AiModelOption[]; source: 'account' | 'curated' }> {
  const curated = CURATED_OPENAI_MODELS.map((m) => ({ id: m.id, note: m.note }));
  if (!apiKey) return { models: curated, source: 'curated' };
  const hint = apiKey.slice(-8);
  try {
    if (modelCache?.keyHint !== hint || Date.now() - modelCache.at > MODEL_CACHE_MS) {
      modelCache = { keyHint: hint, at: Date.now(), ids: await fetchAccountModels(apiKey) };
    }
  } catch (error) {
    logger.warn('Could not list OpenAI models; offering the curated list', error);
    return { models: curated, source: 'curated' };
  }
  const notes = new Map(CURATED_OPENAI_MODELS.map((m, i) => [m.id, { note: m.note, rank: i }]));
  const ids = modelCache.ids.filter(isPlanningModel);
  if (ids.length === 0) return { models: curated, source: 'curated' };
  // Curated (documented) models first in their order, then anything newer the account has.
  ids.sort(
    (a, b) => (notes.get(a)?.rank ?? 1000) - (notes.get(b)?.rank ?? 1000) || b.localeCompare(a),
  );
  return {
    models: ids.map((id) => ({ id, note: notes.get(id)?.note ?? null })),
    source: 'account',
  };
}

export async function getAiSettings(): Promise<AiSettingsResponse> {
  const config = await getAiConfig();
  const { models, source } = await modelOptions(config.apiKey);
  return {
    model: config.model,
    polishModel: config.polishModel,
    keySource: config.keySource,
    keyHint: config.apiKey ? `…${config.apiKey.slice(-4)}` : null,
    encryption: encryptionKey().source,
    models,
    modelsSource: source,
  };
}

export async function updateAiSettings(update: {
  model?: string;
  polishModel?: string;
  apiKey?: string | null;
}): Promise<AiSettingsResponse> {
  if (update.apiKey === null) await writeSetting(KEY_API_KEY, null);
  if (typeof update.apiKey === 'string') {
    // Checked against OpenAI first, so a mistyped key is refused, not stored.
    await fetchAccountModels(update.apiKey);
    await writeSetting(KEY_API_KEY, encryptSecret(update.apiKey, encryptionKey().key));
    modelCache = null;
  }
  if (update.model !== undefined) await writeSetting(KEY_MODEL, update.model);
  if (update.polishModel !== undefined) await writeSetting(KEY_POLISH_MODEL, update.polishModel);
  return getAiSettings();
}
