import chalk from 'chalk';
import { launchBrowser, checkAuth, browserLogin, saveState, getCookieDiagnostics } from '../browser-session.js';

export default async function authCheckBrowser(options) {
  let browser;
  let shouldClose = true;
  try {
    console.log(chalk.gray('Launching browser mode...'));
    const profileMode = options.mode === 'browser-profile';
    const cdpMode = options.mode === 'browser-cdp';
    const ctx = await launchBrowser({
      forceFresh: Boolean(options.freshLogin),
      profileMode,
      cdpMode,
    });
    browser = ctx.browser;
    shouldClose = ctx.shouldClose !== false;

    let auth = await checkAuth(ctx.page);

    if (!auth.loggedIn) {
      console.log(chalk.yellow(`Not logged in (state=${auth.state}), attempting browser login...`));
      if (options.manualLogin) {
        console.log(chalk.gray('Log in manually in the browser window. The tool will wait.'));
      } else {
        console.log(chalk.gray('If prompted, complete challenge/2FA in the browser window.'));
      }
      const loginResult = await browserLogin(ctx.page, {
        manualLogin: Boolean(options.manualLogin),
      });

      // Save state even on partial success (browser is logged in but cookies may be incomplete)
      if (!profileMode && !cdpMode && (loginResult.success || loginResult.partialSuccess)) {
        await saveState(ctx.context);
        console.log(chalk.gray('Session saved to .ig-browser-data/state.json'));
      }

      if (!loginResult.success) {
        if (loginResult.partialSuccess) {
          console.log(chalk.yellow('PARTIAL_AUTH'));
          console.log(`mode=${options.mode}`);
          console.log(chalk.yellow(loginResult.reason));
          console.log(chalk.gray('Session saved. Try running list/mute — it may still work.'));
        } else {
          console.log(chalk.red('AUTH_FAILED'));
          console.log(`mode=${options.mode}`);
          console.log(`reason=${loginResult.reason || 'unknown'}`);
          console.log(chalk.yellow('Tip: try --manual-login to complete login yourself in the browser window.'));
          process.exitCode = 1;
        }
        return;
      }

      auth = await checkAuth(ctx.page, { skipApiProbe: true });
    }

    // Save state for successful auth
    if (!profileMode && !cdpMode) {
      await saveState(ctx.context);
    }

    const diag = await getCookieDiagnostics(ctx.page);
    console.log(chalk.green('AUTH_OK'));
    console.log(`mode=${options.mode}`);
    console.log(`username=${auth.username || 'unknown'}`);
    console.log(`has_sessionid=${diag.hasSessionId}`);
    console.log(`has_ds_user_id=${diag.hasDsUserId}`);
    console.log(`cookie_count=${diag.cookieCount}`);
    if (!profileMode && !cdpMode) {
      console.log(chalk.gray('Session saved to .ig-browser-data/state.json'));
    }
  } catch (error) {
    console.log(chalk.red('AUTH_FAILED'));
    console.log(`mode=${options.mode}`);
    console.log(`error=${error.message}`);
    console.log(chalk.yellow('Tip: try --manual-login to complete login yourself in the browser window.'));
    process.exitCode = 1;
  } finally {
    if (browser && shouldClose) await browser.close();
  }
}
