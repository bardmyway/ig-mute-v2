import chalk from 'chalk';
import { createSession, formatIgError } from '../session.js';
import { getAllItemsFromFeed, waitLikeHuman } from '../util.js';

export default async function list() {
  try {
    const { ig, authSource } = await createSession();
    console.error(chalk.gray(`auth_source=${authSource}`));

    const followingFeed = ig.feed.accountFollowing(ig.state.cookieUserId);
    const following = await getAllItemsFromFeed(followingFeed);

    console.log('Username\tMutePost\tMuteStory');
    for (const followee of following) {
      const followeeData = await ig.friendship.show(followee.pk);
      console.log(`${followee.username}\t${followeeData.muting}\t${followeeData.is_muting_reel}`);
      await waitLikeHuman(3);
    }
  } catch (error) {
    const details = formatIgError(error);
    console.error(chalk.red('LIST_FAILED'));
    console.error(`status_code=${details.statusCode}`);
    console.error(`message=${details.message}`);
    console.error(`error_type=${details.errorType}`);
    console.error(`challenge_url=${details.challengeUrl || 'none'}`);
    process.exitCode = 1;
  }
}
