import chalk from 'chalk';
import {
  launchBrowser,
  checkAuth,
  browserLogin,
  saveState,
  browserFetchWithRetry,
} from '../browser-session.js';
import { readStdinLines, waitLikeHuman } from '../util.js';

function formEncode(values) {
  return Object.entries(values)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

export default async function unmuteBrowser(options) {
  const usernames = await readStdinLines();
  if (usernames.length === 0) {
    console.error('No usernames provided on stdin.');
    process.exitCode = 1;
    return;
  }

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
        console.error(chalk.red('UNMUTE_FAILED'));
        console.error(`reason=${loginResult.reason || 'browser login failed'}`);
        process.exitCode = 1;
        return;
      }
      auth = await checkAuth(ctx.page);
    }

    if (!auth.loggedIn) {
      console.error(chalk.red('UNMUTE_FAILED'));
      console.error(`state=${auth.state || 'unknown'}`);
      process.exitCode = 1;
      return;
    }

    if (!profileMode && !cdpMode) {
      await saveState(ctx.context);
    }

    let succeeded = 0;
    let failed = 0;

    for (const username of usernames) {
      try {
        const profileUrl = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`;
        const userResp = await browserFetchWithRetry(ctx.page, profileUrl);
        const userId = userResp.data?.data?.user?.id;

        if (!userResp.ok || !userId) {
          console.error(chalk.red(`FAIL ${username}: unable to resolve user (${userResp.status})`));
          failed += 1;
          continue;
        }

        if (options.dryRun) {
          console.log(`DRY_RUN would unmute ${username} (${userId})`);
          succeeded += 1;
          await waitLikeHuman(2);
          continue;
        }

        const body = formEncode({
          target_posts_author_id: userId,
          target_reel_author_id: userId,
        });

        const unmuteResp = await browserFetchWithRetry(
          ctx.page,
          'https://www.instagram.com/api/v1/friendships/unmute_posts_or_story_from_follow/',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
          }
        );

        if (unmuteResp.ok) {
          console.log(chalk.green(`Unmuted ${username}`));
          succeeded += 1;
        } else {
          console.error(chalk.red(`FAIL ${username}: status=${unmuteResp.status}`));
          failed += 1;
        }

        await waitLikeHuman(4);
      } catch (error) {
        console.error(chalk.red(`FAIL ${username}: ${error.message}`));
        failed += 1;
      }
    }

    console.error(chalk.gray(`Done: ${succeeded} succeeded, ${failed} failed`));
    if (failed > 0) process.exitCode = 1;
  } catch (error) {
    console.error(chalk.red('UNMUTE_FAILED'));
    console.error(`error=${error.message}`);
    process.exitCode = 1;
  } finally {
    if (browser && shouldClose) await browser.close();
  }
}
