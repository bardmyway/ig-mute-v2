#!/usr/bin/env node

import { program } from 'commander';
import authCheck from './commands/auth-check.js';
import authCheckBrowser from './commands/auth-check-browser.js';
import list from './commands/list.js';
import listBrowser from './commands/list-browser.js';
import mute from './commands/mute.js';
import muteBrowser from './commands/mute-browser.js';
import unmuteBrowser from './commands/unmute-browser.js';

function isBrowserMode(mode) {
  return mode === 'browser' || mode === 'browser-profile' || mode === 'browser-cdp';
}

program
  .name('ig-mute-v2')
  .description('Instagram bulk mute/unmute tool with browser automation')
  .version('0.3.0');

program
  .command('auth-check')
  .description('Log in and verify your Instagram session')
  .option('--fresh-login', 'ignore saved session and force a new login')
  .option('--manual-login', 'open browser and let you log in manually')
  .option('--mode <mode>', 'api (default), browser, browser-profile, or browser-cdp', 'api')
  .action((options) => {
    if (isBrowserMode(options.mode)) return authCheckBrowser(options);
    return authCheck(options);
  });

program
  .command('list')
  .description('List all followed accounts with their mute status')
  .option('--manual-login', 'open browser and let you log in manually if needed')
  .option('--mode <mode>', 'api (default), browser, browser-profile, or browser-cdp', 'api')
  .action((options) => {
    if (isBrowserMode(options.mode)) return listBrowser(options);
    return list(options);
  });

program
  .command('mute')
  .description('Mute accounts (read usernames from stdin, one per line)')
  .option('--dry-run', 'preview what would be muted without doing it')
  .option('--manual-login', 'open browser and let you log in manually if needed')
  .option('--mode <mode>', 'api (default), browser, browser-profile, or browser-cdp', 'api')
  .action((options) => {
    if (isBrowserMode(options.mode)) return muteBrowser(options);
    return mute(options);
  });

program
  .command('unmute')
  .description('Unmute accounts (read usernames from stdin, one per line)')
  .option('--dry-run', 'preview what would be unmuted without doing it')
  .option('--manual-login', 'open browser and let you log in manually if needed')
  .option('--mode <mode>', 'browser (default), browser-profile, or browser-cdp', 'browser')
  .action((options) => {
    if (isBrowserMode(options.mode)) return unmuteBrowser(options);
    console.error('Unmute is only available in browser mode. Use --mode browser');
    process.exitCode = 1;
  });

program.parse(process.argv);
