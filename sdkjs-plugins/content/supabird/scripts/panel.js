// The side panel. The page itself holds the form's state: readPost() reads it, refresh() makes the rest follow.
(() => {
  const { plugin } = window.Asc;
  const KEY_NAME = "supabird-plugin/key";
  const PICTURE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
  const PICTURE_MAX = 15 * 2 ** 20;
  const GO = { draft: "Save the draft", slot: "Put in the next slot", moment: "Schedule" };

  const page = Object.fromEntries([...document.querySelectorAll("[id]")].map((node) => [node.id, node]));
  let service;
  let sets = [];
  let picture; // the Blob from the document
  let done = false; // this exact post was sent
  let sessionKey = ""; // for browsers that refuse storage

  // ---- Small helpers ----

  function say(text = "", tone = "") {
    page.message.textContent = text;
    page.message.dataset.tone = tone;
    if (text) page.message.scrollIntoView({ block: "nearest" });
  }

  function savedKey(...change) {
    try {
      if (change.length) change[0] ? localStorage.setItem(KEY_NAME, change[0]) : localStorage.removeItem(KEY_NAME);
      return localStorage.getItem(KEY_NAME) ?? sessionKey;
    } catch {
      return sessionKey;
    }
  }

  // ---- Reading the document ----

  const LAYOUT = { Numbering: true, Math: false, ParaSeparator: "\n\n", NewLineSeparator: "\n", TabSymbol: " ", TableCellSeparator: " ", TableRowSeparator: "\n" };
  const method = (name, ...args) => new Promise((answer) => plugin.executeMethod(name, args, answer));

  function wholeDocument() {
    window.Asc.scope.layout = LAYOUT;
    return new Promise((answer) => {
      // The editor runs this function on its side, where only its own Api and Asc.scope exist.
      plugin.callCommand(() => {
        const file = Api.GetDocument();
        return { text: file.GetText(Asc.scope.layout), pictures: file.GetSelectedDrawings().length };
      }, false, false, answer);
    });
  }

  async function pickPicture() {
    const { src = "" } = (await method("GetImageDataFromSelection")) ?? {};
    const [, type, data] = src.match(/^data:([^;]+);base64,(.*)$/) ?? [];
    const blob = PICTURE_TYPES.includes(type) && new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], { type });
    usePicture(blob && blob.size <= PICTURE_MAX ? blob : undefined);
    if (!picture) say("SupaBird can't take this picture. It has to be smaller than 15 MB.", "bad");
  }

  function usePicture(blob) {
    URL.revokeObjectURL(page.picture.src);
    picture = blob;
    page.pictureRow.hidden = !blob;
    page.withPicture.checked = Boolean(blob);
    page.picture.src = blob ? URL.createObjectURL(blob) : "";
  }

  /** Selected text wins over the whole document. A clicked picture is added, and then text already typed stays. */
  async function readDocument() {
    page.read.disabled = true;
    say();
    try {
      const marked = PostText.tidy(await method("GetSelectedText", LAYOUT));
      const { text, pictures } = await wholeDocument();
      const clicked = !marked && pictures > 0;
      if (clicked) await pickPicture();
      if (!clicked || !readPost().parts.length) {
        page.source.textContent = marked ? "Text you selected" : "Text of the document";
        showParts([marked || PostText.tidy(text)]);
      }
      changed();
    } catch {
      say("The editor did not hand over the text. Try once more.", "bad");
    } finally {
      page.read.disabled = false;
    }
  }

  // ---- The form ----

  function readPost() {
    const form = new FormData(page.write);
    return {
      parts: form.getAll("part").map(PostText.tidy).filter(Boolean),
      set: form.get("set"),
      networks: form.getAll("network"),
      when: form.get("when"),
      moment: form.get("moment"),
      picture: form.has("picture") ? picture : undefined,
    };
  }

  // One text box is a post, several are a thread.
  function showParts(texts) {
    page.parts.replaceChildren(...texts.map((text) => {
      const row = page.partRow.content.cloneNode(true);
      row.querySelector("textarea").value = text;
      return row;
    }));
  }

  function showNetworks() {
    const { socials = [] } = sets.find(({ id }) => id === page.set.value) ?? {};
    const rows = socials.filter(({ network, api_can_post: open }) => open !== false && PostText.NETWORKS.has(network)).map((social) => {
      const row = page.networkRow.content.cloneNode(true);
      const box = row.querySelector("input");
      box.value = social.network;
      box.disabled = Boolean(social.needs_reconnect);
      box.checked = Boolean(social.on_for_new_posts) && !box.disabled;
      const account = social.username ? `@${social.username}` : social.name ?? "";
      row.querySelector("span").textContent = [PostText.title(social.network), account, box.disabled && "– sign in again in SupaBird"].filter(Boolean).join(" ");
      return row;
    });
    page.networks.replaceChildren(...(rows.length ? rows : ["This set has no accounts yet. Add them in SupaBird."]));
  }

  function refresh() {
    const post = readPost();
    const strictest = PostText.strictest(post.networks);
    const rows = [...page.parts.children];
    let crowded = false;
    rows.forEach((row, i) => {
      const box = row.querySelector("textarea");
      const used = PostText.size(PostText.tidy(box.value), strictest);
      const over = used > PostText.room(strictest);
      crowded ||= over;
      box.ariaLabel = rows.length > 1 ? `Post ${i + 1} of ${rows.length}` : "Text of the post";
      row.querySelector("output").value = `${used} of ${PostText.room(strictest)}`;
      row.querySelector("output").classList.toggle("bad", over);
      row.querySelector("button").hidden = rows.length === 1;
      box.style.height = "0";
      box.style.height = `${Math.max(box.scrollHeight + 2, rows.length > 1 ? 40 : 120)}px`;
    });
    page.toThread.hidden = !crowded;
    page.toSingle.hidden = rows.length === 1;
    page.moment.hidden = post.when !== "moment";
    const long = PostText.tooLongFor(post).map(PostText.title);
    page.warning.textContent = long.length ? `Longer than usual for ${long.join(", ")}.` : "";
    const obstacle = PostText.obstacle(post);
    page.obstacle.textContent = obstacle ?? "";
    page.go.textContent = GO[post.when];
    page.go.disabled = done || Boolean(obstacle);
  }

  function changed() {
    done = false;
    refresh();
  }

  function toThread() {
    const { parts, networks } = readPost();
    const thread = PostText.cut(parts.join("\n\n"), PostText.strictest(networks));
    if (thread.length > PostText.THREAD_MAX) {
      return say(`This text makes ${thread.length} posts, and a thread can have ${PostText.THREAD_MAX}. Select a shorter passage.`, "bad");
    }
    showParts(thread);
    changed();
  }

  // ---- Account ----

  function askForKey(problem) {
    service = undefined;
    page.connect.hidden = false;
    page.write.hidden = page.account.hidden = true;
    page.forget.hidden = !savedKey();
    page.key.placeholder = savedKey() ? "Leave empty to use the saved key" : "";
    say(problem, "bad");
  }

  async function signIn(key) {
    say("Looking up your account");
    const candidate = connectSupaBird(key, { waiting: (pause) => say(`SupaBird is busy. Going on in ${pause} seconds.`) });
    const [account, found] = [await candidate.account(), await candidate.sets()];
    service = candidate;
    sets = found;
    page.account.textContent = `Account: ${[account.name, account.x_username && `@${account.x_username}`].filter(Boolean).join(", ")}`;
    page.set.replaceChildren(...sets.map(({ id, name, is_default: usual, can_post: open }) => new Option(open === false ? `${name} (on pause)` : name, id, usual, usual)));
    page.connect.hidden = true;
    page.write.hidden = page.account.hidden = page.forget.hidden = false;
    showNetworks();
    await readDocument();
  }

  async function useKey() {
    const key = page.key.value.trim() || savedKey();
    if (!/^[!-~]+$/.test(key)) return say("Paste the API key exactly as SupaBird shows it.", "bad");
    page.check.disabled = true;
    try {
      await signIn(key);
      sessionKey = key;
      savedKey(key);
      page.key.value = "";
    } catch (problem) {
      askForKey(problem.message);
    } finally {
      page.check.disabled = false;
    }
  }

  function forget() {
    sessionKey = "";
    savedKey("");
    page.key.value = "";
    showParts([""]);
    usePicture();
    askForKey();
    say("Signed out. This browser no longer has the key.", "good");
  }

  // ---- Sending ----

  function report(post, answer) {
    const cross = answer.cross_post ?? {};
    const remarks = [answer.warnings, cross.skipped, cross.warnings].flatMap((list) => list ?? [])
      .map((remark) => (remark.network ? `${PostText.title(remark.network)}: ${remark.reason ?? remark.message}` : remark.message ?? remark));
    const time = answer.scheduled_at && new Date(answer.scheduled_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    say([post.when === "draft" ? "The draft is in SupaBird." : `Scheduled${time ? `: ${time}` : ""}.`, ...remarks, ""].join("\n"), "good");
    page.message.append(page.visit.content.cloneNode(true));
    page.message.scrollIntoView({ block: "nearest" });
  }

  async function send() {
    const post = readPost(); // first: a locked form reads as empty
    page.lock.disabled = page.forget.disabled = true;
    try {
      if (post.picture) say("Sending the picture");
      const pictureId = post.picture && (await service.upload(post.picture));
      say("Sending the post");
      const content = PostText.payload(post, pictureId);
      const answer = await (post.when === "draft" ? service.saveDraft(content) : service.schedule(content));
      done = true;
      page.draft.checked = true; // scheduling is chosen anew each time
      report(post, answer);
    } catch (problem) {
      say(problem.message, "bad");
    } finally {
      page.lock.disabled = page.forget.disabled = false;
      refresh();
    }
  }

  // ---- Editor events ----

  function wear(theme) {
    const dark = theme?.type === "dark";
    document.documentElement.classList.toggle("dark", dark);
    page.feather.src = `resources/${dark ? "dark" : "light"}/icon@2x.png`;
    for (const [name, color] of Object.entries(theme ?? {})) {
      if (/^(background|border|text)-/.test(name)) document.documentElement.style.setProperty(`--${name}`, color);
    }
  }

  plugin.onThemeChanged = (theme) => {
    plugin.onThemeChangedBase?.(theme);
    wear(theme);
  };
  plugin.button = () => plugin.executeCommand("close", "");
  plugin.init = () => {
    plugin.init = () => {}; // the editor may call it again
    wear(plugin.theme);
    page.check.onclick = useKey;
    page.key.onkeydown = ({ key }) => {
      if (key === "Enter") useKey();
    };
    page.forget.onclick = forget;
    page.read.onclick = readDocument;
    page.toThread.onclick = toThread;
    page.toSingle.onclick = () => {
      showParts([readPost().parts.join("\n\n")]);
      changed();
    };
    page.parts.onclick = ({ target }) => {
      if (!target.matches("button")) return;
      target.closest("li").remove();
      changed();
    };
    page.set.onchange = showNetworks;
    page.write.oninput = page.write.onchange = changed;
    page.write.onsubmit = (event) => event.preventDefault();
    page.go.onclick = send;
    savedKey() ? useKey() : askForKey();
  };
})();
