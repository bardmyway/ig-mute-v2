import chalk from 'chalk';
import { createSession, formatIgError } from '../session.js';

export default async function authCheck(options) {
  try {
    const { ig, authSource } = await createSession({
      forceFreshLogin: Boolean(options.freshLogin),
    });

    const me = await ig.account.currentUser();
    console.log(chalk.green('AUTH_OK'));
    console.log(`auth_source=${authSource}`);
    console.log(`username=${me.username}`);
    console.log(`pk=${me.pk}`);
  } catch (error) {
    const details = formatIgError(error);
    console.log(chalk.red('AUTH_FAILED'));
    console.log(`name=${details.name}`);
    console.log(`status_code=${details.statusCode}`);
    console.log(`message=${details.message}`);
    console.log(`error_type=${details.errorType}`);
    console.log(`challenge_url=${details.challengeUrl || 'none'}`);

    if (details.message === 'checkpoint_required') {
      console.log(chalk.yellow('ACTION: complete Instagram checkpoint in official app/web, then retry.'));
    }

    process.exitCode = 1;
  }
}
