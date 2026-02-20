import chalk from 'chalk';
import { createSession, formatIgError } from '../session.js';
import { readStdinLines, waitLikeHuman } from '../util.js';

export default async function mute(options) {
  const usernames = await readStdinLines();
  if (usernames.length === 0) {
    console.error('No usernames provided on stdin.');
    process.exitCode = 1;
    return;
  }

  try {
    const { ig, authSource } = await createSession();
    console.error(chalk.gray(`auth_source=${authSource}`));

    for (const username of usernames) {
      const userId = await ig.user.getIdByUsername(username);

      if (options.dryRun) {
        console.log(`DRY_RUN would mute ${username} (${userId})`);
      } else {
        await ig.friendship.mutePostsOrStoryFromFollow({
          media_reel: true,
          target_reel_author_id: userId,
          target_posts_author_id: userId,
        });
        console.log(`Muted ${username}`);
      }

      await waitLikeHuman(4);
    }
  } catch (error) {
    const details = formatIgError(error);
    console.error(chalk.red('MUTE_FAILED'));
    console.error(`status_code=${details.statusCode}`);
    console.error(`message=${details.message}`);
    console.error(`error_type=${details.errorType}`);
    console.error(`challenge_url=${details.challengeUrl || 'none'}`);
    process.exitCode = 1;
  }
}
