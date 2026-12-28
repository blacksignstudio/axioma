// Replay the handover of a service step by step. Run with node examples/review.mjs.
import {readFile} from "node:fs/promises";
import {openAxioma} from "../js/node.mjs";

const axioma = await openAxioma();
const {route, observations} = JSON.parse(await readFile(new URL("review.json", import.meta.url), "utf8"));
for (let step = 1; step <= 5; step++) {
  const report = await axioma.review(route, observations, step);
  console.log(step, report.status, "|", report.question || report.advice);
}
