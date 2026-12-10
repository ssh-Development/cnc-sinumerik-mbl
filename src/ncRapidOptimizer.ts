/**
 * Entfernt überflüssige Eilgang-Sätze (G0): Ein G0-Satz wird gelöscht, wenn der direkt
 * folgende Satz ebenfalls ein G0 ist und alle Achsen des ersten Satzes neu (absolut) setzt.
 *   N10 G0 X10      ← wird entfernt
 *   N20 G0 X30
 * Nicht entfernt wird u. a. bei G0 → G1, bei G91 (relativ), wenn der Folgesatz nicht alle
 * Achsen überschreibt, oder wenn der Satz zusätzlich anderes enthält (M, F, Kommentar …).
 * (Portiert aus ClipboardMonitor/NcRapidOptimizer.cs)
 */
const axes = new Set(['X', 'Y', 'Z', 'A', 'B', 'C']);

// Adresswort: Buchstabe(n) + Wert, z. B. "X-4202", "Z=-10", "Z=R01+60", "Z= R01"
const wordPattern = /([A-Z]+)\s*(=\s*[^\s;]+|[-+]?(?:\d+\.?\d*|\.\d+))/gi;

const integerPattern = /^\s*[-+]?\d+\s*$/;

interface Block {
	isEmpty: boolean;
	isPureRapid: boolean;        // nur N, G0 und Achsen – sonst nichts
	motion: number | undefined;  // wirksame Bewegungsart nach dem Satz (0/1/2/3)
	incremental: boolean;        // G91 wirksam nach dem Satz
	axesSet: Set<string>;
}

export interface RapidOptimizeResult {
	text: string;
	removed: number;
}

/** Liefert den geänderten Text und die Anzahl der entfernten Sätze. */
export function optimizeRapid(text: string): RapidOptimizeResult {
	const lines = text.split('\n'); // '\r' bleibt am Zeilenende erhalten
	const blocks = analyze(lines);
	const remove = new Array<boolean>(lines.length).fill(false);

	for (let i = 0; i < lines.length; i++) {
		const a = blocks[i];
		if (!a.isPureRapid || a.incremental) {
			continue;
		}

		const j = nextNonEmpty(blocks, i);
		if (j < 0) {
			break;
		}

		const b = blocks[j];
		if (b.motion === 0 && !b.incremental && [...a.axesSet].every(x => b.axesSet.has(x))) {
			remove[i] = true;
		}
	}

	const removed = remove.filter(r => r).length;
	if (removed === 0) {
		return { text: text, removed: 0 };
	}

	return { text: lines.filter((_, i) => !remove[i]).join('\n'), removed: removed };
}

function analyze(lines: string[]): Block[] {
	const list: Block[] = [];
	let motion: number | undefined = undefined;
	let incremental = false;

	for (const line of lines) {
		const commentIdx = line.indexOf(';');
		const hasComment = commentIdx >= 0;
		const code = hasComment ? line.substring(0, commentIdx) : line;

		if (code.trim().length === 0) {
			list.push({ isEmpty: !hasComment, isPureRapid: false, motion: motion, incremental: incremental, axesSet: new Set() });
			continue;
		}

		const axesSet = new Set<string>();
		let onlyRapidWords = !hasComment;
		let hasG0 = false;

		for (const w of code.matchAll(wordPattern)) {
			const addr = w[1].toUpperCase();
			const val = w[2];

			if (addr === 'G' && integerPattern.test(val)) {
				const g = Number.parseInt(val, 10);
				switch (g) {
					case 0: motion = 0; hasG0 = true; break;
					case 1: case 2: case 3: motion = g; onlyRapidWords = false; break;
					case 90: incremental = false; onlyRapidWords = false; break;
					case 91: incremental = true; onlyRapidWords = false; break;
					default: onlyRapidWords = false; break;
				}
			}
			else if (axes.has(addr)) {
				axesSet.add(addr);
			}
			else if (addr !== 'N') {
				onlyRapidWords = false; // M, F, S, T, R-Parameter usw.
			}
		}

		// Alles, was das Regex nicht als Adresswort erkannt hat (z. B. Zuweisungen, Labels)
		if (code.replace(wordPattern, '').trim().length > 0) {
			onlyRapidWords = false;
		}

		const pureRapid = onlyRapidWords && axesSet.size > 0 && (hasG0 || motion === 0);
		list.push({ isEmpty: false, isPureRapid: pureRapid, motion: motion, incremental: incremental, axesSet: axesSet });
	}

	return list;
}

function nextNonEmpty(blocks: Block[], i: number): number {
	for (let j = i + 1; j < blocks.length; j++) {
		if (!blocks[j].isEmpty) {
			return j;
		}
	}
	return -1;
}
