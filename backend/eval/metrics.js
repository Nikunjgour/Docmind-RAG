// Expected page ya saare keywords milne par pehla rank do. Miss ka rank zero hai.
export function rankOf(item, hits) {
  return hits.slice(0, 3).findIndex(hit => item.page
    ? hit.page === item.page
    : item.keywords.every(word => hit.content.toLowerCase().includes(word.toLowerCase()))) + 1;
}

// Answerable sawaalon ki retrieval aur off-topic refusals ko alag gino.
export function metrics(rows) {
  const valid = rows.filter(row => !row.offTopic);
  const unrelated = rows.filter(row => row.offTopic);
  const mean = fn => valid.reduce((sum, row) => sum + fn(row), 0) / valid.length;
  return {
    hit1: mean(row => Number(row.rank === 1)),
    hit3: mean(row => Number(row.rank > 0)),
    mrr: mean(row => row.rank ? 1 / row.rank : 0),
    score: mean(row => row.score),
    falseAnswers: unrelated.filter(row => !row.refused).length / unrelated.length,
  };
}
