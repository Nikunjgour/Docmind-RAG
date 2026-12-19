// Sample ranks se retrieval metrics ko offline check karo.
﻿import test from "node:test";
import assert from "node:assert/strict";
import { metrics, rankOf } from "./metrics.js";

// Raw rank mein sirf pehle teen results aur saare expected words check karo.
test("retrieval ranks first matching page or keyword passage within three hits", () => {
  const hits = [1,2,3,4].map(page => ({ page, content: "Course length " + page }));
  assert.equal(rankOf({ page: 2 }, hits), 2);
  assert.equal(rankOf({ keywords: ["course", "3"] }, hits), 3);
  assert.equal(rankOf({ page: 4 }, hits), 0);
});

// Miss ka reciprocal zero hai. Off-topic score retrieval average mein nahi aana chahiye.
test("metrics split retrieval and refusal denominators", () => {
  const result = metrics([{ rank: 1, score: 1 }, { rank: 2, score: 0.5 }, { rank: 0, score: 0 },
    { offTopic: true, refused: false }, { offTopic: true, refused: true }]);
  assert.deepEqual(result, { hit1: 1/3, hit3: 2/3, mrr: 0.5, score: 0.5, falseAnswers: 0.5 });
});
