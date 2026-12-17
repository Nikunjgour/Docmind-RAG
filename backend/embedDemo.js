import "dotenv/config";
// .env load hone ke baad ai.js import karo
const { getEmbedding } = await import("./ai.js");

const sentences = [
  "Virat Kohli ne century maari",
  "Cricket match me batsman ne shatak lagaya",
  "Mujhe biryani bahut pasand hai",
];

function similarity(a, b) {
  let dot = 0, sizeA = 0, sizeB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    sizeA += a[i] * a[i];
    sizeB += b[i] * b[i];
  }
  return dot / (Math.sqrt(sizeA) * Math.sqrt(sizeB));
}

const vectors = [];
for (const s of sentences) vectors.push(await getEmbedding(s));

console.log("Ek vector ki length:", vectors[0].length);
console.log("Cricket vs Cricket:", similarity(vectors[0], vectors[1]).toFixed(3));
console.log("Cricket vs Biryani:", similarity(vectors[0], vectors[2]).toFixed(3));
