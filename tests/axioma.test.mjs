import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {digest, bytes} from "../js/axioma.mjs";
import {openAxioma} from "../js/node.mjs";

const lib = await openAxioma();
const root = fileURLToPath(new URL("../", import.meta.url));
const example = JSON.parse(await readFile(new URL("../examples/review.json", import.meta.url)));
const query = "former measure memory";
const pair = "crossing/bridge-correction-and-version-memory";
// SHA-256 of the six example reports as sorted JSON. The Python tests expect the same value.
const REPORTS = "3a44890bc4c0aecfe9eab001073c2b92c9814f749f3e3b4ea071530fbdaca4be";

test("Every decision type and linked pair opens", async () => {
  for (const [id, spec] of Object.entries(lib.decisions.routes)) {
    const type = await lib.route(id);
    assert.deepEqual(type.steps.map(s => s.id), lib.graph.routes[id]);
    assert.equal(type.name, spec.name);
    assert.deepEqual(type.checks, {basis: spec.basis, risk: spec.risk});
  }
  for (const id of Object.keys(lib.graph.crossings)) {
    const c = await lib.crossing(id);
    assert.ok(await lib.verify(c.node));
    assert.ok(await lib.verify(c.silentium));
  }
  for (const s of lib.graph.single_readings) await lib.span(s);
  assert.equal(Object.keys(lib.graph.crossings).length, 115);
});

test("Each type finds its own example", async () => {
  for (const [id, spec] of Object.entries(lib.decisions.routes)) {
    const r = await lib.context(spec.example);
    assert.equal(r.status, "match", spec.example);
    assert.equal(r.options[0].route, id);
    assert.equal(r.question, spec.question);
  }
});

test("A new title alone is not a handover question", async () => {
  for (const q of [
    "The service has a new owner. Can they release it without my approval?",
    "My successor signs every order, but I still have to approve each one. Have I handed over control?"
  ]) {
    const r = await lib.context(q);
    assert.equal(r.status, "match");
    assert.equal(r.options[0].route, example.route);
    assert.equal(r.passages[0].shadow, "silentium/key-26/shadow");
  }
  const r = await lib.context("The client still needs my signature. May I share a private file?");
  assert.equal(r.options[0].route, "route/authority-and-proportion");
});

test("A question may fit two types or none", async () => {
  for (const q of ["What is the boiling point of water?", "What is the exchange rate today?", "How do I center a div?"]) {
    const r = await lib.context(q);
    assert.equal(r.status, "abstain");
    assert.deepEqual(r.passages, []);
  }
  const r = await lib.context("Should we settle our disagreement or verify the evidence first?");
  assert.equal(r.status, "clarify");
  assert.equal(r.options.length, 2);
  for (const o of r.options) assert.ok(r.question.includes(o.focus));
  assert.equal(r.authorized, false);
});

test("Search returns the same passage as the pair", async () => {
  const result = await lib.context(query, 1);
  assert.equal(result.status, "abstain");
  assert.equal(result.reason, "passage_overlap");
  assert.deepEqual(result.options, []);
  assert.equal(result.question, null);
  const {passages: [hit]} = result;
  assert.equal(hit.id, pair);
  assert.equal(lib.search(query, 1)[0].id, hit.silentium.unit);
  assert.equal(hit.silentium.sha256, "d365a2cf9bebd2285b7981ecedb86a8d7066a55497edf6b1db3bbd2cd69a608d");
  assert.equal(hit.caution.unit, "silentium/key-25/shadow/words");
  assert.deepEqual(lib.search("zzzzxyyyqqq"), []);
  assert.throws(() => lib.search("?", 3));
});

test("A handover and a delivery can use the same verb", async () => {
  const result = await lib.context("I handed payroll over in March. Why does each payment still need my signature?");
  assert.equal(result.status, "match");
  assert.equal(result.options[0].route, example.route);
  const delivery = await lib.context("I handed the order to a courier. Is the work still pending?");
  assert(!delivery.options.some(o => o.route === example.route));
});

test("An edited quotation is refused", async () => {
  const q = (await lib.crossing(pair)).node;
  for (const k of Object.keys(q)) assert.equal(await lib.verify({...q, [k]: "edited"}), false);
  assert.equal(await lib.verify({}), false);
  assert.equal(await lib.verify({...q, extra: true}), false);
  await assert.rejects(lib.quote(q.unit, -1, 2));
  await assert.rejects(lib.quote(q.unit, 0, 9)); // cuts a character in half
  await assert.rejects(lib.quote(q.unit, 2, 2));
});

test("A path through linked passages", async () => {
  const c = await lib.crossing(pair);
  assert.deepEqual(lib.trace(c.node.unit, c.shadow, 3), {found: false, steps: []});
  assert.deepEqual(lib.trace(c.node.unit, c.shadow).steps.map(s => s.target),
    [pair, c.silentium.unit, "silentium/key-25", c.shadow]);
  assert.equal(lib.trace(c.node.unit, c.shadow, 2, "all").steps.length, 2);
});

test("Link direction and pages", () => {
  const key = "silentium/key-25";
  const page = lib.neighbors(key, {relation: "key_text", offset: 20, limit: 2});
  assert.equal(page.total, 22);
  for (const {unit} of page.items)
    assert.deepEqual(lib.neighbors(unit, {relation: "key_text", reverse: true}).items, [{relation: "key_text", unit: key}]);
});

test("All text units match their hashes", async () => {
  let n = 0;
  for (const u of lib.units.values()) if (u.sha256) { await lib.quote(u.id); n++; }
  assert.equal(n, 8212);
});

test("The example goes through five steps", async () => {
  const {route, observations} = example;
  const statuses = ["ask", "ask", "supported", "conflict", "reconsider", "ask"];
  for (const [at, status] of statuses.entries()) {
    const r = await lib.review(route, observations, at);
    assert.equal(r.status, status);
    assert.equal(r.authorized, false);
    assert.ok(await lib.verify(r.caution));
    if (at === 3) {
      assert.deepEqual({...r.without}, {B: "reconsider", C: "supported"});
      assert.equal(r.branches.yes.status, "reconsider");
      assert.equal(r.branches.no.status, "supported");
    }
    if (at === 5) {
      assert.deepEqual(r.retired, ["B", "C"]);
      assert.deepEqual(r.expired, ["D"]);
      assert.equal(r.risk, "unknown");
    }
  }
  const [a, b, c] = observations;
  for (const edits of [{subject: "elsewhere"}, {id: "A"}, {until: 3}, {value: 1}, {at: 1.5},
    {replaces: ["A"]}, {replaces: ["B", "B"]}, {source: " "}, {check: "unknown"}]) {
    await assert.rejects(lib.review(route, [a, b, {...c, ...edits}], 4));
  }
  await assert.rejects(lib.review(route, [a, b, c], Number.MAX_SAFE_INTEGER + 1));
});

test("Python and JavaScript return the same reports", async () => {
  const reports = [];
  for (let at = 0; at <= 5; at++) reports.push(await lib.review(example.route, example.observations, at));
  const sorted = (key, value) => !value || typeof value !== "object" || Array.isArray(value) ? value :
    Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]));
  assert.equal(await digest(bytes(JSON.stringify(reports, sorted))), REPORTS);
});

test("The JavaScript examples in the documentation run", async () => {
  const run = (...args) => execFileSync(process.execPath, args, {cwd: root, encoding: "utf8"});
  for (const name of ["README.md", "API.md"]) {
    const page = await readFile(new URL("../" + name, import.meta.url), "utf8");
    for (const [, code] of page.matchAll(/^```js\n([^]*?)^```$/gm)) {
      const output = run("--input-type=module", "-e", code).trim().split("\n");
      const printed = [...code.matchAll(/^console\.log\(.*\);\s+\/\/ (.+)$/gm)].map(m => m[1]);
      if (printed.length) assert.deepEqual(output, printed);
      else assert.ok(output[0].startsWith("conflict"));
    }
  }
  const steps = run("examples/review.mjs").trim().split("\n").map(line => line.split(" ")[1]);
  assert.deepEqual(steps, ["ask", "supported", "conflict", "reconsider", "ask"]);
});
