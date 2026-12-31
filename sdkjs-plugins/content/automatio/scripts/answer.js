/**
 * Answers and web pages arrive as Markdown. AnswerText.parse() makes a plain tree of it, and that tree is what the
 * plugin works with: draw() shows it in the panel and in the document, plain() writes it as text for a slide.
 * Nothing of the source is ever read as HTML: draw() knows a fixed set of elements and fills them with text nodes.
 */
window.AnswerText = (() => {
	"use strict";

	const MAX_DEPTH = 6;
	const MAX_LINK = 1000;
	const MAX_TRIES = 20;
	const MARKS = [["**", "strong"], ["__", "strong"], ["~~", "s"], ["*", "em"], ["_", "em"]];
	const WORD = /[\p{L}\p{N}]/u;

	/** The address, when it leads to a web page. @param {string} raw */
	function webAddress(raw) {
		try {
			const url = new URL(raw);
			return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
		} catch {
			return "";
		}
	}

	// ---- Inside a line -------------------------------------------------------------------------------------------

	class LineReader {
		/** @param {string} source @param {number} depth @param {boolean} insideLink */
		constructor(source, depth, insideLink) {
			this.source = source;
			this.depth = depth;
			this.insideLink = insideLink;
			this.at = 0;
			/** @type {any[]} */
			this.parts = [];
			/** Marks that do not come again in the rest of the line */
			this.gone = new Set();
		}

		read() {
			const special = /[\\`*_~[<]|!\[|https?:\/\//gi;
			while (this.at < this.source.length) {
				special.lastIndex = this.at;
				const next = special.exec(this.source);
				const stop = next ? next.index : this.source.length;
				this.text(this.source.slice(this.at, stop));
				this.at = stop;
				if (next && !this.special(next[0])) {
					this.text(next[0]);
					this.at += next[0].length;
				}
			}
			return this.parts;
		}

		/** @param {string} text */
		text(text) {
			const last = this.parts[this.parts.length - 1];
			if (!text) return;
			if (last && last.is === "text") last.text += text;
			else this.parts.push({ is: "text", text });
		}

		/** @param {string} found @returns {boolean} whether it was more than a character of the text */
		special(found) {
			if (found === "\\") return this.escaped();
			if (found === "`") return this.code();
			if (found === "<") return this.angle();
			if (found === "[" || found === "![") return this.link(found.length);
			if (found.length > 2) return this.bareAddress();
			return MARKS.some(([mark, is]) => this.source.startsWith(mark, this.at) && this.marked(mark, is));
		}

		escaped() {
			const next = this.source[this.at + 1];
			if (!next || !/[!-/:-@[-`{-~]/.test(next)) return false;
			this.text(next);
			this.at += 2;
			return true;
		}

		/** Length of the row of equal characters that starts there. @param {number} from */
		row(from) {
			let end = from;
			while (end < this.source.length && this.source[end] === this.source[from]) end++;
			return end - from;
		}

		/** @param {string} mark @param {number} from @param {(place: number, row: number) => number} accept place of the end, or -1 */
		findEnd(mark, from, accept) {
			if (this.gone.has(mark)) return -1;
			for (let tries = 0; tries < MAX_TRIES; tries++) {
				const place = this.source.indexOf(mark, from);
				if (place < 0) {
					if (!tries) this.gone.add(mark);
					return -1;
				}
				const row = this.row(place);
				const end = accept(place, row);
				if (end >= 0) return end;
				from = place + row;
			}
			return -1;
		}

		code() {
			const size = this.row(this.at);
			const from = this.at + size;
			const end = this.findEnd("`".repeat(size), from, (place, row) => (row === size ? place : -1));
			if (end < 0) {
				this.text(this.source.slice(this.at, from));
				this.at = from;
				return true;
			}
			const text = this.source.slice(from, end).replace(/\n/g, " ");
			this.parts.push({ is: "code", text: text.trim() || text });
			this.at = end + size;
			return true;
		}

		/** @param {string} mark @param {string} is */
		marked(mark, is) {
			const { source, at } = this;
			const size = mark.length;
			const from = at + size;
			if (this.depth >= MAX_DEPTH || !source[from] || /\s/.test(source[from])) return false;
			if (mark[0] === "_" && at && WORD.test(source[at - 1])) return false;
			const end = this.findEnd(mark, from, (place, row) => {
				if ((row !== size && row !== 3) || place === from || /\s/.test(source[place - 1])) return -1;
				if (mark[0] === "_" && WORD.test(source[place + row] || "")) return -1;
				return place + row - size;
			});
			if (end < 0) return false;
			this.parts.push({ is, parts: inline(source.slice(from, end), this.depth + 1, this.insideLink) });
			this.at = end + size;
			return true;
		}

		/** <https://…> and the line break some answers write as a tag */
		angle() {
			const rest = this.source.slice(this.at, this.at + MAX_LINK);
			const lineBreak = /^<br\s{0,3}\/?>/i.exec(rest);
			const address = /^<(https?:\/\/[^\s<>]+)>/i.exec(rest);
			if (lineBreak) this.text("\n");
			else if (address) this.address(address[1], [{ is: "text", text: address[1] }]);
			else return false;
			this.at += (lineBreak || address)[0].length;
			return true;
		}

		bareAddress() {
			if (this.at && WORD.test(this.source[this.at - 1])) return false;
			let address = /^[^\s<>"`|]+/.exec(this.source.slice(this.at, this.at + MAX_LINK))[0];
			for (;;) {
				const last = address[address.length - 1];
				const paired = last === ")" && address.split("(").length >= address.split(")").length;
				if (paired || !/[.,;:!?'*_~)\]]/.test(last)) break;
				address = address.slice(0, -1);
			}
			if (webAddress(address)) this.address(address, [{ is: "text", text: address }]);
			else this.text(address);
			this.at += address.length;
			return true;
		}

		/** [text](address "title"), and a picture, which becomes a link to it. @param {number} opening */
		link(opening) {
			const { source } = this;
			const limit = Math.min(source.length, this.at + MAX_LINK);
			let end = this.at + opening;
			for (let open = 1; end < limit; end++) {
				if (source[end] === "\\") end++;
				else if (source[end] === "[") open++;
				else if (source[end] === "]" && !--open) break;
			}
			if (source[end] !== "]" || source[end + 1] !== "(") return false;
			const target = /^\(\s*<?((?:[^\s()<>]|\([^\s()]*\))*)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/.exec(source.slice(end + 1, end + 1 + MAX_LINK));
			if (!target) return false;
			const label = source.slice(this.at + opening, end);
			const parts = opening === 2
				? [{ is: "text", text: label || (this.insideLink ? "" : "Picture") }]
				: inline(label, this.depth + 1, true);
			this.address(target[1], parts.length ? parts : [{ is: "text", text: target[1] }]);
			this.at = end + 1 + target[0].length;
			return true;
		}

		/** @param {string} raw @param {any[]} parts */
		address(raw, parts) {
			const href = this.insideLink ? "" : webAddress(raw);
			if (href) this.parts.push({ is: "link", href, parts });
			else parts.forEach((part) => (part.is === "text" ? this.text(part.text) : this.parts.push(part)));
		}
	}

	/** @param {string} source @returns {any[]} */
	function inline(source, depth = 0, insideLink = false) {
		return depth > MAX_DEPTH ? [{ is: "text", text: source }] : new LineReader(source, depth, insideLink).read();
	}

	// ---- Lines ---------------------------------------------------------------------------------------------------

	const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
	const HEADING = /^\s{0,3}(#{1,6})\s+(\S.*)$/;
	const DIVIDER = /^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
	const QUOTE = /^\s{0,3}>\s?/;
	const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+|$)(.*)$/;

	/** @param {string} line */
	const indent = (line) => line.length - line.trimStart().length;
	/** @param {string} marker */
	const numbered = (marker) => /\d/.test(marker);

	/** @param {string} line @returns {string[]} */
	function cells(line) {
		const found = [""];
		const row = line.trim();
		for (let at = row[0] === "|" ? 1 : 0; at < row.length; at++) {
			if (row[at] === "\\" && row[at + 1] === "|") found[found.length - 1] += row[++at];
			else if (row[at] !== "|") found[found.length - 1] += row[at];
			else if (at < row.length - 1) found.push("");
		}
		return found.map((cell) => cell.trim());
	}

	/** @param {string[]} lines @param {number} at */
	function tableStarts(lines, at) {
		if (!lines[at].includes("|") || !/^[\s|:-]*-[\s|:-]*$/.test(lines[at + 1] || "")) return false;
		const ruler = cells(lines[at + 1]);
		return ruler.every((cell) => /^:?-+:?$/.test(cell)) && ruler.length === cells(lines[at]).length;
	}

	/** Whether a paragraph ends before this line. @param {string[]} lines @param {number} at */
	function startsAnew(lines, at) {
		const line = lines[at];
		const item = ITEM.exec(line);
		return !line.trim() || FENCE.test(line) || HEADING.test(line) || DIVIDER.test(line) || QUOTE.test(line) || tableStarts(lines, at)
			|| Boolean(item && item[4] && (!numbered(item[2]) || parseInt(item[2], 10) === 1));
	}

	/**
	 * Each reader gets the lines and a place. It returns its block and the place after it, or nothing. The last one
	 * takes every line.
	 * @type {Array<(lines: string[], at: number, depth: number) => {block?: any, next: number} | undefined>}
	 */
	const READERS = [
		function fence(lines, at) {
			const open = FENCE.exec(lines[at]);
			if (!open) return undefined;
			const closes = (/** @type {string} */ line) => line.trim().startsWith(open[1]) && !line.trim().split(open[1][0]).join("");
			let end = at + 1;
			while (end < lines.length && !closes(lines[end])) end++;
			return { block: { is: "pre", text: lines.slice(at + 1, end).join("\n") }, next: end + 1 };
		},
		function heading(lines, at) {
			const found = HEADING.exec(lines[at]);
			if (!found) return undefined;
			let text = found[2].trimEnd();
			let end = text.length;
			while (text[end - 1] === "#") end--;
			if (text[end - 1] === " ") text = text.slice(0, end).trimEnd();
			return { block: { is: "heading", level: found[1].length, parts: inline(text) }, next: at + 1 };
		},
		function divider(lines, at) {
			return DIVIDER.test(lines[at]) ? { next: at + 1 } : undefined;
		},
		function quote(lines, at, depth) {
			let end = at;
			while (end < lines.length && QUOTE.test(lines[end])) end++;
			if (end === at) return undefined;
			const inside = lines.slice(at, end).map((line) => line.replace(QUOTE, ""));
			return { block: { is: "quote", blocks: blocksOf(inside, depth + 1) }, next: end };
		},
		function table(lines, at) {
			if (!tableStarts(lines, at)) return undefined;
			const width = cells(lines[at]).length;
			let end = at + 2;
			while (end < lines.length && lines[end].includes("|")) end++;
			const rows = [lines[at], ...lines.slice(at + 2, end)].map((line) => {
				const row = cells(line).slice(0, width).map((cell) => inline(cell));
				while (row.length < width) row.push([]);
				return row;
			});
			return { block: { is: "table", rows }, next: end };
		},
		function list(lines, at, depth) {
			const first = ITEM.exec(lines[at]);
			if (!first) return undefined;
			const kind = numbered(first[2]);
			const edge = first[1].length;
			let inner = edge + first[2].length + 1;
			const items = [[first[4]]];
			let end = at + 1;
			for (; end < lines.length; end++) {
				const line = lines[end];
				const item = DIVIDER.test(line) ? null : ITEM.exec(line);
				const current = items[items.length - 1];
				if (!line.trim()) {
					const next = lines[end + 1] || "";
					const sibling = ITEM.exec(next);
					if (indent(next) < inner && !(sibling && numbered(sibling[2]) === kind)) break;
					current.push("");
				} else if (item && item[1].length < inner) {
					if (item[1].length < edge || numbered(item[2]) !== kind) break;
					inner = item[1].length + item[2].length + 1;
					items.push([item[4]]);
				} else if (indent(line) > edge) {
					current.push(line.slice(Math.min(indent(line), inner)));
				} else if (!lines[end - 1].trim() || startsAnew(lines, end)) {
					break;
				} else {
					current.push(line);
				}
			}
			return { block: { is: "list", start: kind ? parseInt(first[2], 10) : null, items: items.map((item) => blocksOf(item, depth + 1)) }, next: end };
		},
		function paragraph(lines, at) {
			let end = at + 1;
			while (end < lines.length && !startsAnew(lines, end)) end++;
			const text = lines.slice(at, end).map((line) => line.trim() + (line.endsWith("  ") ? "\n" : " ")).join("").trim();
			return { block: { is: "paragraph", parts: inline(text) }, next: end };
		}
	];

	/** @param {string[]} lines @param {number} depth @returns {any[]} */
	function blocksOf(lines, depth) {
		if (depth > MAX_DEPTH) return [{ is: "paragraph", parts: [{ is: "text", text: lines.join("\n").trim() }] }];
		const blocks = [];
		let at = 0;
		while (at < lines.length) {
			if (!lines[at].trim()) {
				at++;
				continue;
			}
			for (const reader of READERS) {
				const found = reader(lines, at, depth);
				if (!found) continue;
				if (found.block) blocks.push(found.block);
				at = found.next;
				break;
			}
		}
		return blocks;
	}

	// ---- The tree as elements ------------------------------------------------------------------------------------

	/** @param {string} tag @param {Node[]} [children] */
	function element(tag, children = []) {
		const node = document.createElement(tag);
		for (const child of children) node.appendChild(child);
		return node;
	}

	/** @param {any} part @returns {Node[]} */
	function drawPart(part) {
		if (part.is === "text") {
			return part.text.split("\n").flatMap((/** @type {string} */ line, /** @type {number} */ i) =>
				(i ? [element("br"), document.createTextNode(line)] : [document.createTextNode(line)]));
		}
		if (part.is === "code") return [element("code", [document.createTextNode(part.text)])];
		const inner = part.parts.flatMap(drawPart);
		if (part.is !== "link") return [element(part.is, inner)];
		const link = /** @type {HTMLAnchorElement} */ (element("a", inner));
		link.href = part.href;
		link.target = "_blank";
		link.rel = "noopener noreferrer";
		return [link];
	}

	/** @type {Record<string, (block: any) => HTMLElement>} */
	const DRAW = {
		pre: (block) => element("pre", [document.createTextNode(block.text)]),
		heading: (block) => element("h" + Math.min(block.level, 4), block.parts.flatMap(drawPart)),
		paragraph: (block) => element("p", block.parts.flatMap(drawPart)),
		quote: (block) => element("blockquote", block.blocks.map(drawBlock)),
		table: (block) => element("table", [element("tbody", block.rows.map((/** @type {any[][]} */ row, /** @type {number} */ i) =>
			element("tr", row.map((cell) => element(i ? "td" : "th", cell.flatMap(drawPart))))))]),
		list(block) {
			const list = element(block.start === null ? "ul" : "ol", block.items.map((/** @type {any[]} */ blocks) =>
				element("li", blocks.flatMap((inside, i) => (!i && inside.is === "paragraph" ? inside.parts.flatMap(drawPart) : [drawBlock(inside)])))));
			if (block.start > 1) list.setAttribute("start", block.start);
			return list;
		}
	};

	/** @param {any} block */
	const drawBlock = (block) => DRAW[block.is](block);

	// ---- The tree as text ----------------------------------------------------------------------------------------

	/** @param {any[]} parts @returns {string} */
	const words = (parts) => parts.map((part) => (part.parts ? words(part.parts) : part.text)).join("");

	/** @param {any} block @returns {string[]} */
	function linesOf(block) {
		if (block.is === "pre") return block.text.split("\n");
		if (block.is === "quote") return block.blocks.flatMap(linesOf);
		if (block.is === "table") return block.rows.map((/** @type {any[][]} */ row) => row.map(words).join("\t"));
		if (block.is !== "list") return words(block.parts).split("\n");
		return block.items.flatMap((/** @type {any[]} */ blocks, /** @type {number} */ i) => {
			const [first = "", ...rest] = blocks.flatMap(linesOf);
			const marker = block.start === null ? "\u2022" : block.start + i + ".";
			return [marker + " " + first, ...rest.map((line) => "    " + line)];
		});
	}

	return {
		webAddress,
		/** @param {string} source @returns {any[]} */
		parse: (source) => blocksOf(String(source).replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"), 0),
		/** @param {any[]} blocks */
		draw(blocks) {
			const page = document.createDocumentFragment();
			for (const block of blocks) page.appendChild(drawBlock(block));
			return page;
		},
		/** @param {any[]} blocks */
		plain: (blocks) => blocks.flatMap(linesOf).join("\n")
	};
})();
