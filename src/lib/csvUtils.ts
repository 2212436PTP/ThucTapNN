/**
 * Shared RFC-4180 style CSV parser utility supporting quoted fields,
 * escaped double quotes (`""`), CRLF/LF line endings, and UTF-8 BOM.
 */

export function parseCsvRow(line: string, delimiter = ','): string[] {
    const fields: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const ch = line[i];

        if (inQuotes) {
            if (ch === '"') {
                if (i + 1 < line.length && line[i + 1] === '"') {
                    current += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                current += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === delimiter) {
            fields.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }

    fields.push(current.trim());
    return fields;
}

/**
 * Parses CSV text (stripping UTF-8 BOM if present) into non-empty trimmed rows.
 */
export function parseCsvText(rawText: string, delimiter = ','): string[][] {
    if (!rawText) return [];
    const cleaned = rawText.replace(/^\uFEFF/, '');
    const rawLines = cleaned.split(/\r?\n/);
    const rows: string[][] = [];

    for (const rawLine of rawLines) {
        if (!rawLine.trim()) continue;
        rows.push(parseCsvRow(rawLine, delimiter));
    }

    return rows;
}
