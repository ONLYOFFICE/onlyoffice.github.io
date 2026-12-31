/** The panel next to the document: takes an order, fetches the result from automatio.ai and puts it into the file. */
(() => {
	"use strict";

	const { parse, draw, plain, webAddress } = window.AnswerText;
	const PAUSE = 3000;

	/** What the plugin keeps between two openings. Without storage it works until the panel closes. */
	const memory = {
		/** @type {Record<string, string>} */
		open: {},
		/** @param {string} name */
		get(name) {
			if (!(name in this.open)) {
				try {
					this.open[name] = window.localStorage.getItem("automatio.onlyoffice." + name) || "";
				} catch {
					this.open[name] = "";
				}
			}
			return this.open[name];
		},
		/** @param {string} name @param {string} value */
		set(name, value) {
			this.open[name] = value;
			try {
				window.localStorage.setItem("automatio.onlyoffice." + name, value);
			} catch {
				// Private windows may refuse to store anything
			}
		}
	};

	/** @type {Record<string, any>} The elements of the page by their data-part */
	const page = {};

	// ---- automatio.ai --------------------------------------------------------------------------------------------

	/**
	 * With an order it is a POST, without one a GET.
	 * @param {string} path @param {{order?: object, signal?: AbortSignal, key?: string}} [more]
	 */
	async function fetchJson(path, { order, signal, key = memory.get("key") } = {}) {
		const headers = new Headers({ Authorization: "Bearer " + key });
		if (order) headers.set("Content-Type", "application/json");
		const request = { method: order ? "POST" : "GET", headers, signal, body: order && JSON.stringify(order), redirect: /** @type {const} */ ("error") };
		const reply = await fetch("https://automatio.ai/api/v1/" + path, request).catch((reason) => {
			if (signal && signal.aborted) throw reason;
			throw new Error("There is no connection to automatio.ai.");
		});
		const data = await reply.json().catch(() => null);
		if (reply.ok && data) return data;
		const why = (data && data.error) || "automatio.ai answered with the code " + reply.status + ".";
		const advice = data && data.remedy && data.remedy.action;
		throw new Error(advice ? why + " " + advice : why);
	}

	/** @param {AbortSignal} signal */
	const pause = (signal) => new Promise((resolve) => {
		const timer = setTimeout(resolve, PAUSE);
		signal.addEventListener("abort", () => {
			clearTimeout(timer);
			resolve(undefined);
		}, { once: true });
	});

	/** Asks for a task until it has ended. @param {string} id @param {AbortSignal} signal */
	async function resultOfTask(id, signal) {
		say("The agent is at work. Go on writing, the answer appears here.");
		let task;
		do {
			if (task) await pause(signal);
			signal.throwIfAborted();
			task = await fetchJson("agent/" + encodeURIComponent(id), { signal });
		} while (task.status === "running");
		memory.set("task", "");
		if (task.status === "awaiting_input") throw new Error("The agent asks something back. Open your chats at automatio.ai to answer.");
		if (task.status !== "completed") throw new Error(task.error || "The task ended without an answer (" + task.status + ").");
		if (task.resultWithheld) throw new Error("This answer contains private data, so it is only shown in your chats at automatio.ai.");
		return {
			blocks: parse(task.result || ""),
			remark: task.stoppedEarly ? "The agent had to stop early, so this may be incomplete." : "Written by an AI agent. Check it before you rely on it."
		};
	}

	// ---- The three orders ----------------------------------------------------------------------------------------

	/**
	 * Each gives blocks for the document, or pages to choose from.
	 * @type {Record<string, {title: string, action: string, missing: string, work: (words: string, signal: AbortSignal) => Promise<{blocks?: any[], pages?: any[], remark?: string}>}>}
	 */
	const ORDERS = {
		agent: {
			title: "What should the agent find out or write?",
			action: "Ask",
			missing: "Write what you want to know.",
			async work(words, signal) {
				say("Handing it to the agent");
				const marked = await markedText();
				signal.throwIfAborted();
				const goal = marked && page.attach.checked ? words + "\n\nThis text is marked in my document:\n\n" + marked : words;
				// Not cut off by the stop button: a task that was accepted runs on, and its number must not get lost
				const { jobId } = await fetchJson("agent", { order: { goal, idempotencyKey: "onlyoffice-" + newId() } });
				memory.set("task", jobId);
				if (signal.aborted) {
					memory.set("task", "");
					if (!current) sayTaskGoesOn();
					signal.throwIfAborted();
				}
				return resultOfTask(jobId, signal);
			}
		},
		search: {
			title: "Words to search for",
			action: "Search",
			missing: "Write the words to search for.",
			async work(words, signal) {
				say("Looking for pages");
				const { data } = await fetchJson("tools/web_search", { order: { query: words }, signal });
				const pages = data.results.filter((/** @type {any} */ found) => webAddress(found.url));
				return { pages, remark: pages.length ? "" : "No page fits these words." };
			}
		},
		read: {
			title: "Address of the web page",
			action: "Read",
			missing: "Write the address of a web page.",
			async work(words, signal) {
				say("Opening the page");
				const url = /^[a-z][a-z\d+.-]*:\/\//i.test(words) ? words : "https://" + words;
				const { data } = await fetchJson("tools/web_read_url", { order: { url }, signal });
				return { blocks: parse(data.content || ""), remark: data.content ? "" : "The page has no text." };
			}
		}
	};

	/** randomUUID exists only on https pages, and many Document Servers in a company run without it */
	const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(36)).join("-");

	/** @type {AbortController | null} The order that is being worked on */
	let current = null;
	/** @type {any[]} The blocks the panel shows */
	let shown = [];

	/** @param {(signal: AbortSignal) => ReturnType<typeof ORDERS.agent.work>} work */
	async function carryOut(work) {
		if (current) current.abort();
		const mine = current = new AbortController();
		complain("");
		present({});
		page.go.disabled = true;
		page.stop.hidden = false;
		try {
			const result = await work(mine.signal);
			if (current === mine) present(result);
		} catch (problem) {
			if (current !== mine) return;
			say("");
			complain(problem.message);
		} finally {
			if (current === mine) rest();
		}
	}

	function rest() {
		current = null;
		page.go.disabled = false;
		page.stop.hidden = true;
	}

	function giveOrder() {
		const order = ORDERS[page.order.value];
		const words = page.words.value.trim();
		if (!words) return complain(order.missing);
		return carryOut((signal) => order.work(words, signal));
	}

	function stopWaiting() {
		if (!current) return;
		current.abort();
		rest();
		say("");
		if (memory.get("task")) sayTaskGoesOn();
	}

	function sayTaskGoesOn() {
		memory.set("task", "");
		say("The agent finishes its task. The answer will be in your chats at automatio.ai.");
	}

	// ---- What the panel shows ------------------------------------------------------------------------------------

	/** @param {string} words */
	const say = (words) => { page.status.textContent = words; };
	/** @param {string} words */
	const complain = (words) => { page.problem.textContent = words; };

	/** @param {{blocks?: any[], pages?: any[], remark?: string}} result */
	function present({ blocks = [], pages = [], remark = "" }) {
		shown = blocks;
		say(remark);
		page.insert.hidden = !blocks.length;
		page.answer.replaceChildren(draw(blocks), ...pages.map(card));
	}

	/** One page of a search. @param {{title: string, url: string, description?: string}} found */
	function card(found) {
		const link = { is: "link", href: webAddress(found.url), parts: [{ is: "text", text: found.title || found.url }] };
		const box = document.createElement("article");
		const put = document.createElement("button");
		put.type = "button";
		put.className = "btn-text-default";
		put.textContent = "Insert link";
		put.addEventListener("click", () => putIntoFile([{ is: "paragraph", parts: [link] }], true));
		box.append(draw([{ is: "heading", level: 4, parts: [link] }, { is: "paragraph", parts: [{ is: "text", text: found.description || "" }] }]), put);
		return box;
	}

	function chooseOrder() {
		const order = ORDERS[page.order.value];
		page.title.textContent = order.title;
		page.go.textContent = order.action;
		complain("");
		showMarked(marked);
	}

	/** @param {boolean} wanted */
	function askForKey(wanted) {
		page.setup.hidden = !wanted;
		page.desk.hidden = wanted;
		page.cancel.hidden = !memory.get("key");
		page.key.value = "";
		page.refused.textContent = "";
		(wanted ? page.key : page.words).focus();
	}

	async function keepKey() {
		const key = page.key.value.trim();
		page.refused.textContent = key ? "" : "There is no key in the field yet.";
		if (!key) return;
		try {
			await fetchJson("me", { key });
			memory.set("key", key);
			askForKey(false);
		} catch (problem) {
			page.refused.textContent = problem.message;
		}
	}

	// ---- The document --------------------------------------------------------------------------------------------

	const plugin = window.Asc.plugin;
	let marked = "";

	/** @param {string} text */
	function showMarked(text) {
		marked = text.trim() ? text : "";
		const short = marked.trim().split(/\s+/, 20).join(" ");
		page.marked.hidden = !marked || page.order.value !== "agent";
		page.excerpt.textContent = "Add the marked text: \u201c" + short + "\u201d";
	}

	/** The editor reports a new selection, and says nothing when one is cleared. So it is asked before each order. */
	const markedText = () => new Promise((resolve) => {
		plugin.executeMethod("GetSelectedText", [], (/** @type {unknown} */ text) => {
			showMarked(typeof text === "string" ? text : "");
			resolve(marked);
		});
	});

	/** Family and points of the letters at the cursor. The function inside runs in the editor. @returns {Promise<{family?: string, points?: number}>} */
	const lettersAtCursor = () => new Promise((resolve) => {
		window.Asc.scope = { sheet: plugin.info.editorType === "cell" };
		plugin.callCommand(function () {
			try {
				if (Asc.scope.sheet) {
					var letters = Api.GetActiveSheet().GetActiveCell().GetCharacters(1, 1).GetFont();
					return { family: letters.GetName(), points: letters.GetSize() };
				}
				var text = Api.GetDocument();
				var basic = text.GetDefaultTextPr();
				// ONLYOFFICE 8 has no range for a cursor without a selection. There the paragraph style of the file decides.
				var place = text.GetRangeBySelect() || text.GetDefaultStyle("paragraph");
				var look = place.GetTextPr();
				// The size comes in half points
				return { family: look.GetFontFamily() || basic.GetFontFamily(), points: (look.GetFontSize() || basic.GetFontSize()) / 2 };
			} catch (error) {
				return {};
			}
		}, false, false, (/** @type {any} */ letters) => resolve(letters || {}));
	});

	/** @param {any[]} blocks @param {boolean} [oneLine] */
	async function putIntoFile(blocks, oneLine) {
		if (plugin.info.editorType === "slide" && !oneLine) {
			// On a slide every block would get a box of its own, all in the same place. The text goes in as one box.
			const text = plain(blocks.filter((block) => block.is !== "table"));
			if (text) plugin.executeMethod("PasteText", [text]);
			for (const table of blocks.filter((block) => block.is === "table")) paste(draw([table]));
			return;
		}
		const { family, points } = await lettersAtCursor();
		const box = document.createElement(oneLine ? "span" : "div");
		if (family) box.style.fontFamily = family;
		if (points) box.style.fontSize = points + "pt";
		box.append(draw(blocks));
		if (oneLine) box.replaceChildren(...box.firstElementChild.childNodes);
		paste(box);
	}

	/** @param {Node} content */
	function paste(content) {
		const holder = document.createElement("div");
		holder.append(content);
		for (const cell of /** @type {NodeListOf<HTMLElement>} */ (holder.querySelectorAll("th, td"))) {
			cell.style.cssText = "border: 1px solid #7f7f7f; padding: 3px 6px; text-align: left";
		}
		plugin.executeMethod("PasteHtml", [holder.innerHTML]);
	}

	// ---- Start ---------------------------------------------------------------------------------------------------

	function start() {
		for (const part of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-part]"))) page[part.dataset.part] = part;
		page.setup.addEventListener("submit", (/** @type {Event} */ event) => {
			event.preventDefault();
			keepKey();
		});
		page.desk.addEventListener("submit", (/** @type {Event} */ event) => {
			event.preventDefault();
			if (!current) giveOrder();
		});
		page.words.addEventListener("keydown", (/** @type {KeyboardEvent} */ event) => {
			if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
			event.preventDefault();
			page.desk.requestSubmit();
		});
		page.order.addEventListener("change", chooseOrder);
		page.stop.addEventListener("click", stopWaiting);
		page.insert.addEventListener("click", () => putIntoFile(shown));
		page.settings.addEventListener("click", () => askForKey(true));
		page.cancel.addEventListener("click", () => askForKey(false));
		chooseOrder();
		askForKey(!memory.get("key"));
		const task = memory.get("task");
		if (task && memory.get("key")) {
			carryOut((signal) => resultOfTask(task, signal).catch((problem) => {
				if (!signal.aborted) memory.set("task", "");
				throw problem;
			}));
		}
	}

	/** The editor calls this when the panel opens and after each new selection */
	plugin.init = (/** @type {string} */ text) => {
		if (!page.desk) start();
		showMarked(text || "");
	};

	plugin.button = () => plugin.executeCommand("close", "");
})();
