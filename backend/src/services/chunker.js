// Lambe text ko overlap waale chhote tukdon mein baanto. Blank text par khaali list do.
export function makeChunks(text, size = 500, overlap = 100) {
  const chunks = [];
  const clean = text.replace(/\r\n?/g, "\n").trim();
  let start = 0;
  while (start < clean.length) {
    let end = start + size;
    // Pehle paragraph, phir sentence aur aakhir mein word boundary dekho.
    if (end < clean.length) {
      const window = clean.slice(start, end);
      for (const boundary of [/\n\s*\n/g, /[.!?।](?=\s)|\n/g, /\s/g]) {
        const last = [...window.matchAll(boundary)].at(-1);
        if (last && last.index >= size / 2) {
          end = start + last.index + 1;
          break;
        }
      }
    }
    const chunk = clean.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= clean.length) break;
    // Agla chunk thoda pichhla context bhi rakhe.
    const next = end - overlap;
    const space = clean.slice(next, end).search(/\s/);
    start = Math.max(start + 1, next + (space >= 0 ? space + 1 : 0));
  }
  return chunks;
}
