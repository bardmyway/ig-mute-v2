import chalk from 'chalk';
import {
  launchBrowser,
  checkAuth,
  browserLogin,
  saveState,
  browserFetchWithRetry,
  getMyUserId,
} from '../browser-session.js';
import { waitLikeHuman } from '../util.js';

export default async function listBrowser(options = {}) {
  let browser;
  let shouldClose = true;
  try {
    console.error(chalk.gray('Launching browser mode...'));
    const profileMode = options.mode === 'browser-profile';
    const cdpMode = options.mode === 'browser-cdp';
    const ctx = await launchBrowser({ profileMode, cdpMode });
    browser = ctx.browser;
    shouldClose = ctx.shouldClose !== false;

    let auth = await checkAuth(ctx.page);
    if (!auth.loggedIn) {
      console.error(chalk.yellow(`Not logged in (state=${auth.state}), attempting login...`));
      const loginResult = await browserLogin(ctx.page, { manualLogin: Boolean(options.manualLogin) });
      if (!loginResult.success) {
        console.error(chalk.red('LIST_FAILED'));
        console.error(`reason=${loginResult.reason || 'browser login failed'}`);
        process.exitCode = 1;
        return;
      }
      auth = await checkAuth(ctx.page);
    }

    if (!auth.loggedIn) {
      console.error(chalk.red('LIST_FAILED'));
      console.error(`state=${auth.state || 'unknown'}`);
      process.exitCode = 1;
      return;
    }

    if (!profileMode && !cdpMode) {
      await saveState(ctx.context);
    }

    const myId = await getMyUserId(ctx.page);
    if (!myId) {
      console.error(chalk.red('LIST_FAILED'));
      console.error('reason=unable to resolve authenticated current user id');
      process.exitCode = 1;
      return;
    }

    console.error(chalk.gray(`mode=browser user_id=${myId}`));
    console.log('Username\tMutePost\tMuteStory');

    let maxId = '';
    let hasMore = true;

    while (hasMore) {
      const url = `https://www.instagram.com/api/v1/friendships/${myId}/following/?count=50${maxId ? `&max_id=${maxId}` : ''}`;
      const resp = await browserFetchWithRetry(ctx.page, url);

      if (!resp.ok) {
        console.error(chalk.red('LIST_FAILED'));
        console.error(`status=${resp.status}`);
        console.error(`body=${JSON.stringify(resp.data).slice(0, 200)}`);
        process.exitCode = 1;
        return;
      }

      const users = Array.isArray(resp.data?.users) ? resp.data.users : [];
      for (const user of users) {
        const friendshipUrl = `https://www.instagram.com/api/v1/friendships/show/${user.pk}/`;
        const friendship = await browserFetchWithRetry(ctx.page, friendshipUrl);

        const postMuted = friendship.ok ? Boolean(friendship.data?.muting) : 'unknown';
        const storyMuted = friendship.ok ? Boolean(friendship.data?.is_muting_reel) : 'unknown';
        console.log(`${user.username}\t${postMuted}\t${storyMuted}`);

        await waitLikeHuman(2);
      }

      maxId = resp.data?.next_max_id || '';
      hasMore = Boolean(maxId);
      if (hasMore) await waitLikeHuman(2);
    }
  } catch (error) {
    console.error(chalk.red('LIST_FAILED'));
    console.error(`error=${error.message}`);
    process.exitCode = 1;
  } finally {
    if (browser && shouldClose) await browser.close();
  }
}
