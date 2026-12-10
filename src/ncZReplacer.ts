/**
 * Ersetzt die tiefste absolute Z-Position (niedrigster Zahlenwert) durch "Z=R01".
 * Alle höheren absoluten Z-Werte werden relativ dazu geschrieben,
 * z. B. bei Minimum -10: "Z50" → "Z=R01+60".
 * (Portiert aus ClipboardMonitor/NcZReplacer.cs)
 */
export const zReplacement = 'Z=R01';

// Z-Wort mit Zahl: "Z-10", "Z=-10", "Z = -10.5", "Z50" – aber nicht "Z=R01"
const zWordPattern = /(?<![A-Z0-9_])Z\s*=?\s*([-+]?(?:\d+\.?\d*|\.\d+))/gi;

const distanceModePattern = /(?<![A-Z0-9_])G0*(90|91)(?!\d)/gi;

export type ZReplaceResult =
	| { changed: true, text: string }
	| { changed: false, reason: 'alreadyReplaced' | 'noZ' };

export function replaceZ(text: string): ZReplaceResult {
	const lines = text.split('\n'); // '\r' bleibt am Zeilenende erhalten

	// Bereits umgewandelt? Sonst würde beim erneuten Ausführen der nächsthöhere Z-Wert ersetzt.
	if (lines.some(l => codePart(l).replace(/ /g, '').toUpperCase().includes(zReplacement))) {
		return { changed: false, reason: 'alreadyReplaced' };
	}

	// 1. Durchlauf: alle absoluten Z-Werte sammeln, Minimum bestimmen
	const hits: { line: number, index: number, length: number, value: number }[] = [];
	let incremental = false; // Sinumerik-Standard: G90 (absolut)

	for (let i = 0; i < lines.length; i++) {
		const code = codePart(lines[i]);

		for (const g of code.matchAll(distanceModePattern)) {
			incremental = g[1] === '91';
		}

		if (incremental) {
			continue; // G91-Z-Werte sind relativ, keine echte Tiefe
		}

		for (const z of code.matchAll(zWordPattern)) {
			const value = Number.parseFloat(z[1]);
			if (!Number.isNaN(value)) {
				hits.push({ line: i, index: z.index!, length: z[0].length, value: value });
			}
		}
	}

	if (hits.length === 0) {
		return { changed: false, reason: 'noZ' };
	}

	const min = Math.min(...hits.map(h => h.value));

	// 2. Durchlauf: Minimum → "Z=R01", höhere Werte → "Z=R01+<Differenz>"
	//    (pro Zeile von hinten, damit die Indizes stimmen)
	hits.sort((a, b) => a.line - b.line || b.index - a.index);
	for (const h of hits) {
		const diff = Number.parseFloat((h.value - min).toFixed(5)); // wie "0.#####"
		const replacement = diff === 0 ? zReplacement : zReplacement + '+' + diff.toString();

		const line = lines[h.line];
		lines[h.line] = line.substring(0, h.index) + replacement + line.substring(h.index + h.length);
	}

	const result = lines.join('\n');
	return result !== text ? { changed: true, text: result } : { changed: false, reason: 'noZ' };
}

/** Teil der Zeile vor dem Kommentar (';'). */
function codePart(line: string): string {
	const idx = line.indexOf(';');
	return idx >= 0 ? line.substring(0, idx) : line;
}
