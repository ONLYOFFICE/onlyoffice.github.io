// Talks to the SupaBird web service. connectSupaBird(key) gives an object with one function per thing the panel needs.
// Every failure is an Error whose message can be shown as it is.
globalThis.connectSupaBird = (() => {
  const HOME = "https://api.supabird.io/v1";
  const PATIENCE = 45_000;

  const EXPLAIN = {
    unreachable: "No answer from api.supabird.io. You may be offline, or a firewall, a browser extension or your ONLYOFFICE server blocks that address.",
    garbled: "Something between you and SupaBird changed its answer. A proxy or a sign-in page of your network can do that.",
    unfinished: "SupaBird needs longer than usual.",
    pictureLost: "The picture did not arrive. Please send again.",
    down: "SupaBird has a problem right now. Please try later.",
    401: "SupaBird doesn't know this API key. Make a new one there: Profile, then API & Apps.",
    402: "Your SupaBird trial or subscription isn't active. SupaBird is a paid service; you can turn it on in your account there.",
    413: "That is more than SupaBird accepts at once. Try a smaller picture or less text.",
    credits_exhausted: "You have no SupaBird credits left.",
    social_set_required: "SupaBird needs to know which social set to use. Choose one.",
    social_set_not_found: "This social set was deleted. Reopen the panel to see the current ones.",
    social_set_paused: "This social set is on pause, so nothing can be scheduled with it. A draft still works.",
    no_free_slot: "All your posting slots of the next days are taken. Set a time yourself or save a draft.",
    media_expired: "The picture waited too long. Please send again.",
  };

  const failure = (reason, text) => Object.assign(new Error(text ?? EXPLAIN[reason]), { reason });

  function refusal({ status, content, seconds }) {
    if (status === 429) return failure("busy", `SupaBird gets too many requests from this account. Try again in ${seconds || 60} seconds.`);
    if (status >= 500) return failure("down");
    const text = EXPLAIN[content?.error] ?? EXPLAIN[status] ?? content?.message;
    return failure(content?.error ?? "refused", text ?? `SupaBird refused this (code ${status}).`);
  }

  const seconds = (count) => new Promise((wake) => setTimeout(wake, count * 1000));

  // `tools` replaces the network and the clock in tests. `tools.waiting` hears how long a pause will be.
  return function connectSupaBird(key, tools = {}) {
    const { request = (...args) => fetch(...args), sleep = seconds, waiting = () => {} } = tools;

    async function exchange(address, options) {
      let reply, raw;
      try {
        reply = await request(address, { ...options, signal: AbortSignal.timeout(tools.patience ?? PATIENCE) });
        raw = await reply.text();
      } catch {
        throw failure("unreachable");
      }
      const answer = { status: reply.status, ok: reply.ok, seconds: Number(reply.headers.get("retry-after")) };
      try {
        answer.content = JSON.parse(raw || "{}");
      } catch {
        // stays without content
      }
      return answer;
    }

    async function api(verb, path, content, attempts = 3) {
      const options = { method: verb, headers: { authorization: `Bearer ${key}` } };
      if (content) {
        options.headers["content-type"] = "application/json";
        options.body = JSON.stringify(content);
      }
      const answer = await exchange(HOME + path, options);
      // "Too many requests" means that nothing was done, so asking again is safe.
      if (answer.status === 429 && attempts > 1 && answer.seconds <= 65) {
        const pause = answer.seconds || 5;
        waiting(pause);
        await sleep(pause);
        return api(verb, path, content, attempts - 1);
      }
      if (!answer.ok) throw refusal(answer);
      if (!answer.content) throw failure("garbled");
      return answer.status === 202 ? outcome(answer.content.job_id) : answer.content;
    }

    // Slow work is handed over as a job. Its record holds the answer once it is done.
    async function outcome(job) {
      for (let look = 0; look < 60; look++) {
        await sleep(2);
        const { status, http_status: code = 200, result, error } = await api("GET", `/jobs/${encodeURIComponent(job)}`);
        if (status === "failed" || (status === "completed" && code >= 300)) {
          const why = [result, error].find((part) => part?.error) ?? { message: typeof error === "string" ? error : undefined };
          throw refusal({ status: code >= 300 ? code : 422, content: why });
        }
        if (status === "completed") return result ?? {};
      }
      throw failure("unfinished");
    }

    async function upload(picture) {
      const name = `picture.${picture.type.split("/")[1]}`;
      const place = await api("POST", "/media", { type: "image", filename: name, content_type: picture.type });
      if (!String(place.upload_url).startsWith("https://")) throw failure("pictureLost");
      const parcel = new FormData();
      parcel.set("images", picture, name);
      // This address works once and by itself: the API key stays out of it.
      const { ok } = await exchange(place.upload_url, { method: "POST", body: parcel });
      for (let look = 0; ok && look < 30; look++) {
        if ((await api("GET", `/media/${encodeURIComponent(place.id)}`)).status === "ready") return place.id;
        await sleep(2);
      }
      throw failure("pictureLost");
    }

    async function save(path, content) {
      try {
        return await api("POST", path, content);
      } catch (problem) {
        if (["unreachable", "garbled", "unfinished", "down"].includes(problem.reason)) {
          problem.message += " Your post may have been saved all the same: look in SupaBird before you try again.";
        }
        throw problem;
      }
    }

    return {
      account: () => api("GET", "/me"),
      sets: async () => (await api("GET", "/social-sets")).data ?? [],
      upload,
      saveDraft: (content) => save("/drafts", content),
      schedule: (content) => save("/posts", content),
    };
  };
})();
