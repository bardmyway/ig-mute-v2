import { stdin as input } from 'node:process';

export async function getAllItemsFromFeed(feed) {
  let items = [];
  do {
    items = items.concat(await feed.items());
  } while (feed.isMoreAvailable());
  return items;
}

export async function waitLikeHuman(maxSeconds) {
  const timeMs = Math.round(Math.random() * maxSeconds * 1000) + 1000;
  await new Promise((resolve) => setTimeout(resolve, timeMs));
}

export async function readStdinLines() {
  const chunks = [];
  for await (const chunk of input) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks)
    .toString('utf-8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}
