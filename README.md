# DocMind RAG

Upload a PDF or text file, ask questions, and get answers based only on that document, with the source chunks and similarity scores shown.

Built with **Express**, **MongoDB Vector Search**, **Gemini** and **React (Vite)**.

## How it works

**Upload:** file → extract text → split into chunks → Gemini embeddings (768 dimensions) → save in MongoDB

**Ask:** question → embedding → MongoDB `$vectorSearch` (top 3 chunks) → Gemini writes the answer from those chunks → answer + sources

If the best chunk's score is below `MIN_SCORE`, the app replies "not found in the document" without calling the AI.

## Tech stack

| Part     | Tool                                                                         |
| -------- | ---------------------------------------------------------------------------- |
| Backend  | Node.js, Express, Mongoose, Multer, pdf-parse                                |
| Database | MongoDB Atlas (or the `mongodb-atlas-local` Docker image) with Vector Search |
| AI       | Gemini API (`gemini-embedding-001` for embeddings, Gemini for answers)       |
| Frontend | React + Vite                                                                 |

## Setup

**Requirements:** Node.js 22+, a [Gemini API key](https://aistudio.google.com), and a MongoDB Atlas cluster (free tier works) or Docker Desktop.

### 1. Database

**Option A: MongoDB Atlas.** Create a free cluster, add your IP under Network Access, and copy the connection string.

**Option B: Docker (local).**

```bash
docker compose up -d
```

### 2. Backend

```bash
cd backend
npm install
```

Create `backend/.env`:

```env
PORT=4000
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/rag_app
GEMINI_API_KEY=your_gemini_key
GEN_MODEL=gemini-3.8-flash
```

For Docker use `MONGODB_URI=mongodb://localhost:27017/ragdb?directConnection=true`.

```bash
npm run dev
```

Wait for `Vector index ready`. The collection and vector index are created automatically.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

## API

| Method | Endpoint                   | Description                                                   |
| ------ | -------------------------- | ------------------------------------------------------------- |
| GET    | `/`                        | Health check                                                  |
| POST   | `/upload`                  | Upload a `.pdf` or `.txt` file (form-data, field name `file`) |
| GET    | `/search?question=...&k=3` | Returns the closest chunks with scores                        |
| POST   | `/ask`                     | Body: `{ "question": "..." }`. Returns `answer` and `sources` |
| DELETE | `/reset`                   | Deletes all saved chunks                                      |

## Tuning

- `MIN_SCORE` in `backend/server.js` (default `0.75`): lower it if correct questions get "not found", raise it if unrelated questions get answered. Use `/search` to check the scores.
- Chunk size and overlap are in `backend/chunker.js` (default 500 / 100).

## Notes

- Uploading the same file twice saves duplicate chunks. Call `DELETE /reset` first.
- Scanned PDFs (images only) are not supported because there is no text to extract.
- Never commit your `.env` file.
