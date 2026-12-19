// UI mein owner aur hash kabhi mat bhejo.
// Chat record se UI ki summary banao, owner aur hash hatao.
export function publicChat({ chatId, title, createdAt, updatedAt, document }) {
  return {
    chatId,
    title,
    createdAt,
    updatedAt,
    document: document && {
      name: document.name,
      pages: document.pages,
      revision: document.revision,
    },
  };
}
