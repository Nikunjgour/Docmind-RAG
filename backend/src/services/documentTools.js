// Gemini ki document calls ko validate karo aur sirf matching evidence do.
// Cedar ke pehle run mein unrelated matches 0.758 tak gaye. Naye data par cutoff dobara jaancho.
export const MIN_SCORE = 0.77;

// Valid tool ka naam save karke UI ko turant batao.
function record(state, name) {
  state.toolsUsed.push(name);
  state.onTool(name);
}

// Top matches ka score check karo aur duplicate passages hatao.
async function search(query, state) {
  if (typeof query !== "string" || !query.trim() || query.length > 4000) return null;
  record(state, "search_document");
  const matches = await state.tools.search(query);
  if (!matches.some((hit) => hit.score >= MIN_SCORE)) return null;
  for (const hit of matches) {
    const duplicate = state.sources.some(
      (source) => source.page === hit.page && source.content === hit.content,
    );
    if (!duplicate) state.sources.push(hit);
  }
  return { matches };
}

// File ki range mein ek baar mein adhiktam das pages do.
async function readPages({ from, to }, state) {
  const pageCount = state.tools.pageCount;
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 1 ||
    to < from ||
    to - from >= 10 ||
    to > pageCount
  ) {
    return { error: "Choose 1–10 valid pages.", pageCount };
  }
  record(state, "read_pages");
  return { pages: await state.tools.read(from, to) };
}

// Pehle search hona chahiye. Galat call par null se refusal ka signal do.
export async function runTool({ name, args = {} }, state) {
  if (name === "search_document") return search(args.query, state);
  if (!state.sources.length) return null;
  if (name === "read_pages") return readPages(args, state);
  if (name === "get_document_overview") {
    record(state, name);
    const [first] = await state.tools.read(1, 1);
    return { file: state.tools.file, pageCount: state.tools.pageCount, firstPage: first?.text };
  }
  return null;
}
