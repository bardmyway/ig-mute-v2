import 'dotenv/config';
import { IgApiClient } from 'instagram-private-api';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

function sessionPath() {
  const configured = process.env.IG_MUTE_ACCOUNT_PATH || './store_data.json';
  return resolve(process.cwd(), configured);
}

function saveSession(data) {
  const target = sessionPath();
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(data, null, 2), 'utf-8');
}

function loadSession() {
  const target = sessionPath();
  const raw = readFileSync(target, 'utf-8');
  return JSON.parse(raw);
}

function hasSavedSession() {
  return existsSync(sessionPath());
}

export function formatIgError(error) {
  const body = error?.response?.body || {};
  return {
    name: error?.name || 'UnknownError',
    message: body.message || error?.message || 'Unknown error',
    statusCode: body.status_code || error?.response?.statusCode || 'unknown',
    errorType: body.error_type || 'unknown',
    challengeUrl: body?.challenge?.url || null,
  };
}

function ensureEnv() {
  requiredEnv('IG_USERNAME');
  requiredEnv('IG_PASSWORD');
}

export async function createSession(options = {}) {
  ensureEnv();
  const ig = new IgApiClient();

  ig.state.generateDevice(process.env.IG_USERNAME);
  if (process.env.IG_PROXY) {
    ig.state.proxyUrl = process.env.IG_PROXY;
  }

  ig.request.end$.subscribe(async () => {
    const serialized = await ig.state.serialize();
    delete serialized.constants;
    saveSession(serialized);
  });

  const useStored = hasSavedSession() && !options.forceFreshLogin;
  if (useStored) {
    await ig.state.deserialize(loadSession());
    return { ig, authSource: 'stored-session' };
  }

  await ig.account.login(process.env.IG_USERNAME, process.env.IG_PASSWORD);
  return { ig, authSource: 'password-login' };
}
