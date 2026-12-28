// Matching and review screens. Questions and records live only in this page.
const prompts = [
  ["Handover", "The service has a new owner. Can they release it without my approval?"],
  ["Two types", "Should we settle our disagreement or verify the evidence first?"],
  ["No match", "What is the exchange rate today?"]
];
let lastInquiry = "";
const notebooks = new Map();
const reportNames = {ask:"More information needed", supported:"Supported", unsupported:"Not supported",
  reconsider:"Reconsider", conflict:"Conflicting evidence"};
const checkNames = {basis:"Basis", risk:"Risk"};
const findings = [
  null,
  "The deploy log shows that the new owner approved one release alone. It does not say what the next releases will need.",
  "The engineering manager confirms that the new owner approves every release. Nothing in the record contradicts it.",
  "The CI log shows that release 2 waited for the former owner. That contradicts the manager. The release policy should settle it.",
  "The policy requires the former owner’s approval until the change freeze ends. It replaces both earlier entries.",
  "The change freeze is over and the policy entry has expired. The replaced entries stay in the record but do not count. Check the current policy."
];

function bindMap() {
  const box = view.querySelector("#map");
  const wires = [...box.querySelectorAll(".wire")], hint = view.querySelector(".diagram .row .eyebrow");
  const illuminate = link => {
    const id = link?.getAttribute("href").slice(1);
    let count = 0;
    for (const w of wires) {
      const match = id && (w.dataset.a === id || w.dataset.b === id);
      w.classList.toggle("lit", Boolean(match));
      w.classList.toggle("faint", Boolean(id && !match));
      if (match) count++;
    }
    hint.textContent = id ? tag(id)+" · "+count : "Modules and Keys";
  };
  for (const a of box.querySelectorAll("a")) {
    for (const event of ["pointerenter","focus"]) a.addEventListener(event,()=>illuminate(a));
    for (const event of ["pointerleave","blur"]) a.addEventListener(event,()=>illuminate(null));
  }
}

function inquiryPage() {
  return `<div class="desk">${heading("Ask", "Describe your decision",
    "Write it as a question in English. AXIOMA matches it to one of eight decision types and shows the two checks for it.")}
    <form id="inquiry" autocomplete="off">
      <textarea name="question" rows="1" spellcheck="false" aria-label="Your question" maxlength="500" required
        placeholder="${esc(prompts[0][1])}">${esc(lastInquiry)}</textarea>
      <button>Find the type →</button>
    </form>
    <div class="choice prompts"><span class="num">Try</span>${prompts.map(([text],i)=>`<button data-prompt="${i}">${text}</button>`).join("")}</div>
    <div id="reply" aria-live="polite"></div>
    <aside class="row">${href("routes","See all eight types ↗")}${href("search","Search the texts ↗")}${href("review","Open the example ↗")}</aside>
  </div>`;
}

function inquiryResult(x) {
  const banner = `<span class="num" data-status="${x.status}">${({abstain:"No match",match:"Match",clarify:"Two types fit"})[x.status]}</span>`;
  const manual = `<div class="choices">${routes.map(k=>href(k,routeTitle(k))).join("")}</div>`;
  const sources = x.passages.map(c=>`<details class="proof"><summary>Pair ${pad(pairs.indexOf(c.id)+1,3)} · ${esc(label(c.id))}</summary>
    ${paired(c)}${href(c.id,"Open the pair ↗")}</details>`).join("");
  if (x.status==="abstain") return `<div class="outcome">${banner}<h2>Choose a type</h2>
    <p>${sources ? "These words occur in the library. They do not identify a decision type." :
      "Try a different question in English or pick a decision type below."}</p>${manual}
    ${sources ? '<p class="dim">Related passages</p>'+sources : ""}</div>`;
  const n = x.status==="clarify" ? 2 : 1;
  const choices = x.options.slice(0,n).map(o=>`<article class="proposal">
    <span class="num">Type ${pad(routes.indexOf(o.route)+1)}</span><h3>${esc(o.name)}</h3>
    <p>${esc(o.note)}</p><p class="dim">Matched words · ${o.cues.map(esc).join(" / ")}</p>
    <div class="cta">${href("review/"+slug(o.route),"Review this decision →","button")}${href(o.route,"See the type ↗")}</div>
  </article>`);
  return `${banner}<h2>${x.status==="clarify"?"Which one do you mean?":esc(x.question || "Found in the texts")}</h2>
    <div class="proposals">${choices.join("")}</div>
    <details><summary>Choose another type</summary>${manual}</details>
    <p class="dim">${n===2 ? "Passages behind these types" : "Passages behind this type"}</p>
    ${sources}`;
}
function bindInquiry() {
  const form = view.querySelector("#inquiry"), field = form.elements.question, reply = view.querySelector("#reply");
  let ticket = 0;
  function fit() {
    field.style.height="auto";
    field.style.height=(field.scrollHeight+2)+"px";
  }
  field.addEventListener("keydown",event=>{
    if (event.key==="Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  let previousWidth=0;
  new ResizeObserver(([entry])=>{
    if (previousWidth!==entry.contentRect.width) { previousWidth=entry.contentRect.width; fit(); }
  }).observe(field);
  document.fonts.ready.then(fit);
  async function submit() {
    fit();
    const current = ++ticket;
    lastInquiry = field.value.trim();
    try {
      const result = await lib.context(lastInquiry);
      if (current===ticket) reply.innerHTML = inquiryResult(result);
    } catch (e) {
      if (current===ticket) reply.textContent = "Check your question. " + e.message;
    }
  }
  form.addEventListener("submit", e=>{e.preventDefault(); submit();});
  field.addEventListener("input", ()=>{ticket++; lastInquiry=""; reply.replaceChildren(); fit();});
  view.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>{
    field.value = prompts[Number(b.dataset.prompt)][1]; submit();
  }));
  if (lastInquiry) submit();
}

const milestones = ["First release","Manager","CI log","Policy","Freeze ends"];
function reviewPage(id) {
  const sample = id==="review", route = sample ? input.example.route : "route/"+id.slice(7);
  const title = sample ? "A service changes owner" : routeTitle(route);
  const hint = sample ? "The billing service has a new owner. Can they release it without the former owner’s approval?" :
    "Add one dated entry at a time. You can go back to any step. Reloading the page clears the record.";
  return `<div id="review">${heading(sample ? "Example" : "Review",title,hint)}
    <div id="timeline" class="choice" aria-label="History"></div>
    <div id="verdict" aria-live="polite"></div>
    <div class="row"><button id="save-record" type="button" disabled>Save request.json</button>
      ${sample ? "" : `<a class="action" href="#${encodeURI(id)}" target="_blank" rel="noopener">New record in a new tab</a>`}</div>
    <div id="actions"></div><div id="history"></div>
    <aside class="row">${sample ? href("ask","Check your own decision →","button") : href("review","Open the example ↗")}${href(route,"About this type ↗")}</aside>
  </div>`;
}

function reportPane(r, sample) {
  const chips = ["basis","risk"].map(k=>`<div><span class="eyebrow">${checkNames[k]} · ${r[k]}</span>
    <p>${esc(r.checks[k])}</p>${r.active[k].map(a=>`<div class="claim${r.without[a.id]?" decisive":""}"><b>${esc(a.id)} / ${a.value?"Yes":"No"}</b> ${esc(a.source)}</div>`).join("")}</div>`);
  const alternatives = Object.entries(r.branches).map(([v,b])=>`<div>${v==="yes"?"Yes":"No"} → ${b.status}</div>`);
  const impacts = Object.entries(r.without).map(([id,status])=>`<div>Without ${esc(id)} → ${status}</div>`);
  return `<div class="ledger"><section class="judgment">
    <div class="eyebrow" data-report="${r.status}">Step ${pad(r.at)}${sample?" · "+milestones[r.at-1]:r.subject?" · "+esc(r.subject):""}</div>
    <h2>${reportNames[r.status]}</h2><p>${esc(sample ? findings[r.at] : r.advice)}</p>
    ${alternatives.length ? `<div class="eject"><div class="eyebrow">Settle this next</div>
      <p>${esc(r.question)}</p>${alternatives.join("")}</div>`:""}
    ${impacts.length ? `<div class="eject"><div class="eyebrow">What the result depends on</div>${impacts.join("")}</div>`:""}
    </section><div class="record">${chips.join("")}</div></div>`;
}

function journal(r, rows) {
  const log = rows.map(o=>{
    const state = ["future","retired","expired"].find(s=>r[s].includes(o.id)) || "active";
    return `<div class="line"><span class="num">${pad(o.at)} · ${esc(o.id)} · ${state}</span>
      <div><b>${checkNames[o.check]} / ${o.value?"Yes":"No"}</b> &nbsp; ${esc(o.source)}
        ${o.replaces?.length ? " · replaces "+esc(o.replaces.join(", ")) : ""}${o.until ? " · expires at "+o.until : ""}</div></div>`;
  });
  const request = {route:r.route,at:r.at,observations:rows};
  return `<aside><div class="eyebrow">Record · ${esc(r.subject || "no entries yet")}</div>
    ${log.join("")}
    <details><summary>JSON · request and report</summary>
      <p>The request includes the full record and the selected step. Save it beside the ZIP, then run <code>python axioma-${version}.zip review --input request.json</code> to reproduce the report.</p>
      <textarea readonly spellcheck="false" aria-label="Review input">${esc(JSON.stringify(request,null,2))}</textarea>
      <textarea readonly spellcheck="false" aria-label="Review result">${esc(JSON.stringify(r,null,2))}</textarea></details>
    </aside>
    <aside><details class="proof"><summary>Passages behind the two checks</summary>${paired(r.witness)}
      <div class="panel"><div class="eyebrow">Shadow · ${esc(input.fields[r.witness.shadow+"/heading"])}</div>
      <p>${esc(neat(r.caution.text))}</p>${href(chapterId(r.caution.unit),"Open the Key →")}${receipt(r.caution)}</div>
      ${href(r.witness.id,"Open the pair ↗")}</details>
    </aside>`;
}

function editor(r, rows) {
  if (r.at<rows.length) return `<p>Go to the latest step to add an entry.</p>`;
  if (rows.length>=128) return "<p>The record has reached its limit of 128 entries.</p>";
  const options = ["basis","risk"].map(k=>`<option value="${k}"${r.pending===k?" selected":""}>${checkNames[k]}</option>`);
  return `<form id="observe" autocomplete="off">
    <p id="exact-check" aria-live="polite">${esc(r.checks[r.pending || "basis"])}</p>
    <label>Subject<input name="subject" required maxlength="120" spellcheck="false" placeholder="Billing service" ${r.subject ? `readonly value="${esc(r.subject)}"` : ""}></label>
    <label>Check<select name="check">${options.join("")}</select></label>
    <label>Your answer<select name="answer" aria-describedby="exact-check" required><option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option></select></label>
    <label class="source">Entry and its source<input name="source" required maxlength="500" spellcheck="false" placeholder="Deploy log. Release 1 is out."></label>
    <div class="marks"><label class="replace"><input type="checkbox" name="replace"> Replaces the earlier entries for this check</label>
    <label class="replace"><input type="checkbox" name="temporary"> Valid for step ${rows.length+1} only</label>
    <button>Add entry</button></div>
    <span role="alert"></span></form>`;
}

function bindReview(id) {
  const sample = id==="review";
  const route = sample ? input.example.route : "route/"+id.slice(7);
  if (!notebooks.has(id)) notebooks.set(id, sample ? input.example.observations : []);
  const rows = notebooks.get(id), root = view.querySelector("#review");
  const timeline = root.querySelector("#timeline"), verdict = root.querySelector("#verdict");
  const actions = root.querySelector("#actions"), history = root.querySelector("#history");
  const save = root.querySelector("#save-record");
  save.addEventListener("click", () => {
    const request = history.querySelector('[aria-label="Review input"]').value;
    const url = URL.createObjectURL(new Blob([request+"\n"], {type:"application/json"}));
    const link = document.createElement("a");
    link.download = "request.json";
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  let ticket = 0;
  async function show(at) {
    save.disabled = true;
    const current = ++ticket;
    try {
      const r = await lib.review(route,rows,at);
      if (current!==ticket) return;
      if (sample) {
        timeline.innerHTML = milestones.map((label,i)=>`<button data-at="${i+1}" aria-label="Step ${i+1} · ${label}" aria-pressed="${at===i+1}">${pad(i+1)}<span> &nbsp;${label}</span></button>`).join("");
      } else {
        const end = rows.at(-1)?.until ?? rows.length;
        timeline.innerHTML = `<label>Review at step <select id="tick">${Array.from({length:end+1},(_,i)=>
          `<option value="${i}"${at===i?" selected":""}>${i}${i>rows.length?" · after expiry":""}</option>`).join("")}</select> of ${end}</label>`;
      }
      verdict.innerHTML = reportPane(r,sample);
      history.innerHTML = journal(r,rows);
      save.disabled = false;
      if (sample) return;
      actions.innerHTML = editor(r,rows);
      const form = actions.querySelector("form");
      if (!form) return;
      form.elements.check.addEventListener("change",()=>{
        form.querySelector("#exact-check").textContent=r.checks[form.elements.check.value];
        form.elements.answer.value="";
        form.elements.replace.checked=false;
      });
      form.addEventListener("submit",e=>{
        e.preventDefault();
        if (current!==ticket) return;
        const values = new FormData(e.target);
        const next=rows.length+1;
        const row = {route,at:next,id:"R"+next,subject:values.get("subject").trim(),
          check:values.get("check"),value:values.get("answer")==="yes",source:values.get("source").trim()};
        if (!row.source || !row.subject) {
          e.target.querySelector("[role=alert]").textContent="Enter a subject and an entry with its source.";
          return;
        }
        if (values.has("temporary")) row.until=next+1;
        if (values.has("replace")) row.replaces = r.active[row.check].filter(o=>!o.until || o.until>next).map(o=>o.id);
        rows.push(row);
        show(row.at);
      });
    } catch (e) {
      if (current===ticket) {
        actions.replaceChildren();
        history.replaceChildren();
        verdict.textContent = "Unable to replay this record. " + e.message;
      }
    }
  }
  timeline.addEventListener("click",e=>{
    const step=e.target.closest("button[data-at]");
    if (step) {
      const n = step.dataset.at;
      show(Number(n)).then(()=>timeline.querySelector('[data-at="'+n+'"]')?.focus({preventScroll:true}));
    }
  });
  timeline.addEventListener("change",e=>show(Number(e.target.value)).then(()=>timeline.querySelector("#tick")?.focus({preventScroll:true})));
  show(sample ? input.example.at : rows.length);
}
