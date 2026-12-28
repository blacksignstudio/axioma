// Bundled inline after js/axioma.mjs. Texts enter the document escaped.
const input = JSON.parse(document.getElementById("data").textContent);
const lib = new Axioma(input.graph, input.fields, new Map(Object.entries(input.docs).map(([k, v]) => [k, bytes(v)])), input.decisions);
const view = document.getElementById("view");
const {units, graph} = lib;
const kind = type => graph.units.filter(u => u.kind === type);
const modules = kind("module"), keys = kind("key"), works = kind("work");
const byWork = new Map();
for (const node of kind("node")) {
  if (!byWork.has(node.path)) byWork.set(node.path, []);
  byWork.get(node.path).push(node);
}
for (const nodes of byWork.values()) nodes.sort((a,b)=>a.start-b.start);
const moduleLead = u => u.id==="module/28_power" ? "Who can act, who may refuse, and what survives a transfer of power?" : input.docs[u.path].split("\n")[2];
const pairs = Object.keys(graph.crossings);
const types = input.decisions.routes, routes = Object.keys(types);
const esc = s => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const pad = (n, width = 2) => String(n).padStart(width, "0");
const verse = s => s.trim().replaceAll("**", "").replace(/[ \t]+\n/g,"\n");
const neat = s => verse(s).replace(/\s+/g, " ");
const title = k => units.get(k)?.title || k;
const mod = uid => "module/" + uid.split("/")[1];
const chapterId = uid => uid.split("/").slice(0, 2).join("/");
const slug = uid => uid.split("/")[1];
const tag = id => id.startsWith("silentium/key-") ? input.fields[id + "/entry/key-number"] + " · " + title(id) : title(id);
const heading = (k, h, subtitle = "") => `<div class="eyebrow">${esc(k)}</div><h1>${esc(h)}</h1><p class="intro">${esc(subtitle)}</p>`;
const href = (id, s, cls = "action") => `<a class="${cls}" href="#${encodeURI(id)}">${esc(s)}</a>`;
const card = (id, k, h, p = "") => `<a class="item" href="#${encodeURI(id)}"><span class="num">${esc(k)}</span><h3>${esc(h)} ↗</h3>${p ? "<p>" + esc(p) + "</p>" : ""}</a>`;
const stack = arr => '<div class="cards">' + arr.join("") + '</div>';
const routeTitle = id => types[id].name;
const menu = () => stack(routes.map((id, i) => card(id, "Type " + pad(i + 1), types[id].name, types[id].example)));
const sectionOrder = ["voice", "threshold", "ring-i", ...keys.slice(0,13).map(u => slug(u.id)),
  "transition", "ring-ii", ...keys.slice(13).map(u => slug(u.id)), "closing"].map(s => "silentium/" + s);

function map() {
  const pos = (i, n, r) => {
    const a = i * 2 * Math.PI / n - Math.PI / 2;
    return [245 + Math.cos(a)*r, 211 + Math.sin(a)*r].map(x => x.toFixed(2));
  };
  const lines = [], dots = [];
  for (const id of pairs) {
    const c = graph.crossings[id];
    const a = modules.findIndex(u => u.id === mod(c.node.unit));
    const b = keys.findIndex(u => u.id === chapterId(c.silentium.unit));
    if (b < 0) continue;
    const hot = id === "crossing/bridge-correction-and-version-memory";
    lines.push(`<path class="wire${hot ? " hot" : ""}" data-a="${modules[a].id}" data-b="${keys[b].id}" d="M${pos(a,29,181)} Q245 211 ${pos(b,26,118)}"/>`);
  }
  for (const group of [modules, keys]) group.forEach(({id}, i) => {
    const inner = group === keys, r = inner ? 118 : 181;
    const [x,y] = pos(i, group.length, r);
    dots.push(`<a href="#${id}" aria-label="${esc(tag(id))}"><title>${esc(tag(id))}</title><circle cx="${x}" cy="${y}" r="9" fill="transparent"/><circle class="marker ${inner ? "inner" : ""}" cx="${x}" cy="${y}" r="${inner ? 4.5 : 5.2}"/></a>`);
  });
  return `<div class="diagram"><div class="row"><span class="eyebrow">Modules and Keys</span><span class="eyebrow">109 links</span></div>
  <svg id="map" viewBox="0 0 490 423" role="group" aria-label="29 modules on the outer circle and 26 Keys inside">
  ${[93,118,149,181,198].map(r=>`<circle class="hair" cx="245" cy="211" r="${r}"/>`).join("")}
  ${lines.join("")}${dots.join("")}
  <circle cx="245" cy="211" r="76" fill="var(--paper)" stroke="var(--line)" stroke-width=".8"/>
  <text class="big" x="245" y="214" text-anchor="middle">29  ·  26</text><text x="245" y="239" text-anchor="middle">MODULES / KEYS</text></svg>
  <div class="row"><span class="eyebrow">Highlighted · Pair 004</span>${href("crossing/bridge-correction-and-version-memory", "Open the pair ↗", "")}</div></div>`;
}

const snippets = [
  ["Python", `import json
from pathlib import Path
from axioma import Axioma

axioma = Axioma()
request = json.loads(Path("examples/review.json").read_bytes())
report = axioma.review(**request)
print(report["status"])   # conflict
print(report["without"])  # {'B': 'reconsider', 'C': 'supported'}`],
  ["JavaScript", `import {readFile} from "node:fs/promises";
import {openAxioma} from "./js/node.mjs";

const axioma = await openAxioma();
const {route, observations, at} = JSON.parse(await readFile("examples/review.json", "utf8"));
const report = await axioma.review(route, observations, at);
console.log(report.status, report.question);`],
  ["Command line", `python axioma-25.0.1.zip types
python axioma-25.0.1.zip context "Two reports give different numbers. Which one should we rely on?"
python axioma-25.0.1.zip review --example --at 3`],
  ["MCP client", JSON.stringify({mcpServers:{axioma:{command:"python",args:["-B","/path/to/axioma-25.0.1.zip","mcp"]}}},null,2)]
];
function codePage() {
  return `<article class="reading">${heading("Code","Use it in your application",
    "All four samples use the same record of a service handover. Run the Python and JavaScript samples from the unpacked ZIP.")}
    ${snippets.map(([name,code])=>`<aside><div class="eyebrow">${name}</div><pre>${esc(code)}</pre></aside>`).join("")}
    <aside class="row">${href("review","See the example step by step →","button")}${href("about","Code and license ↗")}</aside></article>`;
}
function home() {
  return `<div class="hero"><div class="cover">
    <p class="version">Version 25.0.1</p>
    <h1>AXIOMA</h1>
    <p class="opening">Know which decisions still hold.</p>
    <div class="cta">${href("review","Open the example","button")}${href("ask","Check your decision")}</div>
    </div></div>`;
}
function readingRoom() {
  return `<div class="study"><section>
    <span class="eyebrow">Graph</span>
    <h1>Library</h1>
    <p class="intro">The outer ring holds 29 modules, the inner ring 26 Keys. Every line links two passages. Select a point to open its texts.</p>
    <div class="cta">${href("modules","See the modules","button")}${href("keys","See the Keys")}</div>
    </section>${map()}</div>
  <div class="facts">${[["modules",438,"texts"],["keys",26,"Keys"],["pairs",115,"linked pairs"],["routes",8,"decision types"]].map(([id,n,t])=>`<a href="#${id}"><strong>${n}</strong> ${t}</a>`).join("")}</div>
  <span class="eyebrow">Decision types</span>${menu()}`;
}

function receipt(q) {
  return `<details class="receipt"><summary>Source and SHA-256</summary>
  <div class="num">UTF-8 bytes [${q.start}, ${q.end}) · SHA-256</div>
  <textarea readonly aria-label="Exact JSON receipt" spellcheck="false">${esc(JSON.stringify(q,null,2))}</textarea></details>`;
}

function label(id) {
  const c = graph.crossings[id];
  return title(mod(c.node.unit)) + " × " + tag(chapterId(c.silentium.unit));
}
function pairCards(ids) {
  return stack(ids.map(k => card(k, "Pair " + pad(pairs.indexOf(k)+1,3), label(k), units.get(k).reflection)));
}
function panel(q, id) {
  return `<div class="panel"><div class="eyebrow">${esc(id)}</div><blockquote>${esc(verse(q.text))}</blockquote>
  ${href(q.unit, "Open the full text →")}${receipt(q)}</div>`;
}
function paired(c, full=false) {
  const section=chapterId(c.silentium.unit);
  const number=input.fields[section+"/entry/key-number"];
  const first=title(mod(c.node.unit));
  const second=full&&number?"Key "+number:tag(section);
  return `<div class="split">${panel(c.node,first)}${panel(c.silentium,second)}</div>
    <p class="reflection">${esc(c.reflection)}</p>`;
}

function prose(text) {
  const body = text.replace(/^<a name="[a-z0-9-]+"><\/a>\n\n/gm,"").replace(/^- \[.*\]\(#.*\)\s*$/gm,"");
  return body.trim().replace(/^(#{2,4} .+)$/gm,"\n\n$1\n\n").split(/\n\s*\n/).map(piece => {
    if (piece.trim() === "---") return "<hr>";
    if (!piece.trim()) return "";
    const v = esc(piece.trim()).replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>").replace(/\*([^*]+)\*/g,"<em>$1</em>").replace(/^&gt; ?/gm,"");
    if (v.startsWith("#### ")) return "<h3>" + v.slice(5) + "</h3>";
    if (v.startsWith("### ")) return "<h2>" + v.slice(4) + "</h2>";
    if (v.startsWith("## ")) return "<h2>" + v.slice(3) + "</h2>";
    return "<p>" + v + "</p>";
  }).join("");
}
function pager(ids, id) {
  const n = ids.indexOf(id);
  return `<div class="pager">${n > 0 ? href(ids[n-1],"← Previous") : ""} ${n >= 0 && n < ids.length - 1 ? href(ids[n+1],"Next →") : ""}</div>`;
}
function chapter(id) {
  const raw = input.guides[id + ".md"].split("## Linked texts")[0].split("\n---\n")[0];
  const body = raw.split("\n").slice(4).join("\n");
  const ids = pairs.filter(k => chapterId(graph.crossings[k].silentium.unit) === id);
  return `<article class="reading">${href("keys","← 26 Keys")}<h1>${esc(raw.split("\n")[0].slice(2))}</h1>
  <div class="prose">${prose(body)}</div>${pager(sectionOrder,id)}${ids.length ? "<h2>Linked texts</h2>"+pairCards(ids) : ""}</article>`;
}
async function source(id) {
  const q = await lib.quote(id);
  const a = id.startsWith("node/"), parent = a ? "work/" + id.split("#")[0].slice(5) : chapterId(id);
  const links = pairs.filter(k => Object.values(graph.crossings[k]).some(s => s.unit === id));
  const top = a && units.has(parent) ? parent : a ? mod(id) : parent;
  const target = units.get(id).outlineFor;
  if (target) return `<article class="reading">${href(top,"← " + tag(top))}<h1>${esc(title(id))}</h1>
    ${href(target,"Read " + title(target) + " →","button")}${receipt(q)}</article>`;
  if (a && top.startsWith("module/")) return (await screen(top))+receipt(q);
  const name = a ? title(id) : tag(parent) + " · " + id.split("/").slice(2).join(" / ");
  return `<article class="reading">${href(top,"← " + tag(top))}<h1>${esc(name)}</h1>
    <div class="prose">${prose(q.text.replace(/^#+ .*\n/,""))}</div>${receipt(q)}${a?connections([units.get(id)]):""}${pairCards(links)}</article>`;
}
const internal = edge => /^(?:curated_reading:|semantic_review:|curated_link$)/.test(edge.relation);
function connections(nodes) {
  const links = nodes.flatMap(n=>(lib.outgoing.get(n.id) || []).filter(internal).map(edge=>{
    const relation=edge.relation.split(":").at(-1).replaceAll("_"," ");
    const dest=title(mod(edge.unit))+" · "+title(edge.unit);
    return `<div class="connection">${href(n.id,n.title)}<span class="num">${esc(relation)}</span>${href(edge.unit,dest+" ↗")}</div>`;
  }));
  return links.length ? `<details class="connections"><summary>Links to other texts · ${links.length}</summary>${links.join("")}</details>` : "";
}
function work(id) {
  const u = units.get(id);
  const siblings = works.filter(w => mod(w.id) === mod(id)).map(w => w.id);
  const links = pairs.filter(k => units.get(graph.crossings[k].node.unit).path === u.path);
  const body = workText(u.path);
  const sections = byWork.get(u.path).filter(n=>!n.outlineFor && decode(lib.text(n.id)).startsWith("### "));
  const contents = sections.length ? `<details class="contents"><summary>Contents · ${sections.length} sections</summary>
    ${sections.map(n=>href(n.id,n.title)).join("")}</details>` : "";
  return `<article class="reading">${href(mod(id),"← " + title(mod(id)))}<h1>${esc(title(id))}</h1>
  ${contents}${connections(byWork.get(u.path))}<div class="prose">${prose(body)}</div>
  ${pager(siblings,id)}${pairCards(links)}</article>`;
}
function workText(path) {
  // Offsets are bytes. Strip just the duplicate outline from the reading view.
  const raw=bytes(input.docs[path]), chunks=[];
  let start=0;
  for (const n of byWork.get(path)) if (n.outlineFor) {
    chunks.push(decode(raw.subarray(start,n.start)));
    start=n.end;
  }
  chunks.push(decode(raw.subarray(start)));
  return chunks.join("").replace(/^# .*\n/,"");
}
async function screen(id) {
  if (id === "home") return home();
  if (id === "library") return readingRoom();
  if (id === "ask") return inquiryPage();
  if (id === "review" || (id.startsWith("review/") && routes.includes("route/"+id.slice(7)))) return reviewPage(id);
  if (id === "code") return codePage();
  if (id === "routes") return heading("Decision types","What you can check","Every type has two checks, one for the basis and one for the risk.")+menu();
  if (id === "modules") return heading("Library","29 modules","Choose a module to see its texts.") +
    stack(modules.map(u=>card(u.id, "Module " + slug(u.id).slice(0,2),u.title,moduleLead(u))));
  if (id === "keys") return heading("Library","26 Keys","Every Key has the same structure: two Songs, a reflection, an action and a Shadow.") +
    stack(sectionOrder.map(k=>card(k,k.includes("key-") ? "Key " + input.fields[k+"/entry/key-number"] : "Passage",
      title(k),input.fields[k+"/entry/words"] || "")));
  if (id === "pairs") return heading("Library","115 linked pairs","Each pair links a passage from a module with a passage from the Keys. Open a pair to see both texts and their hashes.") + pairCards(pairs);
  if (id === "about") return heading("About","Code and license",
      "AXIOMA 25.0.1 checks decisions against dated evidence. It comes with a graph of 438 texts and 26 Keys.") +
    `<article class="live"><p>The code is under the MIT License. The texts and data are under CC0 1.0. This page works offline and makes no network requests. Every quotation carries its address, byte range and SHA-256.</p>
    <aside><div class="eyebrow">Check the files from the unpacked ZIP</div><pre>python -m axioma audit\npython -m unittest discover -s tests\nnode --test tests/axioma.test.mjs</pre></aside></article>` +
    Object.entries(input.licenses).map(([k,v])=>`<details><summary>${esc(k)}</summary><pre>${esc(v)}</pre></details>`).join("");
  if (id === "search" || id.startsWith("search/")) {
    const query = id.slice(7).trim();
    let html = heading("Search","Find a passage","Search English words in all texts. Results are ranked by word frequency.") +
      `<form id="lookup"><input aria-label="English query" name="q" maxlength="500" required value="${esc(query)}" placeholder="change a rule"><button>Search</button></form>
      <div class="pager">${href("search/change a rule","change a rule")}${href("search/permission","permission")}${href("search/source of evidence","source of evidence")}</div>`;
    if (!query) return html;
    if (query.length > 500 || !terms(query).length) return html + "<p>Use 1–500 characters with English words.</p>";
    const matches = lib.search(query, 10);
    if (!matches.length) return html + "<p>No matching passage. Try another word.</p>";
    const related = lib.search(query, 4, "crossings");
    if (related.length) html += "<h2>Linked pairs</h2>" + pairCards(related.map(h=>h.id));
    return html + "<h2>Passages</h2>" + stack(matches.map(({id:k}) => card(k,k.startsWith("node/") ?
      title(mod(k)) : "Keys", k.startsWith("node/") ? title(k) : tag(chapterId(k)),
      neat(decode(lib.text(k)).replace(/^#+ .*\n/,"")).slice(0,165))));
  }
  const u = units.get(id);
  if (u?.kind === "route") {
    const route = await lib.route(id), type = types[id];
    const row = (name,text) => `<div class="line"><span class="num">${name}</span><div>${esc(text)}</div></div>`;
    return heading("Decision type " + pad(routes.indexOf(id)+1) + " / 08", type.name, type.example) +
      `<div class="cta">${href("review/"+slug(id),"Review this decision →","button")}${href("ask","Ask another question")}</div>` +
      `<aside>${row("Basis",type.basis)}${row("Risk",type.risk)}${row("If supported",type.advice.supported)}${row("If reconsider",type.advice.reconsider)}</aside>` +
      `<h2>Passages behind this type</h2>` +
      route.steps.map(c=>`<details class="proof"><summary>Pair ${pad(pairs.indexOf(c.id)+1,3)} · ${esc(label(c.id))}</summary>${paired(c)}${href(c.id,"Open the pair ↗")}</details>`).join("") +
      pager(routes,id);
  }
  if (u?.kind === "crossing") {
    const c = await lib.crossing(id);
    let html = heading("Pair " + pad(pairs.indexOf(id)+1,3),
      title(chapterId(c.silentium.unit))) + paired(c,true);
    if (c.shadow) html += `<aside><div class="eyebrow">Shadow · ${esc(input.fields[c.shadow+"/heading"])}</div><p>${esc(input.fields[c.shadow+"/words"].split("\n")[0])}</p>${href(chapterId(c.shadow),"Open the Key →")}</aside>`;
    if (c.shadow) {
      const path = lib.trace(c.node.unit,c.shadow);
      if (path.found) html += '<details><summary>Path in the graph · ' + path.steps.length +
        ' steps</summary><pre>' + esc([c.node.unit,...path.steps.map(s=>"  → "+s.relation+"\n"+s.target)].join("\n")) +
        '</pre></details>';
    }
    return html + pager(pairs,id);
  }
  if (u?.kind === "module") {
    const siblings = works.filter(w => mod(w.id) === id);
    return heading("Module " + slug(id).slice(0,2),u.title,moduleLead(u)) +
      connections(byWork.get(u.path)) +
      stack(siblings.map(w => card(w.id,"Text " + w.id.split("/")[2].slice(0,2),w.title))) +
      "<h2>Linked Keys</h2>" + pairCards(pairs.filter(k=>mod(graph.crossings[k].node.unit) === id));
  }
  if (u?.kind === "work") return work(id);
  if (sectionOrder.includes(id)) return chapter(id);
  if (u?.sha256) return source(id);
  return href("home","Unknown address. Go to the start page.");
}
let serial = 0;
async function draw() {
  const current = ++serial;
  try {
    const id = decodeURIComponent(location.hash.slice(1)) || "home";
    const html = await screen(id);
    if (serial !== current) return;
    view.innerHTML = html;
    document.body.classList.toggle("front", id==="home");
    if (id === "library") bindMap();
    queueField();
    if (id === "ask") bindInquiry();
    if (view.querySelector("#review")) bindReview(id);
    document.title = (id==="home" ? "" : (view.querySelector("h1")?.innerText || "") + " · ") + "AXIOMA 25.0.1";
    document.querySelectorAll("nav a").forEach(a => {
      if (a.hash.slice(1) === id.split("/")[0]) a.setAttribute("aria-current","page");
      else a.removeAttribute("aria-current");
    });
    view.focus({preventScroll:true});
    window.scrollTo(0,0);
    document.getElementById("lookup")?.addEventListener("submit", e => {
      e.preventDefault();
      location.hash = "search/" + encodeURIComponent(new FormData(e.target).get("q").trim());
    });
  } catch (e) {
    if (serial === current) view.textContent = "Unable to open this page. " + e.message;
  }
}
window.addEventListener("hashchange",draw);
draw();
