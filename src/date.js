// Turns what a page says about its date into a day, like published_day in host/note.blood.

const oneLine = (value) => (value || '').replace(/[\s\x00-\x1f\x7f-\x9f]+/g, ' ').trim();

/** Reads German dates by day first; new Date() would swap day and month, or turn "Folge 3" into 2001. */
function toDate(text) {
	const german = /\b(\d\d?)\.(\d\d?)\.(\d{4})\b/.exec(text);
	if (german) return new Date(`${german[3]}-${german[2].padStart(2, '0')}-${german[1].padStart(2, '0')}T00:00`);
	return new Date(/\d{4}/.test(text) ? text : NaN);
}

/** A local day as YYYY-MM-DD, or the page's own words if they are no date. */
export function publishedDay(value) {
	const all = oneLine(value);
	if (/^\d{4}-\d\d-\d\d$/.test(all)) return all;
	// Some pages list several dates, separated by commas.
	const first = all.split(',')[0];
	const date = [all, first].map(toDate).find((d) => !isNaN(d));
	// The Swedish date format is YYYY-MM-DD.
	return date ? date.toLocaleDateString('sv-SE') : first;
}
