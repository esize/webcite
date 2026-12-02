/** Webcite pages for forum threads and posts that Webcite has, by forum ID. */
export type InternalLinks = { threads: ReadonlyMap<number, string>; posts: ReadonlyMap<number, string> };

const THREAD_LINK = /democracycraft\.net\/threads\/(?:[^/?#\s\]"']*\.)?(\d+)/gi;
const POST_LINK = /democracycraft\.net\/(?:posts\/|threads\/[^\s\]"']*?[/#]post-)(\d+)/gi;
const QUOTED_POST = /\[quote="[^"\]]*\bpost:\s*(\d+)/gi;

/** Every forum thread and post a set of posts links to or quotes. */
export function forumTargets(messages: string[]): { threadIds: number[]; postIds: number[] } {
  const threadIds = new Set<number>();
  const postIds = new Set<number>();
  for (const message of messages) {
    for (const match of message.matchAll(THREAD_LINK)) threadIds.add(Number(match[1]));
    for (const match of message.matchAll(POST_LINK)) postIds.add(Number(match[1]));
    for (const match of message.matchAll(QUOTED_POST)) postIds.add(Number(match[1]));
  }
  return { threadIds: [...threadIds], postIds: [...postIds] };
}

/** The Webcite page for a forum link, if Webcite has it. A link to a post wins over its thread. */
export function internalHref(links: InternalLinks, url: string): string | null {
  const post = new RegExp(POST_LINK.source, "i").exec(url);
  if (post) {
    const path = links.posts.get(Number(post[1]));
    if (path) return path;
  }
  const thread = new RegExp(THREAD_LINK.source, "i").exec(url);
  return thread ? (links.threads.get(Number(thread[1])) ?? null) : null;
}
