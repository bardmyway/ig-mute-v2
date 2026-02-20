import 'dotenv/config';
import { chromium } from 'playwright';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { homedir } from 'node:os';

const STORAGE_DIR = resolve(process.cwd(), '.ig-browser-data');
const STATE_FILE = resolve(STORAGE_DIR, 'state.json');

function ensureDir() {
  mkdirSync(STORAGE_DIR, { recursive: true });
}

export function classifyPageState(url) {
  if (url.includes('/accounts/login')) return 'login';
  if (url.includes('/accounts/onetap')) return 'onetap';
  if (url.includes('/challenge')) return 'challenge';
  if (url.includes('/two_factor')) return 'two_factor';
  if (url.includes('/consent')) return 'consent';
  if (url.includes('/suspended') || url.includes('/disabled')) return 'restricted';
  if (url.includes('instagram.com')) return 'instagram';
  return 'unknown';
}

export async function launchBrowser(options = {}) {
  ensureDir();

  if (options.cdpMode) {
    const endpoint = process.env.IG_CDP_URL || 'http://127.0.0.1:9222';
    const browser = await chromium.connectOverCDP(endpoint);
    const existingContext = browser.contexts()[0];
    const context = existingContext || (await browser.newContext());
    const existingPage = context.pages().find((p) => !p.isClosed());
    const page = existingPage || (await context.newPage());
    return { browser, context, page, profileMode: false, cdpMode: true, shouldClose: false };
  }

  if (options.profileMode) {
    const userDataDir =
      process.env.IG_CHROME_USER_DATA_DIR ||
      resolve(homedir(), 'Library/Application Support/Google/Chrome');
    const profileDir = process.env.IG_CHROME_PROFILE_DIR || 'Default';

    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chrome',
      headless: false,
      viewport: { width: 1280, height: 900 },
      locale: 'en-US',
      timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
      args: ['--profile-directory=' + profileDir],
    });

    const existingPage = context.pages()[0];
    const page = existingPage || (await context.newPage());
    const browser = context.browser();
    return { browser, context, page, profileMode: true, cdpMode: false, shouldClose: true };
  }

  const contextOptions = {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 900 },
    locale: 'en-US',
    timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };

  if (existsSync(STATE_FILE) && !options.forceFresh) {
    contextOptions.storageState = STATE_FILE;
  }

  const browser = await chromium.launch({
    headless: false,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  const context = await browser.newContext(contextOptions);

  // Stealth: hide Playwright automation signals before any page loads
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    delete Object.getPrototypeOf(navigator).webdriver;

    Object.defineProperty(navigator, 'plugins', {
      get: () => [
        { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer' },
        { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
        { name: 'Native Client', filename: 'internal-nacl-plugin' },
      ],
    });

    Object.defineProperty(navigator, 'languages', {
      get: () => ['en-US', 'en'],
    });

    if (!window.chrome) window.chrome = {};
    if (!window.chrome.runtime) {
      window.chrome.runtime = { connect: () => {}, sendMessage: () => {} };
    }

    const origQuery = window.navigator.permissions.query.bind(
      window.navigator.permissions
    );
    window.navigator.permissions.query = (params) => {
      if (params.name === 'notifications') {
        return Promise.resolve({ state: Notification.permission });
      }
      return origQuery(params);
    };
  });

  const page = await context.newPage();
  return { browser, context, page, profileMode: false, cdpMode: false, shouldClose: true };
}

export async function saveState(context) {
  ensureDir();
  await context.storageState({ path: STATE_FILE });
}

async function dismissCookieBanner(page) {
  const selectors = [
    'button:has-text("Allow all cookies")',
    'button:has-text("Accept all")',
    'button:has-text("Allow essential and optional cookies")',
    'button:has-text("Allow")',
  ];
  for (const sel of selectors) {
    const btn = page.locator(sel).first();
    if (await btn.isVisible({ timeout: 800 }).catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(800);
      return;
    }
  }
}

async function dismissPostLoginPrompts(page) {
  // Instagram shows prompts after login:
  // "Save Your Login Info?" -> "Not Now"
  // "Turn on Notifications?" -> "Not Now"
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(1500);
    let dismissed = false;

    for (const text of ['Not Now', 'Not now']) {
      const btn = page.locator(`button:has-text("${text}")`).first();
      if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await btn.click().catch(() => {});
        await page.waitForTimeout(1000);
        dismissed = true;
        break;
      }
    }

    if (!dismissed) {
      const dialogBtn = page.locator('[role="dialog"] button:has-text("Not Now")').first();
      if (await dialogBtn.isVisible({ timeout: 500 }).catch(() => false)) {
        await dialogBtn.click().catch(() => {});
        await page.waitForTimeout(1000);
        dismissed = true;
      }
    }

    if (!dismissed) break;
  }
}

// Quick cookie-only check (no API calls)
async function hasAuthCookies(page) {
  const cookies = await page.context().cookies('https://www.instagram.com');
  const hasSessionId = cookies.some((c) => c.name === 'sessionid' && Boolean(c.value));
  const hasDsUserId = cookies.some((c) => c.name === 'ds_user_id' && Boolean(c.value));
  return { hasSessionId, hasDsUserId, cookieCount: cookies.length };
}

export async function checkAuth(page, options = {}) {
  if (!options.skipNavigation) {
    await page.goto('https://www.instagram.com/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page.waitForTimeout(3000);
  }

  const url = page.url();
  const state = classifyPageState(url);

  if (state === 'login' || state === 'onetap') {
    return { loggedIn: false, state, username: null };
  }
  if (['challenge', 'two_factor', 'consent', 'restricted'].includes(state)) {
    return { loggedIn: false, state, username: null };
  }

  // Check for visible login form even if URL doesn't say /login
  const loginFormVisible = await page
    .locator('input[name="username"], input[name="email"], input[type="password"]')
    .first()
    .isVisible({ timeout: 1000 })
    .catch(() => false);
  if (loginFormVisible) {
    return { loggedIn: false, state: 'login', username: null };
  }

  // Check cookies first (fast, no API call)
  const cookieState = await hasAuthCookies(page);

  // If we have session cookies, try one API probe for the username
  if (cookieState.hasSessionId || cookieState.hasDsUserId) {
    const probe = await browserFetch(
      page,
      'https://www.instagram.com/api/v1/accounts/current_user/?edit=true'
    );

    if (probe.ok && probe.data?.user?.username) {
      return {
        loggedIn: true,
        state: 'authenticated',
        username: probe.data.user.username,
      };
    }

    // Cookies exist but API failed — still consider it authenticated
    // (API might be rate limited but the browser session is valid)
    if (cookieState.hasSessionId) {
      return {
        loggedIn: true,
        state: 'authenticated',
        username: process.env.IG_USERNAME || 'unknown',
      };
    }
  }

  // No auth cookies — try one API probe as last resort
  if (!options.skipApiProbe) {
    const probe = await browserFetch(
      page,
      'https://www.instagram.com/api/v1/accounts/current_user/?edit=true'
    );

    if (probe.ok && probe.data?.user?.username) {
      // API works but no sessionid cookie — partial auth
      return {
        loggedIn: false,
        state: 'partial_auth',
        username: probe.data.user.username,
      };
    }

    if (probe.status === 401 || probe.data?.require_login) {
      return { loggedIn: false, state: 'require_login', username: null };
    }
  }

  return { loggedIn: false, state: 'unknown', username: null };
}

// Wait for login to complete. Uses cookie checks (fast) not API polling.
async function waitForAuthenticatedSession(page, timeoutMs = 300_000) {
  const deadline = Date.now() + timeoutMs;
  let pollCount = 0;

  while (Date.now() < deadline) {
    // Slower polling to avoid hammering IG
    await page.waitForTimeout(pollCount < 3 ? 3000 : 8000);
    pollCount++;

    // Dismiss post-login prompts
    await dismissPostLoginPrompts(page);

    const url = page.url();
    const state = classifyPageState(url);

    // If on challenge/2FA, keep waiting for user
    if (state === 'challenge' || state === 'two_factor') {
      continue;
    }

    // If still on login or onetap, keep waiting
    if (state === 'login' || state === 'onetap') {
      continue;
    }

    // We're on instagram.com (likely the feed). Check cookies.
    const cookieState = await hasAuthCookies(page);
    console.error(`[auth-poll #${pollCount}] url=${url} sessionid=${cookieState.hasSessionId} ds_user_id=${cookieState.hasDsUserId} cookies=${cookieState.cookieCount}`);

    if (cookieState.hasSessionId) {
      // Full auth — try to get username with one API call
      const probe = await browserFetch(
        page,
        'https://www.instagram.com/api/v1/accounts/current_user/?edit=true'
      ).catch(() => null);

      const username = probe?.data?.user?.username || process.env.IG_USERNAME || 'unknown';
      return { success: true, state: 'authenticated', username };
    }

    // No sessionid yet but we're past login — give Instagram a moment
    // to set cookies (they sometimes set them asynchronously)
    if (state === 'instagram' && cookieState.cookieCount > 5 && pollCount >= 3) {
      // We've waited ~24+ seconds and we're on the feed.
      // Try one API call to check.
      const probe = await browserFetch(
        page,
        'https://www.instagram.com/api/v1/accounts/current_user/?edit=true'
      ).catch(() => null);

      if (probe?.ok && probe?.data?.user?.username) {
        return { success: true, state: 'authenticated', username: probe.data.user.username };
      }

      // If we're on the feed for 5+ polls without sessionid, give up gracefully
      if (pollCount >= 5) {
        return {
          success: false,
          reason: `On instagram.com but no sessionid cookie after ${pollCount} checks. The browser session may work but API calls may fail.`,
          partialSuccess: true,
        };
      }
    }
  }
  return {
    success: false,
    reason: `Login timed out after ${Math.round(timeoutMs / 1000)}s (url=${page.url()})`,
  };
}

async function navigateToLoginForm(page) {
  await page.goto('https://www.instagram.com/', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  await page.waitForTimeout(2500);
  await dismissCookieBanner(page);

  let state = classifyPageState(page.url());

  if (state === 'onetap') {
    const notNowBtn = page.locator('button:has-text("Not Now"), button:has-text("Not now")').first();
    if (await notNowBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await notNowBtn.click().catch(() => {});
      await page.waitForTimeout(2000);
    }
    if (page.url().includes('/accounts/onetap')) {
      await page.goto('https://www.instagram.com/accounts/login/', {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      await page.waitForTimeout(2000);
    }
    state = classifyPageState(page.url());
  }

  if (state !== 'login') {
    await page.goto('https://www.instagram.com/accounts/login/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page.waitForTimeout(2000);
    await dismissCookieBanner(page);
  }
}

export async function browserLogin(page, options = {}) {
  await navigateToLoginForm(page);

  if (options.manualLogin) {
    console.error('Waiting for manual login... Complete login in the browser window.');
    console.error('You have 5 minutes. Complete any challenges/2FA as they appear.');
    return waitForAuthenticatedSession(page, 300_000);
  }

  const username = process.env.IG_USERNAME;
  const password = process.env.IG_PASSWORD;
  if (!username || !password) {
    return { success: false, reason: 'Missing IG_USERNAME or IG_PASSWORD in .env' };
  }

  // Instagram uses name="email" (previously name="username")
  const usernameField = page.locator(
    'input[name="username"], input[name="email"]'
  ).first();
  try {
    await usernameField.waitFor({ state: 'visible', timeout: 20000 });
  } catch {
    // Maybe already logged in
    const auth = await checkAuth(page, { skipNavigation: true });
    if (auth.loggedIn) {
      return { success: true, state: auth.state, username: auth.username };
    }

    const screenshotPath = resolve(STORAGE_DIR, 'login-fail-screenshot.png');
    await page.screenshot({ path: screenshotPath }).catch(() => {});
    console.error(`[debug] Login form not found at ${page.url()}`);
    console.error(`[debug] Screenshot: ${screenshotPath}`);

    return {
      success: false,
      reason: `Login form did not appear (url=${page.url()})`,
    };
  }

  // Type credentials with human-like pacing
  await usernameField.click();
  await usernameField.fill('');
  await usernameField.type(username, { delay: 75 });

  await page.waitForTimeout(400);

  const passwordField = page.locator('input[type="password"]').first();
  await passwordField.click();
  await passwordField.type(password, { delay: 75 });

  await page.waitForTimeout(600);

  // Press Enter to submit (more natural than clicking hidden submit button)
  await passwordField.press('Enter');

  // Wait for IG to process login and navigate
  await page.waitForTimeout(6000);

  // Dismiss post-login prompts (save info, notifications)
  await dismissPostLoginPrompts(page);

  return waitForAuthenticatedSession(page, 120_000);
}

export async function browserFetch(page, url, options = {}) {
  return page.evaluate(
    async ({ url, options }) => {
      const csrf =
        document.cookie
          .split('; ')
          .find((c) => c.startsWith('csrftoken='))
          ?.split('=')[1] || '';

      // Destructure so headers are merged, not overwritten by ...rest
      const { headers: extraHeaders, ...restOptions } = options;

      const response = await fetch(url, {
        credentials: 'include',
        headers: {
          'x-ig-app-id': '936619743392459',
          'x-requested-with': 'XMLHttpRequest',
          'x-csrftoken': csrf,
          ...extraHeaders,
        },
        ...restOptions,
      });

      const text = await response.text();
      let data = text;
      try {
        data = JSON.parse(text);
      } catch {
        // leave raw text
      }

      return { ok: response.ok, status: response.status, data };
    },
    { url, options }
  );
}

export async function browserFetchWithRetry(page, url, options = {}, retries = 3) {
  let last;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    const response = await browserFetch(page, url, options);
    last = response;

    if (response.ok) return response;
    if (![429, 500, 502, 503, 504].includes(response.status)) return response;

    const backoffMs = attempt * 2000;
    await page.waitForTimeout(backoffMs);
  }

  return last;
}

export async function getMyUserId(page) {
  const currentUser = await browserFetchWithRetry(
    page,
    'https://www.instagram.com/api/v1/accounts/current_user/?edit=true'
  );
  if (currentUser.ok && currentUser.data?.user?.pk) {
    return String(currentUser.data.user.pk);
  }

  const context = page.context();
  const cookies = await context.cookies('https://www.instagram.com');
  const dsUserId = cookies.find((c) => c.name === 'ds_user_id')?.value;
  if (dsUserId) return dsUserId;

  const userIdFromPage = await page.evaluate(() => {
    const entry = document.cookie
      .split('; ')
      .find((c) => c.startsWith('ds_user_id='));
    return entry ? entry.split('=')[1] : null;
  });
  return userIdFromPage || null;
}

export async function getCookieDiagnostics(page) {
  const cookies = await page.context().cookies('https://www.instagram.com');
  return {
    hasSessionId: cookies.some((c) => c.name === 'sessionid' && Boolean(c.value)),
    hasDsUserId: cookies.some((c) => c.name === 'ds_user_id' && Boolean(c.value)),
    cookieCount: cookies.length,
  };
}
