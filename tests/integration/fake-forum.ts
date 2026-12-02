export const SECRET = "HIDDEN_MARKER_7f3a";
export const API_KEY = "fake-key-for-tests";
export const USER_ID = 42;

type FakeAttachment = { id: number; filename: string; data: string };
type FakePost = {
  id: number;
  threadId: number;
  message: string;
  state: string;
  attachments: FakeAttachment[];
};
type FakeThread = {
  id: number;
  nodeId: number;
  title: string;
  prefix: string;
  state: string;
  lastPostDate: number;
};

const PAGE_SIZE = 2;

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

const itemError = (status: number) =>
  json({ errors: [{ code: "not_available", message: SECRET }] }, status);

export function createFakeForum() {
  const threads = new Map<number, FakeThread>();
  const posts = new Map<number, FakePost>();
  const paths: string[] = [];
  let key: Record<string, unknown> = {
    type: "user",
    user_id: USER_ID,
    allow_all_scopes: false,
    scopes: { "attachment:read": true, "node:read": true, "thread:read": true },
  };
  let intercept: (path: string) => Response | undefined = () => undefined;

  const threadPosts = (threadId: number) =>
    [...posts.values()]
      .filter((post) => post.threadId === threadId)
      .sort((a, b) => a.id - b.id);

  function threadBody(thread: FakeThread) {
    const all = threadPosts(thread.id);
    return {
      thread_id: thread.id,
      node_id: thread.nodeId,
      title: thread.title,
      prefix: thread.prefix,
      discussion_state: thread.state,
      user_id: 1,
      username: "Author",
      post_date: 1_600_000_000 + thread.id,
      last_post_date: thread.lastPostDate,
      last_post_id: all.at(-1)?.id ?? 0,
      first_post_id: all[0]?.id ?? 1,
      reply_count: Math.max(0, all.length - 1),
      is_watching: SECRET,
      User: { email: SECRET },
    };
  }

  function postBody(post: FakePost) {
    return {
      post_id: post.id,
      thread_id: post.threadId,
      position: threadPosts(post.threadId).indexOf(post),
      user_id: 1,
      username: "Author",
      post_date: 1_600_000_000 + post.id,
      last_edit_date: 0,
      message: post.message,
      message_state: post.state,
      message_parsed: SECRET,
      warning_message: SECRET,
      User: { email: SECRET },
      Attachments: post.attachments.map((attachment) => ({
        attachment_id: attachment.id,
        filename: attachment.filename,
        file_size: attachment.data.length,
        direct_url: SECRET,
      })),
    };
  }

  function paginate<T extends { state: string }>(items: T[], page: number) {
    // Like the real API, totals leave out items that are not visible.
    const total = items.filter((item) => item.state === "visible").length;
    const last = Math.ceil(items.length / PAGE_SIZE);
    return {
      items: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
      pagination: {
        current_page: last === 0 ? 0 : page,
        last_page: last,
        total,
      },
    };
  }

  function route(url: URL): Response {
    const path = url.pathname.replace("/api/", "");
    const page = Number(url.searchParams.get("page") ?? 1);
    const [kind, idText, action] = path.split("/");
    const id = Number(idText);

    if (kind === "index") return json({ key });

    if (kind === "forums") {
      const direction = url.searchParams.get("order") === "post_date" ? 1 : -1;
      const sortKey = (thread: FakeThread) =>
        direction === 1 ? thread.id : thread.lastPostDate;
      const list = [...threads.values()]
        .filter((thread) => thread.nodeId === id)
        .sort((a, b) => direction * (sortKey(a) - sortKey(b)));
      const { items, pagination } = paginate(list, page);
      return json({ threads: items.map(threadBody), sticky: [], pagination });
    }

    if (kind === "threads") {
      const thread = threads.get(id);
      if (!thread) return itemError(404);
      const { items, pagination } = paginate(threadPosts(id), page);
      return json({
        thread: threadBody(thread),
        ...(url.searchParams.has("with_posts") && {
          posts: items.map(postBody),
          pagination,
        }),
      });
    }

    if (kind === "posts") {
      const post = posts.get(id);
      return post ? json({ post: postBody(post) }) : itemError(404);
    }

    if (kind === "attachments" && action === "data") {
      const attachment = [...posts.values()]
        .flatMap((post) => post.attachments)
        .find((item) => item.id === id);
      return attachment ? new Response(attachment.data) : itemError(404);
    }

    throw new Error(`Unexpected path: ${path}`);
  }

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const isSafe =
      url.origin === "https://www.democracycraft.net" &&
      url.pathname.startsWith("/api/") &&
      init?.method === "GET" &&
      init.redirect === "manual" &&
      headers.get("XF-Api-Key") === API_KEY &&
      !url.href.includes(API_KEY);
    if (!isSafe) throw new Error("Unsafe request");

    const path = url.pathname.replace("/api/", "") + url.search;
    paths.push(path);
    return intercept(path) ?? route(url);
  };

  return {
    fetch: fakeFetch,
    paths,
    threads,
    posts,
    addThread(thread: Pick<FakeThread, "id" | "nodeId"> & Partial<FakeThread>) {
      threads.set(thread.id, {
        title: `Thread ${thread.id}`,
        prefix: "",
        state: "visible",
        lastPostDate: 1_700_000_000 + thread.id,
        ...thread,
      });
    },
    addPost(post: Pick<FakePost, "id" | "threadId"> & Partial<FakePost>) {
      posts.set(post.id, {
        message: `Post ${post.id}`,
        state: "visible",
        attachments: [],
        ...post,
      });
    },
    setKey(changes: Record<string, unknown>) {
      key = { ...key, ...changes };
    },
    setIntercept(next: (path: string) => Response | undefined) {
      intercept = next;
    },
    json,
    itemError,
  };
}
