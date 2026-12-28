// AXIOMA 25.0.1. One implementation for browsers and Node.js. Ranges count UTF-8 bytes.
export const version = "25.0.1";
export const base = "https://raw.githubusercontent.com/blacksignstudio/axioma/v" + version + "/";
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", {fatal: true});
export const bytes = s => encoder.encode(s);
export const decode = b => decoder.decode(b);
const terms = s => s.replace(/[A-Z]/g, c => c.toLowerCase()).match(/[a-z0-9]+/g) || [];
export function check(value, label) {
  if (!value) throw new RangeError("Invalid data or request: " + label);
}
export async function digest(data) {
  const view = await globalThis.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(view), v => v.toString(16).padStart(2, "0")).join("");
}

// The decision types are declared in decisions.json. Query text never becomes a pattern.
const patterns = new Map();
function occurrence(group, text) {
  if (!patterns.has(group)) {
    const source = group.toLowerCase().replaceAll("'", " ").split("|").map(phrase =>
      phrase.split(/\s+/).map(word => {
        check(/^[a-z0-9]+\*?$/.test(word), "cue format");
        return word.endsWith("*") ? word.slice(0,-1)+"[a-z0-9]*" : word;
      }).join(" ")).join("|");
    patterns.set(group,new RegExp("\\b(?:"+source+")\\b"));
  }
  return patterns.get(group).exec(text);
}
const match = (group,text) => occurrence(group,text)?.[0] || "";
function anchor(lib, route) {
  const spec = lib.decisions.routes[route];
  return lib.graph.routes[route].find(id => lib.units.get(id).key === spec.key);
}
function rank(lib,query) {
  check(typeof query==="string" && Array.from(query).length>=1 && Array.from(query).length<=500,"query length");
  const words = terms(query), normal = words.filter(t=>!["actually","really"].includes(t)).join(" "), rules = lib.decisions;
  check(normal || /\p{L}/u.test(query),"use a question or phrase");
  if (match(rules.facts,normal) || !normal) return ["abstain","outside_scope",[],[],null];
  const stop = new Set(rules.stop.split(" "));
  const content = [...new Set(normal.split(" ").filter(w=>w.length>=4 && !stop.has(w)))];
  const candidates = [], contrasts = new Set();
  for (const [route,spec] of Object.entries(rules.routes)) {
    const matchGroups = groups => groups.map(g=>match(g,normal)).filter(Boolean);
    const signals = matchGroups(spec.signals), facets = matchGroups(spec.facets);
    const pattern = matchGroups(spec.pattern), joint = new Set(pattern).size===2;
    const contrast = [];
    if (spec.contrast) {
      const [role,gate] = spec.contrast;
      const first = occurrence(role,normal) || (route==="route/delegation-and-continuation" &&
        /\bhand(?:s|ed|ing)?(?: [a-z0-9]+){1,4} (?:over|off)\b/.exec(normal));
      if (first) {
        const other = match(gate,normal.slice(0, first.index)+" / "+normal.slice(first.index+first[0].length));
        if (other) { contrast.push(first[0],other); contrasts.add(route); }
      }
    }
    const paired = contrast.length===2;
    const cues = [...new Set([...signals,...facets,...(joint ? pattern : []),...(paired ? contrast : [])])];
    if (!signals.length && !joint && !paired && new Set(facets).size < 2) continue;
    const origin = terms(lib.units.get(route.replace("route/","case/")).title);
    const overlap = content.filter(t=>origin.includes(t)).length;
    const score = (signals.length || joint || paired ? 7 : 4) + Math.min(2,cues.length-1) + Math.min(1,overlap) + 2*joint + 8*paired;
    candidates.push({route,name:spec.name,focus:spec.focus,note:spec.note,score,cues});
  }
  candidates.sort((a,b)=> b.score-a.score || (a.route<b.route ? -1 : a.route>b.route ? 1 : 0));
  const options = candidates.slice(0,2);
  const lexical = lib.search(query,20,"crossings");
  const exact = lexical.filter(h=>{
    const parts = Object.values(lib.graph.crossings[h.id]);
    const spans = parts.map(s=>terms(decode(lib.text(s.unit).subarray(s.start,s.end))));
    return (options.length ? [spans.flat()] : spans).some(words=>{
      const set = new Set(words);
      const n = content.filter(t=>set.has(t)).length;
      return n >= 2 && 2*n >= content.length;
    });
  });
  const question=query.includes("?") || rules.interrogatives.split(" ").includes(normal.split(" ")[0]);
  if (!options.length) return exact.length && !question ? ["abstain","passage_overlap",[],exact,null] :
    ["abstain","insufficient_support",[],[],null];
  const leader=options[0], split=options.length===2 && (leader.score-options[1].score<=1 ||
    (options[1].score>=7 && leader.score-options[1].score<=4));
  function best({route}) {
    const steps=lib.graph.routes[route], spec=rules.routes[route];
    const companion=steps.find(k=>lib.units.get(k).key === spec.companion);
    const preferred=!contrasts.has(route) && match(spec.highlight,normal) ? companion : anchor(lib,route);
    return [exact.find(h=>steps.includes(h.id))?.id || preferred,companion];
  }
  const [front,companion] = best(leader), chosen = [front];
  if (split) {
    const [alt] = best(options[1]);
    chosen.push(alt !== front ? alt : anchor(lib,options[1].route));
  }
  chosen.push(anchor(lib,leader.route),companion);
  const steps=lib.graph.routes[leader.route];
  for (const h of lexical) if (steps.includes(h.id)) chosen.push(h.id);
  const ids = [...new Set([...chosen,...steps])];
  const passages = ids.map(id=>({id,score:lexical.find(h=>h.id===id)?.score || 0}));
  if (split) return ["clarify","two_types",options,passages,
    "What do you need to settle first, "+leader.focus+" or "+options[1].focus+"?"];
  return ["match","type_signals",options,passages,rules.routes[leader.route].question];
}
function decide(basis,risk) {
  if ([basis,risk].includes("conflict")) return "conflict";
  if (risk==="yes") return "reconsider";
  if (basis==="no") return "unsupported";
  return [basis,risk].includes("unknown") ? "ask" : "supported";
}
function evaluate(decisions,route,observations,at) {
  check(typeof route==="string" && Object.hasOwn(decisions.routes,route),"route");
  const spec=decisions.routes[route], tick=n=>Number.isSafeInteger(n) && n>=0;
  check(tick(at) && Array.isArray(observations) && observations.length<=128,"history or time");
  const known=new Map(), required=["id","subject","route","check","value","source","at"];
  let subject=null;
  for (const row of observations) {
    check(row && typeof row==="object" && required.every(k=>Object.hasOwn(row,k)) &&
      Object.keys(row).every(k=>[...required,"until","replaces"].includes(k)), "record fields");
    const id=row.id;
    check(typeof row.subject==="string" && row.subject.trim() && Array.from(row.subject).length<=120 &&
      (subject===null || subject===row.subject),"one subject per review");
    subject=row.subject;
    check(typeof id==="string" && /^[A-Za-z0-9_.-]{1,64}$/.test(id) && !known.has(id),"unique ID");
    check(row.route===route && ["basis","risk"].includes(row.check) && typeof row.value==="boolean","scope or value");
    check(typeof row.source==="string" && row.source.trim() && Array.from(row.source).length<=500,"source");
    check(tick(row.at) && (!Object.hasOwn(row,"until") || (tick(row.until) && row.until>row.at)),"interval");
    const changed=Object.hasOwn(row,"replaces") ? row.replaces : [];
    check(Array.isArray(changed) && changed.every(k=>known.has(k) && known.get(k).check===row.check &&
      known.get(k).at<=row.at) && new Set(changed).size===changed.length,"revision chain");
    known.set(id,row);
  }
  // Sort the entries at this step. A skipped entry replaces nothing.
  function replay(skip) {
    const past=[...known].filter(([k,row])=>row.at<=at && k!==skip);
    const retired=new Set(past.flatMap(([,row])=>row.replaces ?? []));
    const active={basis:[],risk:[]}, expired=[];
    for (const [k,row] of past) if (!retired.has(k)) {
      if (row.until!==undefined && at>=row.until) expired.push(k);
      else active[row.check].push(row);
    }
    return {active,retired,expired};
  }
  const {active,retired,expired}=replay(), future=[...known].filter(([,row])=>row.at>at).map(([k])=>k);
  function verdict(rows) {
    const values=new Set(rows.map(r=>r.value));
    if (values.size===2) return "conflict";
    return !values.size ? "unknown" : values.has(true) ? "yes" : "no";
  }
  const basis=verdict(active.basis),risk=verdict(active.risk);
  const status=decide(basis,risk);
  let pending=null,advice;
  if (status==="conflict") {
    pending=risk==="conflict" ? "risk" : "basis";
    advice="Keep both entries. Get an independent check before you rely on either one.";
  } else if (status==="reconsider") {
    advice=spec.advice.reconsider;
  } else if (status==="unsupported") {
    advice="The evidence does not support this decision. Revise it or find new evidence.";
  } else if (status==="ask") {
    advice="Answer the open question before you rely on this decision.";
    pending=basis==="unknown" ? "basis" : "risk";
  } else {
    advice=spec.advice.supported;
  }
  const question=pending ? spec[pending] : null, branches={}, without=Object.create(null);
  if (pending) for (const answer of ["yes","no"]) {
    const [b,r] = pending==="basis" ? [answer,risk] : [basis,answer];
    branches[answer]={status:decide(b,r),basis:b,risk:r};
  }
  for (const [k,row] of known) if (row.at<=at) {
    const rest=replay(k).active, changed=decide(verdict(rest.basis),verdict(rest.risk));
    if (changed!==status) without[k]=changed;
  }
  return {route,subject,at,status,basis,risk,question,pending,branches,without,advice,authorized:false,active,retired:[...retired].sort(),expired,future};
}

export class Axioma {
  constructor(graph, fields, sources, decisions) {
    check(graph.version === version && graph.schema === "axioma.graph.v1", "version");
    check(decisions?.schema === "axioma.decisions.v1", "decision types");
    this.decisions = decisions;
    this.graph = graph;
    this.fields = fields;
    this.sources = sources;
    this.units = new Map(graph.units.map(u => [u.id, u]));
    check(this.units.size === graph.units.length, "duplicate ID");
    this.outgoing = new Map();
    this.incoming = new Map();
    this.indexes = new Map();
    const add = (m, id, relation, unit) => {
      if (!m.has(id)) m.set(id, []);
      m.get(id).push({relation, unit});
    };
    for (const [a, r, b] of graph.edges) {
      const src = graph.units[a].id, dst = graph.units[b].id;
      add(this.outgoing, src, r, dst);
      add(this.incoming, dst, r, src);
    }
  }

  text(uid) {
    const u = this.units.get(uid);
    check(u?.sha256, "choose a text unit");
    if (u.path === "silentium.json") {
      check(typeof this.fields[uid] === "string", uid);
      return bytes(this.fields[uid]);
    }
    const file = this.sources.get(u.path);
    check(u.start >= 0 && u.end > u.start && u.end <= file.length, uid);
    return file.subarray(u.start, u.end);
  }

  async quote(unit, start = 0, end = undefined) {
    const data = this.text(unit), u = this.units.get(unit);
    if (end === undefined) end = data.length;
    check(Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
      start >= 0 && end > start && end <= data.length, "byte span");
    check(await digest(data) === u.sha256, unit);
    const raw = data.subarray(start, end);
    return {version, unit, start, end, text: decode(raw), sha256: await digest(raw), url: base + u.path};
  }

  async verify(q) {
    try {
      const exact = await this.quote(q.unit, q.start, q.end);
      return Object.keys(q).length === Object.keys(exact).length &&
        Object.keys(exact).every(k => Object.hasOwn(q, k) && q[k] === exact[k]);
    } catch { return false; }
  }

  async span(s) {
    const q = await this.quote(s.unit, s.start, s.end);
    check(q.sha256 === s.span_sha256, s.unit);
    return q;
  }

  async crossing(id) {
    check(this.units.get(id)?.kind === "crossing", id);
    const s = this.graph.crossings[id], key = this.units.get(id).key;
    return {id, node: await this.span(s.node), silentium: await this.span(s.silentium),
      reflection:this.units.get(id).reflection,
      shadow: key ? this.graph.pairs[key][2] : null};
  }

  async route(id) {
    check(this.units.get(id)?.kind === "route", id);
    const {name, example, basis, risk} = this.decisions.routes[id];
    return {id, name, example, checks: {basis, risk},
      steps: await Promise.all(this.graph.routes[id].map(c => this.crossing(c)))};
  }

  neighbors(uid, {relation = null, reverse = false, offset = 0, limit = 20} = {}) {
    check(this.units.has(uid) && Number.isSafeInteger(offset) && offset >= 0 &&
      Number.isSafeInteger(limit) && limit >= 1 && limit <= 100 && typeof reverse === "boolean", "neighbors");
    const rows = (reverse ? this.incoming : this.outgoing).get(uid) || [];
    const all = rows.filter(e => relation === null || e.relation === relation);
    return {total: all.length, items: all.slice(offset, offset + limit)};
  }

  trace(source, target, depth = 4, mode = "witness") {
    check(this.units.has(source) && this.units.has(target), "source or target");
    check(Number.isSafeInteger(depth) && depth >= 0 && depth <= 8 && ["witness","all"].includes(mode), "trace settings");
    const witness = new Set(["cross_from_node","cross_silentium","cross_from_silentium","cross_node",
      "text_key","key_text","song_shadow","shadow_song","text_section","section_text"]);
    const queue = [[source,0]], previous = new Map([[source,null]]);
    for (let i=0; i<queue.length; i++) {
      const [current, distance] = queue[i];
      if (current === target) {
        const steps = [];
        for (let at=target; at !== source; at=previous.get(at).source) steps.push(previous.get(at));
        return {found:true, steps:steps.reverse()};
      }
      if (distance === depth) continue;
      for (const {relation,unit} of this.outgoing.get(current) || []) {
        if (previous.has(unit) || (mode === "witness" && !witness.has(relation))) continue;
        previous.set(unit,{source:current, relation, target:unit});
        queue.push([unit, distance+1]);
      }
    }
    return {found:false, steps:[]};
  }

  *documents(scope) {
    if (scope === "crossings") {
      const part = s => decode(this.text(s.unit).subarray(s.start, s.end));
      for (const [uid, pair] of Object.entries(this.graph.crossings))
        yield [uid, part(pair.node) + "\n" + part(pair.silentium)];
      return;
    }
    for (const [uid, u] of this.units) {
      if (!u.sha256) continue;
      if (u.outlineFor || u.path.endsWith("/README.md")) continue;
      if (u.kind !== "node" && u.kind !== "song" && !/\/(words|transition|heading)$/.test(uid)) continue;
      const s = decode(this.text(uid));
      if (s.startsWith("# ") && s.includes("\n### ")) continue;
      yield [uid, s];
    }
  }

  search(query, limit = 5, scope = "text") {
    check(typeof query === "string" && Array.from(query).length <= 500 && terms(query).length &&
      ["text", "crossings"].includes(scope) && Number.isSafeInteger(limit) && limit > 0 && limit <= 20, "query");
    if (!this.indexes.has(scope)) {
      const postings = new Map(), lengths = new Map();
      let total = 0;
      for (const [id, text] of this.documents(scope)) {
        const words = terms(text), counts = new Map();
        lengths.set(id, words.length);
        total += words.length;
        for (const t of words) counts.set(t, (counts.get(t) || 0) + 1);
        for (const [t, f] of counts) {
          if (!postings.has(t)) postings.set(t, []);
          postings.get(t).push([id, f]);
        }
      }
      this.indexes.set(scope, {postings, lengths, avg: total / lengths.size});
    }
    const {postings, lengths, avg} = this.indexes.get(scope), scores = new Map();
    for (const t of [...new Set(terms(query))].sort()) {
      const hits = postings.get(t) || [], weight = Math.log((lengths.size + 1) / (hits.length + 0.5));
      for (const [id, f] of hits) {
        const value = weight * 2.2 * f / (f + 1.2 * (0.25 + 0.75 * lengths.get(id) / avg));
        scores.set(id, (scores.get(id) || 0) + value);
      }
    }
    return [...scores].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0))
      .slice(0, limit).map(([id, score]) => ({id, score: +score.toFixed(6)}));
  }

  async context(query, limit = 2) {
    check(Number.isSafeInteger(limit) && limit > 0 && limit <= 5, "context limit");
    const [status,reason,options,hits,question] = rank(this,query);
    const passages = [];
    for (const hit of hits.slice(0,limit)) {
      const c = await this.crossing(hit.id);
      passages.push({...hit, ...c, caution: c.shadow ? await this.quote(c.shadow + "/words") : null});
    }
    return {version, query, status,reason,options,question,authorized:false,passages,
      use: "Check the sources before you act. A match is not a permission."};
  }

  async review(route,observations,at) {
    const result = evaluate(this.decisions,route,observations,at);
    const {basis,risk} = this.decisions.routes[route], witness = await this.crossing(anchor(this,route));
    return {version,...result,checks:{basis,risk},witness,caution:await this.quote(witness.shadow+"/words")};
  }
}
