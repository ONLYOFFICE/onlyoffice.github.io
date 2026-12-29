// What a post may be: tidy text, its length on each network, cutting it into a thread, and what stops it from being sent.
// Pure functions, tested without an editor.
globalThis.PostText = (() => {
  const THREAD_MAX = 25;
  const PART_MAX = 25_000;
  const YEAR = 365 * 86_400_000;

  const NETWORKS = new Map([
    ["x", ["X", 280]],
    ["bluesky", ["Bluesky", 300]],
    ["threads", ["Threads", 500]],
    ["instagram", ["Instagram", 2200]],
    ["tiktok", ["TikTok", 2200]],
    ["linkedin", ["LinkedIn", 3000]],
    ["facebook", ["Facebook Page", 63206]],
  ]);
  const title = (network) => NETWORKS.get(network)?.[0] ?? network;
  const room = (network) => NETWORKS.get(network)?.[1] ?? Infinity;

  // The editor separates lines in several ways and leaves invisible marks in the text.
  function tidy(raw) {
    const lines = String(raw ?? "")
      .split(/\r\n|[\n\r\v\u2028\u2029]/)
      .map((line) => line.replace(/[\p{Cc}\u200b\ufeff]/gu, (mark) => (mark === "\t" ? " " : "")).replaceAll("\u00a0", " ").trimEnd());
    return lines.filter((line, i) => line || lines[i - 1]).join("\n").trim();
  }

  // X counts every link as 23, and an emoji or an East Asian character as 2.
  const X_LINK = /https?:\/\/\S+/g;
  const X_EMOJI = /\p{Emoji_Presentation}(?:\p{Emoji_Modifier}|\ufe0f|\u200d\p{Extended_Pictographic})*/gu;
  const X_SINGLE = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
  function size(text, network) {
    if (network !== "x") return [...text].length;
    let total = 0;
    const plain = text.normalize("NFC").replace(X_LINK, () => ((total += 23), "")).replace(X_EMOJI, () => ((total += 2), ""));
    for (const letter of plain) {
      const code = letter.codePointAt(0);
      total += X_SINGLE.some(([from, to]) => code >= from && code <= to) ? 1 : 2;
    }
    return total;
  }

  /** The picked network with the least room; X when none is picked. */
  const strictest = (networks) => [...NETWORKS.keys()].find((network) => networks.includes(network)) ?? "x";

  // The longest start of `text` that still fits, found by halving.
  function longestStart(text, network) {
    const letters = [...text];
    let fits = 1;
    let tooLong = letters.length + 1;
    while (tooLong - fits > 1) {
      const middle = (fits + tooLong) >> 1;
      if (size(letters.slice(0, middle).join(""), network) <= room(network)) fits = middle;
      else tooLong = middle;
    }
    return letters.slice(0, fits).join("").length;
  }

  // Where to cut within the first `end` characters: after a paragraph, a sentence or a word, in that order.
  // The first two count only when they leave a post that is at least a third full.
  function cutAt(text, end) {
    const start = text.slice(0, end + 1);
    const sentences = [...start.matchAll(/[.!?…]+["'”’)\]]*(?=\s)|[。！？]+/g)].map((stop) => stop.index + stop[0].length);
    const places = [start.lastIndexOf("\n\n"), sentences.filter((place) => place <= end).at(-1) ?? -1];
    const word = Math.max(start.lastIndexOf(" "), start.lastIndexOf("\n"));
    return places.find((place) => place >= end / 3) ?? (word > 0 ? word : end);
  }

  /** The text as a list of posts that each fit the network. */
  function cut(text, network) {
    const posts = [];
    const enough = room(network) * 6; // looked at in one go; keeps very long documents quick
    let rest = tidy(text);
    while (rest.length > enough || size(rest, network) > room(network)) {
      const place = cutAt(rest, longestStart(rest.slice(0, enough), network));
      posts.push(rest.slice(0, place).trim());
      rest = rest.slice(place).trim();
    }
    return rest ? [...posts, rest] : posts;
  }

  /** The first reason why the post can't go out, or nothing. `post` is what the panel's readPost() returns. */
  function obstacle(post, now = Date.now()) {
    const moment = Date.parse(post.moment);
    const later = post.when !== "draft";
    const timed = post.when === "moment";
    const reasons = [
      [!post.set, "Choose a social set."],
      [!post.networks.length, "Tick a network."],
      [!post.parts.length, "There is no text yet. Type some or read it from the document."],
      [post.parts.length > THREAD_MAX, `This makes ${post.parts.length} posts, and a thread can have ${THREAD_MAX}.`],
      [post.parts.some((part) => part.length > PART_MAX), "One post can't be longer than 25,000 characters."],
      [later && post.networks.includes("tiktok"), "TikTok asks for choices this panel doesn't have. Save a draft and finish it in SupaBird, or untick TikTok."],
      [later && post.networks.includes("instagram") && !post.picture, "Instagram only takes posts with a picture. Add one, untick Instagram or save a draft."],
      [timed && !moment, "Set the date and the time."],
      [timed && moment <= now, "That time has already passed."],
      [timed && moment > now + YEAR, "That is more than a year away."],
    ];
    return reasons.find(([applies]) => applies)?.[1];
  }

  /** Networks that at least one part is too long for. Some accounts may post longer, so this only warns. */
  const tooLongFor = (post) => post.networks.filter((network) => post.parts.some((part) => size(part, network) > room(network)));

  /** What the SupaBird API gets for this post. */
  function payload(post, pictureId) {
    const [first, ...more] = post.parts;
    return {
      social_set: post.set,
      networks: post.networks,
      ...(more.length ? { thread: post.parts } : { text: first }),
      ...(pictureId && { media_ids: [pictureId] }),
      ...(post.when === "slot" && { next_slot: true }),
      ...(post.when === "moment" && { scheduled_at: new Date(post.moment).toISOString() }),
    };
  }

  return { THREAD_MAX, NETWORKS, title, room, tidy, size, strictest, cut, obstacle, tooLongFor, payload };
})();
