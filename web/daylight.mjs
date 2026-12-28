// Paper texture and the dot grid behind the page.
function lightNoise(x,y) {
  const v=Math.sin(x*271.73+y*93.57)*4173.31;
  return v-Math.floor(v);
}
function surfaceTexture() {
  const c=document.createElement("canvas");
  c.width=192; c.height=192;
  const g=c.getContext("2d"), data=g.createImageData(192,192);
  for(let i=0;i<data.data.length;i+=4) {
    const shade=lightNoise(i,33);
    data.data.fill(shade>.5?255:0,i,i+3);
    data.data[i+3]=Math.round(6*Math.abs(shade-.5));
  }
  g.putImageData(data,0,0);
  document.body.style.setProperty("--grain",`url("${c.toDataURL()}")`);
}
surfaceTexture();

// Clear the dots under every line of text. Repeat after each reflow, for example
// when a passage opens or a new entry appears.
let fieldFrame=0;
function queueField() {
  if (fieldFrame) return;
  fieldFrame=requestAnimationFrame(()=>{
    fieldFrame=0;
    const c=document.getElementById("field");
    const width=document.documentElement.clientWidth,height=Math.min(document.body.offsetHeight,Math.ceil(innerHeight*1.15));
    const dpr=Math.min(devicePixelRatio || 1,2), step=Math.max(24,Math.min(40,Math.round(17.5+width*.0045+innerHeight*.007)));
    c.width=Math.floor(width*dpr); c.height=Math.floor(height*dpr);
    c.style.height=height+"px";
    const g=c.getContext("2d"); g.scale(dpr,dpr);
    const front=document.body.classList.contains("front");
    for(let i=0;i<width/step;i++) for(let j=0;j<height/step;j++) {
      const x=width/2+(i-Math.floor(width/step/2))*step, y=(j+.5)*step;
      const wave=(1+Math.sin(i*.27+j*.46+Math.sin(j*.7)*.56))*.5;
      const grain=lightNoise(i+12,j+4);
      const power=wave*.57+grain*.43;
      const edge=Math.abs(x/width-.5);
      const opacity=front ? .18+.48*power : (.055+.11*power)+Math.max(0,edge-.4)*2;
      g.fillStyle=`rgba(44,40,36,${opacity})`;
      g.beginPath(); g.arc(Math.floor(x)+.5,Math.floor(y)+.5,.57+.61*power,0,Math.PI*2); g.fill();
    }
    const box=c.getBoundingClientRect();
    function hide(r,gap) {
      if (r.bottom < box.top || r.top > box.bottom || !r.width) return;
      g.clearRect(r.left-box.left-gap,r.top-box.top-gap,r.width+gap*2,r.height+gap*2);
    }
    for (const elem of document.querySelectorAll("header a, h1, .cover p, .cta, .diagram, .ledger, form, .choice, .prose, .proposal, pre, .panel, textarea")) {
      hide(elem.getBoundingClientRect(),5);
    }
    const walker=document.createTreeWalker(document.getElementById("view"),NodeFilter.SHOW_TEXT);
    const range=document.createRange();
    for(let n=walker.nextNode();n;n=walker.nextNode()) {
      if(!n.data.trim()||n.parentElement.closest("svg, .prose, .panel, textarea, pre, details:not([open])>*:not(summary)")) continue;
      range.selectNodeContents(n);
      const rect=range.getBoundingClientRect();
      if(rect.top>box.bottom) break;
      if(rect.width) for (const r of range.getClientRects()) hide(r,4);
    }
  });
}
window.addEventListener("resize",queueField);
document.fonts.ready.then(queueField);
new ResizeObserver(queueField).observe(document.getElementById("view"));
new MutationObserver(queueField).observe(document.getElementById("view"),{childList:true,subtree:true});
