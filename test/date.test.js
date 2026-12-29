import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publishedDay } from '../src/date.js';

test('published becomes a plain local day', () => {
	const local = (iso) => new Date(iso).toLocaleDateString('sv-SE');
	const cases = [
		['2026-12-11', '2026-12-11'],
		['2026-11-11T19:18:26.000Z', local('2026-11-11T19:18:26.000Z')],
		['2025-01-15T10:00:00, 2025-02-01T10:00:00', '2025-01-15'],
		['January 5, 2025', '2025-01-05'],
		['03.05.2024', '2024-05-03'],
		['Stand: 3.5.2024, 14:05 Uhr', '2024-05-03'],
		['05.13.2024', '05.13.2024'],
		['Folge 3', 'Folge 3'],
		['gestern: "früh"', 'gestern: "früh"'],
		[undefined, ''],
	];
	for (const [value, day] of cases) assert.equal(publishedDay(value), day);
});
