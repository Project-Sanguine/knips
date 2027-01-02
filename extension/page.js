// Collects what the host needs to build the note without a page of its own: the HTML plus the few
// facts only the browser knows. Changes nothing on the page. The result is only { why } where
// clip.js has to do the work.
(() => {
	// Sites whose rules only clip.js has; the host knows the full list and refuses too.
	const OWN_RULES = /(^|\.)(youtube|linkedin|nytimes|bilibili|threads)\.com$|(^|\.)(claude\.ai|chatgpt\.com)$/;
	// The rules for narrow screens that can hide or restyle content; the host ignores all others.
	const RELEVANT = /(display|visibility|opacity|float|text-align|width|height|white-space|position)\s*:/;
	const MOBILE_WIDTH = 600;
	// Signs of an article, as in the search for the main content (R_FULL_DATE, R_AUTHOR in score.blood).
	const DATE = /\b(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*,?\s+\d{4})\b/i;
	const AUTHOR = /\b(?:by|written by|author:)\s+[A-Za-z\s]+\b/i;
	const WORD = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]|[^\0-\x20\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]+/g;

	function hasSelection() {
		const selection = getSelection();
		if (!selection || selection.isCollapsed) return false;
		const box = document.createElement('div');
		for (let i = 0; i < selection.rangeCount; i++) box.append(selection.getRangeAt(i).cloneContents());
		return !!(box.textContent.trim() || box.querySelector('img, video, iframe'));
	}

	function mobileRules() {
		const found = [];
		for (const sheet of document.styleSheets) {
			let rules;
			try { rules = sheet.cssRules; } catch { continue; } // from another site
			for (const rule of rules) {
				if (!(rule instanceof CSSMediaRule)) continue;
				const width = /max-width[^:]*:\s*(\d+)/.exec(rule.conditionText);
				if (!width || parseInt(width[1]) < MOBILE_WIDTH) continue;
				for (const r of rule.cssRules) {
					if (r instanceof CSSStyleRule && RELEVANT.test(r.style.cssText)) found.push(r);
				}
			}
		}
		return found;
	}

	/** Content of components, which outerHTML leaves out. */
	function shadowRoots(all) {
		const found = [];
		for (let at = 0; at < all.length; at++) {
			const root = all[at].shadowRoot;
			if (!root || !document.body?.contains(all[at]) || all[at] === document.body) continue;
			// Where the browser hides the first one from scripts, clip.js reads none either.
			if (!found.length && !root.childNodes.length) return [];
			found.push({ at, html: root.innerHTML });
		}
		return found.filter(({ html }) => html);
	}

	/** A copy of the page with the components' content in place, as the host will build it. */
	function withShadows(shadows) {
		const copy = document.cloneNode(true);
		const elements = [...copy.getElementsByTagName('*')];
		for (const { at, html } of shadows.toReversed()) {
			const template = copy.createElement('template');
			template.innerHTML = html;
			if (elements[at].tagName.includes('-')) {
				const div = copy.createElement('div');
				div.append(template.content);
				elements[at].replaceWith(div);
			} else elements[at].replaceChildren(template.content);
		}
		return copy;
	}

	/** Gives the number of an element in document order. To number all of them takes longer than to search for a few. */
	function numbering(all) {
		let numbers;
		let searched = 0;
		return (element) => {
			if (searched++ >= 60) return (numbers ??= new Map(Array.from(all, (e, i) => [e, i]))).get(element);
			let low = 0;
			let high = all.length - 1;
			while (low < high) {
				const middle = (low + high) >> 1;
				if (all[middle].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) low = middle + 1;
				else high = middle;
			}
			return low;
		};
	}

	/** The style texts to add, by the number of the element in document order. */
	function mobileStyles(shadows) {
		const rules = mobileRules();
		if (!rules.length) return [];
		const root = shadows.length ? withShadows(shadows) : document;
		const styles = [];
		const number = numbering(root.getElementsByTagName('*'));
		for (const rule of rules) {
			let hit;
			try { hit = root.querySelectorAll(rule.selectorText); } catch { continue; }
			for (const element of hit) styles.push({ at: number(element), css: rule.style.cssText });
		}
		return styles;
	}

	function imageSizes() {
		// Zero means unknown, as for hidden images.
		const whole = (n) => (n > 0 ? Math.max(1, Math.floor(n)) : 0);
		const sizes = [];
		for (const image of document.querySelectorAll('img, svg')) {
			const style = getComputedStyle(image);
			const box = image.getBoundingClientRect();
			sizes.push(parseInt(style.width) || whole(box.width), parseInt(style.height) || whole(box.height));
		}
		return sizes;
	}

	/** Counts words like the original, which counts each Chinese, Japanese or Korean sign as one. */
	function count(text, sum) {
		sum.words += text.match(WORD)?.length ?? 0;
		sum.commas += text.split(',').length - 1;
		sum.len += text.length;
	}

	/**
	 * The page as text, without the long scripts and styles: they can be most of it, and the host
	 * only looks into those about formulas, page data and content that a script puts in place.
	 * The search for the main content counts scripts as text, though. So those deep in the page stay,
	 * and of those directly in the body the host gets the numbers. An attribute marks what was cut,
	 * so that the host refuses the page if a rule needs that text after all.
	 */
	function pageHtml() {
		const html = document.documentElement.outerHTML;
		const templates = Array.from(document.querySelectorAll('template'), (t) => t.innerHTML).join('');
		const kept = [];
		const cut = { words: 0, commas: 0, len: 0, date: false, author: false };
		let at = 0;
		let seen = 0;
		for (const element of document.querySelectorAll('script, style:not(svg *)')) {
			const text = element.textContent;
			if (text.length < 200) continue;
			const start = html.indexOf(text, seen);
			// A copy in a template is not in the list, so it is not clear which one this is.
			if (start < 0 || html[start - 1] !== '>' || templates.includes(text)) continue;
			seen = start + text.length;
			const inBody = element.parentElement === document.body;
			if (!inBody && !element.closest('head')) continue;
			if (/ld\+json|math/i.test(element.type) || /mathjax|katex|\$RC/i.test(text)) continue;
			// Substack's data about the post.
			if (/substack\.com/.test(location.hostname) && (element.id === 'preloads-json' || text.includes('window._preloads'))) continue;
			let from = 0;
			let to = text.length;
			if (inBody) {
				// The first and the last word stay, they can be one with the text around the script.
				from = text.search(/[\0-\x20]/) + 1;
				while (to > from && text.charCodeAt(to - 1) > 32) to--;
				if (!from || to <= from) continue;
				count(text.slice(from, to), cut);
				cut.date ||= DATE.test(text);
				cut.author ||= AUTHOR.test(text);
			}
			kept.push(html.slice(at, start - 1), ' data-knips-cut="">', text.slice(0, from));
			at = start + to;
		}
		return { html: kept.join('') + html.slice(at), cut };
	}

	if (OWN_RULES.test(location.hostname)) return { why: 'Only the browser part has the rules for this website.' };
	if (document.contentType !== 'text/html') return { why: 'This is no ordinary web page.' };
	if (hasSelection()) return { why: 'Text is selected.' };
	const all = document.getElementsByTagName('*');
	const shadows = shadowRoots(all);
	return {
		v: 1,
		url: document.URL,
		base: document.baseURI,
		title: document.title,
		...pageHtml(),
		count: all.length,
		sizes: imageSizes(),
		styles: mobileStyles(shadows),
		shadows,
		quirks: document.compatMode === 'BackCompat',
	};
})();
