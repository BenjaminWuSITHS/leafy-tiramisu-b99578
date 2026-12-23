// ((tlq-tools) The Studio editor's tools, edit commands, lyric tools, menus
// and keys, laid out the way the reference editor has them. The Studio layout only:
// Classic keeps the editor's own. Everything here is the app's
// own code and words; edits go through the live vocal session (one undo step
// a gesture), and each tool asks the part's adapter what its singer can do.
(function studioTlqTools() {
  'use strict';
  const V=window.MAPVocalUI, N=window.MAPStudioNotes, VE=window.MAPVocalEdit;
  if (!STUDIO_HERE || !V || !N || !VE) return;
  const root=document.documentElement;
  const CUR=()=>window.MAPVocalCurves;
  const text=(id,plain)=>{ try { return (typeof tx==='function' && tx(id)) || plain; } catch { return plain; } };
  const S={
    on:false, prev:'select', lastCurve:'pitch',
    range:null,            // the chosen stretch of time { a, b } (ticks)
    clip:null,             // copied curve { kind, length, pts }
    vsel:new Set(),        // chosen volume points (their ticks)
    radius:25,             // the Blur brush, CSS px
    hover:null,            // the pointer over the roll { x, y }
    vib:null,              // the vibrato handle under the pointer
    vibAt:null,            // … and where the pointer rests { x, y, zone }
    click:null, rightAt:0, parts:[], drew:null
  };
  const active=()=>S.on && V.active && !!V.part;
  const r=()=>(V.G && V.G.r) || 1;
  const map=()=>CUR().rowMap(V.geo);
  const say=(t,ms)=>V.say(t,ms || 2000);
  const secOf=t=>VE.secOf(V.part,t);
  const caps=()=>{ try { return V.side.caps(); } catch { return {}; } };
  const why=(key,plain)=>{ try { return VE.capsWhy(V.part,key) || plain; } catch { return plain; } };
  const snap=(tick,e)=>V.snapTick(tick,e);
  const ctrl=e=>!!(e.ctrlKey || e.metaKey);
  const right=e=>e.button===2 || e.buttons===2;
  const svg=d=>'<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+d+'</g>';

  // One gesture is one undo step: every move goes back to how the part was
  // at the press and makes the whole change again; add() keeps what is there.
  function live(label) {
    const s=V.session;
    let open=false, last=null;
    const begin=()=>{ if (!open && s.begin) { s.begin(label);open=true; } };
    return {
      set(ops) {
        if (!s.begin) { last=ops;return; }
        begin();s.rewind();
        if (ops && (!Array.isArray(ops) || ops.length)) try { s.apply(ops,label); } catch {}
      },
      add(ops) { begin();try { s.apply(ops,label); } catch {} },
      end() { if (open) { open=false;try { s.end(); } catch {} } else if (last) V.apply(last,label);last=null; },
      cancel() { if (open) { open=false;try { s.cancel(); } catch {} } last=null; }
    };
  }

  // ---- the two curves the tools draw: the part's pitch line and its volume
  const volDef=()=>{ try { return VE.common(V.part).params.loudness || null; } catch { return null; } };
  const volWhy=()=>V.part && V.part.kind==='score' ? 'A score has no singer: add a vocal track to draw its volume' :
    'This singer has no volume curve';
  const KIND={
    pitch:{
      name:'pitch',
      why() {
        if (!caps().pitchPoints) return why('pitchPoints','This singer has no drawn pitch');
        return V.part.notes.length ? '' : 'Add notes first: the pitch is drawn over them';
      },
      // the pitch at a moment as a key with a fraction: the drawn line, else the note
      value(t) {
        const n=CUR().ownerAt(V.part.notes,t);
        if (!n) return null;
        const d=CUR().evalCurve(V.part.pitch,t);
        return n.key+(d || 0)/100;
      },
      drawn:t=>CUR().evalCurve(V.part.pitch,t)!=null,
      ofY:y=>map().p(y), toY:v=>map().y(v),
      write(series,soft) {
        if (series.length<2) return [];
        const p=V.part, from=Math.max(0,series[0][0]-1), to=series[series.length-1][0]+1;
        const inner=CUR().pitchPoints(p.notes,series,{radius:soft?2:0,tol:soft?3:1});
        return [{t:'pitch',from,to,pts:CUR().pitchEdit(p.pitch,from,to,inner)}];
      },
      erase(from,to) { return [{t:'pitch',from,to,pts:CUR().pitchEdit(V.part.pitch,from,to,[])}]; }
    },
    vol:{
      name:'volume',
      why:()=>volDef() ? '' : volWhy(),
      curve() { const d=volDef();return (d && V.part.params && V.part.params[d.id]) || []; },
      value(t) { const d=volDef();return d ? CUR().evalParam(this.curve(),t,d.def) : null; },
      drawn:()=>true,
      // what is in sight: as far above the default as below it (±12 dB for Synthesizer V's loudness)
      view(d) { const m=Math.min(d.def-d.min,d.max-d.def);return m>0 ? {lo:d.def-m,hi:d.def+m} : {lo:d.min,hi:d.max}; },
      box() { const G=V.G, d=volDef();return {d,top:G.y0,h:G.y1-G.y0,R:this.view(d)}; },
      ofY(y) { const b=this.box();return CUR().yToValue(b.d,Math.min(b.top+b.h,Math.max(b.top,y)),b.top,b.h,b.R); },
      toY(v) { const b=this.box();return b.top+(b.R.hi-Math.min(b.R.hi,Math.max(b.R.lo,v)))/((b.R.hi-b.R.lo) || 1)*b.h; },
      write(series) {
        if (series.length<2) return [];
        const d=volDef(), from=Math.max(0,series[0][0]-1), to=series[series.length-1][0]+1;
        const R=this.view(d);
        const inner=CUR().thin(series.map(p=>[p[0],CUR().snapValue(d,p[1])]),(R.hi-R.lo)/300);
        return [Object.assign({t:'param',id:d.id},CUR().paramEdit(this.curve(),d.def,from,to,inner))];
      },
      erase(from,to) { const d=volDef();return [Object.assign({t:'param',id:d.id},CUR().paramEdit(this.curve(),d.def,from,to,[]))]; },
      whole(pts) { return [{t:'param',id:volDef().id,from:0,to:Number.MAX_SAFE_INTEGER,pts}]; }
    }
  };
  const grid=()=>Math.max(1,Math.round((V.part.tpq || 480)/48));
  function refuse(kind) {
    const w=KIND[kind].why();
    if (w) say(w,2600);
    return !!w;
  }

  // ---- the chosen stretch of time (Ctrl+drag with a curve tool)
  function rangeDown(e,at) { const a=snap(at.tick,e);S.range={a,b:a};return {mode:'range',a}; }
  function rangeMove(e,at,d) { S.range={a:d.a,b:snap(at.tick,e)}; }
  function rangeUp() { if (S.range && S.range.a===S.range.b) S.range=null;else if (S.range) rangeHint(); }
  const span=()=>S.range ? [Math.min(S.range.a,S.range.b),Math.max(S.range.a,S.range.b)] : null;
  const rangeHint=()=>V.setHint && V.setHint('Time range',['Ctrl + C: Copy','Ctrl + X: Cut','Delete: Clear it','Esc: Let go']);
  function paintRange(ctx,G) {
    const s=span();
    if (!s || !active()) return;
    const x0=V.geo.xOf(s[0]), x1=V.geo.xOf(s[1]), L=V.look();
    ctx.save();
    ctx.globalAlpha=.16;ctx.fillStyle=L.partLine || L.part || '#7fb0e0';
    ctx.fillRect(x0,G.y0,x1-x0,(G.yb || G.y1)-G.y0);
    ctx.globalAlpha=.8;ctx.fillRect(x0,G.y0,G.r,(G.yb || G.y1)-G.y0);ctx.fillRect(x1-G.r,G.y0,G.r,(G.yb || G.y1)-G.y0);
    ctx.restore();
  }

  // ---- the volume curve over the roll, while a volume tool is on
  function paintVolume(ctx,G,points) {
    const K=KIND.vol, d=volDef();
    if (!d) return;
    const L=V.look(), k=G.r, b=K.box(), curve=K.curve();
    ctx.save();
    ctx.beginPath();ctx.rect(G.x0,G.y0,G.aw,b.h);ctx.clip();
    ctx.globalAlpha=.28;ctx.fillStyle=L.bg || '#1b1b1b';ctx.fillRect(G.x0,G.y0,G.aw,b.h);
    ctx.globalAlpha=.5;ctx.fillStyle=L.beat || '#666';
    ctx.font='500 '+10.5*k+'px "MAP Inter","Segoe UI","Helvetica Neue","Yu Gothic UI","Hiragino Sans","Microsoft YaHei UI","PingFang SC","Malgun Gothic",system-ui,sans-serif';ctx.textBaseline='middle';
    // ((1.1.15) the numbers stand on a ground of their own, and only as many as the rows have room for: the default's, the two
    // ends', then the ones between. At the right end: a word stands at the start of its note, and the first one began right under them
    const put=[], ground=L.panel || L.bg || '#1b1b1b';
    for (const v of [d.def,b.R.hi,b.R.lo,(b.R.hi+d.def)/2,(b.R.lo+d.def)/2]) {
      const y=Math.round(Math.min(G.y0+b.h-k,Math.max(G.y0,K.toY(v))));
      ctx.globalAlpha=.5;ctx.fillStyle=L.beat || '#666';
      ctx.fillRect(G.x0,y,G.aw,v===d.def?1.5*k:k);
      const ty=Math.min(G.y0+b.h-(G.y0+b.h>=G.y1-2*k?21:10)*k,Math.max(G.y0+10*k,y-10*k));
      if (put.some(q=>Math.abs(q-ty)<24*k)) continue;
      put.push(ty);
      const w=CUR().fmt(d,v), t=d.unit && !w.endsWith(d.unit)?w+' '+d.unit:w; // ((1.1.15) the unit once, and in the ink of the roll's small words
      const tw=ctx.measureText(t).width, tx=G.x0+G.aw-tw-11*k;
      ctx.globalAlpha=.92;ctx.fillStyle=ground;
      ctx.beginPath();ctx.roundRect(tx-5*k,ty-8*k,tw+10*k,16*k,5*k);ctx.fill();
      ctx.globalAlpha=1;ctx.fillStyle=L.muted || '#999';
      ctx.fillText(t,tx,ty+.5*k);
    }
    ctx.globalAlpha=1;ctx.lineWidth=2*k;ctx.strokeStyle=L.partLine || L.part || '#7fb0e0';ctx.lineJoin='round';
    ctx.beginPath();
    ctx.moveTo(G.x0,K.toY(curve.length?curve[0][1]:d.def));
    for (const p of curve) ctx.lineTo(V.geo.xOf(p[0]),K.toY(p[1]));
    ctx.lineTo(G.x0+G.aw,K.toY(curve.length?curve[curve.length-1][1]:d.def));
    ctx.stroke();
    if (points) for (const p of curve) {
      const x=V.geo.xOf(p[0]), y=K.toY(p[1]);
      if (x<G.x0-8*k || x>G.x0+G.aw+8*k) continue;
      ctx.beginPath();ctx.arc(x,y,2.5*k,0,7);ctx.fillStyle=L.ink || '#fff';ctx.fill();
      if (S.vsel.has(p[0])) { ctx.beginPath();ctx.arc(x,y,5.5*k,0,7);ctx.lineWidth=1.5*k;ctx.strokeStyle=L.ink || '#fff';ctx.stroke(); }
    }
    ctx.restore();
  }

  // ---- Pitch Draw (1) and Volume Draw (3): freehand, Shift a straight line,
  // the right button erases, Ctrl+drag chooses a stretch of time
  function drawTool(kind,def) {
    const K=KIND[kind];
    const T=Object.assign({
      cursor:()=>S.ctrlHeld ? 'text' : 'crosshair',
      down(e,at) {
        T.g=null;
        if (!active() || at.zone!=='roll') return;
        if (ctrl(e) && !right(e)) { T.g=rangeDown(e,at);return; }
        if (refuse(kind)) return;
        if (right(e)) { S.rightAt=Date.now();T.g={mode:'erase',lo:at.tick,hi:at.tick};return; }
        const p={tick:Math.max(0,at.tick),v:K.ofY(at.y)};
        T.g={mode:'draw',st:CUR().Stroke(grid()),p0:p,cur:p,line:false};
        T.g.st.add(p.tick,p.v);
      },
      move(e,at) {
        const d=T.g;
        if (!d) return;
        if (d.mode==='range') rangeMove(e,at,d);
        else if (d.mode==='erase') { d.lo=Math.min(d.lo,at.tick);d.hi=Math.max(d.hi,at.tick); }
        else {
          d.cur={tick:Math.max(0,at.tick),v:K.ofY(at.y)};
          d.line=!!e.shiftKey && !ctrl(e) && !e.altKey;
          if (!d.line) d.st.add(d.cur.tick,d.cur.v);
        }
      },
      up() {
        const d=T.g;T.g=null;
        if (!d) return;
        if (d.mode==='range') return rangeUp();
        if (d.mode==='erase') {
          S.rightAt=Date.now();
          const from=Math.max(0,Math.round(d.lo)-(kind==='vol'?5:1)), to=Math.round(d.hi)+(kind==='vol'?5:1);
          V.apply(K.erase(from,to),'Erase '+K.name);
          return;
        }
        const series=d.line ? N.ramp(d.p0.tick,d.p0.v,d.cur.tick,d.cur.v,grid()) : d.st.series();
        if (series.length<2) return;
        V.apply(K.write(series,!d.line),'Draw '+K.name);
      },
      cancel() { T.g=null; },
      paint(ctx,G) {
        if (kind==='vol') paintVolume(ctx,G,false);
        const d=T.g;
        if (!d || d.mode==='range') return;
        const k=G.r, L=V.look();
        ctx.save();
        if (d.mode==='erase') {
          const x0=V.geo.xOf(d.lo), x1=V.geo.xOf(d.hi);
          ctx.globalAlpha=.16;ctx.fillStyle=L.ink || '#ccc';ctx.fillRect(x0,G.y0,Math.max(2*k,x1-x0),G.y1-G.y0);
        } else {
          const series=d.line ? [[d.p0.tick,d.p0.v],[d.cur.tick,d.cur.v]] : d.st.series();
          ctx.lineJoin=ctx.lineCap='round';ctx.beginPath();
          series.forEach((p,i)=>{ const x=V.geo.xOf(p[0]), y=K.toY(p[1]);if (i) ctx.lineTo(x,y);else ctx.moveTo(x,y); });
          ctx.globalAlpha=.6;ctx.lineWidth=4.5*k;ctx.strokeStyle=L.bg || '#222';ctx.stroke();
          ctx.globalAlpha=1;ctx.lineWidth=2*k;ctx.strokeStyle=L.ink || '#fff';ctx.stroke();
        }
        ctx.restore();
      }
    },def);
    return T;
  }

  // ---- Pitch Lock: the pitch the singer rendered over the swept stretch
  // becomes the drawn pitch there (the right button erases, as Pitch Draw)
  const lockTool={
    id:'tlqLock',label:'Pitch Lock',bar:false,cursor:()=>S.ctrlHeld ? 'text' : 'col-resize',
    title:'Pitch Lock: keep the rendered pitch as drawn pitch',
    tlq:{group:'pitch',order:25,enum:'Lock'},
    icon:svg('<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/>'),
    hints:['Drag: Keep the rendered pitch here','Right Drag: Erase the drawn pitch','Ctrl + Drag: Choose a time range'],
    down(e,at) {
      this.g=null;
      if (!active() || at.zone!=='roll') return;
      if (ctrl(e) && !right(e)) { this.g=rangeDown(e,at);return; }
      if (refuse('pitch')) return;
      if (right(e)) S.rightAt=Date.now();
      this.g={mode:right(e)?'erase':'lock',lo:at.tick,hi:at.tick};
    },
    move(e,at) {
      const d=this.g;
      if (!d) return;
      if (d.mode==='range') rangeMove(e,at,d);
      else { d.lo=Math.min(d.lo,at.tick);d.hi=Math.max(d.hi,at.tick); }
    },
    up() {
      const d=this.g;this.g=null;
      if (!d) return;
      if (d.mode==='range') return rangeUp();
      const from=Math.max(0,Math.round(d.lo)), to=Math.round(d.hi);
      if (d.mode==='erase') { S.rightAt=Date.now();V.apply(KIND.pitch.erase(Math.max(0,from-1),to+1),'Erase pitch');return; }
      if (to-from<2) return;
      const ops=lockOps(V.rendRuns ? V.rendRuns(from,to) : null,from,to);
      if (!ops.length) return say('No rendered pitch here yet: let the singer render it first',2800);
      V.apply(ops,'Lock pitch');
    },
    cancel() { this.g=null; },
    paint(ctx,G) {
      const d=this.g;
      if (!d || d.mode==='range') return;
      const x0=V.geo.xOf(d.lo), x1=V.geo.xOf(d.hi), L=V.look();
      ctx.save();ctx.globalAlpha=.2;ctx.fillStyle=d.mode==='erase' ? L.ink || '#ccc' : L.partLine || L.part || '#7fb0e0';
      ctx.fillRect(x0,G.y0,Math.max(2*G.r,x1-x0),G.y1-G.y0);ctx.restore();
    }
  };
  // measured runs { t: [ticks], v: [keys] } → the pitch operations for from … to
  function lockOps(runs,from,to) {
    const ops=[], g=grid();
    for (const run of runs || []) {
      const series=[];
      let next=-Infinity;
      for(let i=0;i<run.t.length;i++) {
        const t=Math.round(run.t[i]);
        if (t<from || t>to || t<next) continue;
        series.push([t,run.v[i]]);next=t+g;
      }
      ops.push(...KIND.pitch.write(series,false));
    }
    return ops;
  }

  // ---- Blur (B): a round brush that smooths the pitch line, or the volume
  // curve when a volume tool was the last curve tool used
  const blurTool={
    id:'tlqBlur',label:'Blur',cursor:'none',
    title:'Blur: smooth the curve under the brush (B)',
    tlq:{group:'edit',order:5,key:'B',enum:'Blur'},
    icon:svg('<circle cx="12" cy="12" r="7.5" stroke-dasharray="2.2 2.6"/><path d="M6.5 13c2-3.4 3.6-3.4 5.500 0s3.500 3.400 5.500 0"/>'),
    hints:['Drag: Smooth the curve under the brush','Alt + Wheel: Brush size'],
    kind:()=>S.lastCurve==='vol' && volDef() ? 'vol' : 'pitch',
    down(e,at) {
      this.g=null;
      if (!active() || at.zone!=='roll' || e.button!==0) return;
      const kind=this.kind();
      if (refuse(kind)) return;
      this.g={kind,L:live('Smooth '+KIND[kind].name),x:at.x,y:at.y,did:false};
      this.stamp(at.x,at.y);
    },
    move(e,at) {
      S.hover={x:at.x,y:at.y};
      const d=this.g;
      if (!d) return;
      const R=S.radius*r(), gap=Math.max(1,.18*R), far=Math.hypot(at.x-d.x,at.y-d.y), n=Math.min(6,Math.floor(far/gap));
      for(let i=1;i<=n;i++) this.stamp(d.x+(at.x-d.x)*i/n,d.y+(at.y-d.y)*i/n);
      if (n) { d.x=at.x;d.y=at.y; }
    },
    hover(e,at) { S.hover=at.zone==='roll' ? {x:at.x,y:at.y} : null; },
    // one press of the brush at a place of the canvas
    stamp(x,y) {
      const d=this.g, K=KIND[d.kind], R=S.radius*r(), ticks=[], vals=[];
      for(let i=0;i<49;i++) {
        const t=Math.round(V.geo.tickAt(x-R+2*R*i/48));
        if (ticks.length && t<=ticks[ticks.length-1]) continue;
        ticks.push(t);vals.push(K.value(t));
      }
      if (ticks.length<3) return;
      const weight=i=>{
        if (vals[i]==null) return 0;
        const dx=V.geo.xOf(ticks[i])-x, dy=K.toY(vals[i])-y;
        return 1-(dx*dx+dy*dy)/(R*R);
      };
      const out=N.blur(vals,weight);
      let a=-1,b=-1;
      for(let i=0;i<out.length;i++) if (out[i]!=null && Math.abs(out[i]-vals[i])>1e-6) { if (a<0) a=i;b=i; }
      if (a<0) return;
      a=Math.max(0,a-1);b=Math.min(out.length-1,b+1);
      const series=[];
      for(let i=a;i<=b;i++) if (out[i]!=null) series.push([ticks[i],out[i]]);
      const ops=K.write(series,false);
      if (ops.length) { d.L.add(ops);d.did=true; }
    },
    up() { const d=this.g;this.g=null;if (d) d.L.end(); },
    cancel() { const d=this.g;this.g=null;if (d) d.L.cancel(); },
    paint(ctx,G) {
      if (this.kind()==='vol') paintVolume(ctx,G,false);
      const L=V.look();
      for (const {it:h,a} of V.presence('blurRing',S.hover ? [S.hover] : [],()=>1)) { // (it fades where the pointer left the roll, and comes back the same way)
        ctx.save();ctx.beginPath();ctx.arc(h.x,h.y,S.radius*G.r,0,7);
        ctx.lineWidth=1.5*G.r;ctx.strokeStyle=L.ink || '#fff';ctx.globalAlpha=(this.g?1:.75)*a;ctx.stroke();
        ctx.globalAlpha=.08*a;ctx.fillStyle=L.ink || '#fff';ctx.fill();ctx.restore();
      }
    }
  };
  document.addEventListener('wheel',e=>{
    if (!active() || V.tool()!=='tlqBlur' || !e.altKey || !V.owns(e.target)) return;
    e.preventDefault();e.stopImmediatePropagation();
    S.radius=Math.min(120,Math.max(8,S.radius+(e.deltaY<0?3:-3)));
  },{capture:true,passive:false});

  // ---- Volume Points (4): the volume curve's points
  const volPoints={
    id:'tlqVolPoints',label:'Volume Points',
    title:'Volume Points: move the points of the volume curve (4)',
    tlq:{group:'volume',order:40,key:'4',enum:'DynamicAnchor'},
    icon:svg('<path d="M3 16l5-7 5 4 8-8"/><circle cx="8" cy="9" r="1.800" fill="currentColor"/><circle cx="13" cy="13" r="1.800" fill="currentColor"/><path d="M3 20h18"/>'),
    hints:['Click: Add a point','Drag a point: Move the selected points','Shift + Drag: Up and down only','Alt + Drag: Scale the selected points','Right Click: Delete a point','Drag: Select points'],
    cursor:at=>S.altHeld ? 'ns-resize' : at && volPoints.hit(at) ? 'move' : 'default',
    hit(at) {
      if (!volDef()) return null;
      const K=KIND.vol, lim=6*r();
      let best=null, far=lim;
      for (const p of K.curve()) { const d=Math.hypot(V.geo.xOf(p[0])-at.x,K.toY(p[1])-at.y);if (d<=far) { far=d;best=p; } }
      return best;
    },
    down(e,at) {
      this.g=null;
      if (!active() || at.zone!=='roll' || refuse('vol')) return;
      const K=KIND.vol, p=this.hit(at), now=Date.now();
      if (right(e)) {
        S.rightAt=now;
        this.g={mode:'wipe',lo:at.tick,hi:at.tick,one:p?p[0]:null,L:live('Delete volume points')};
        return;
      }
      const twice=S.click && now-S.click.at<420 && Math.hypot(at.x-S.click.x,at.y-S.click.y)<6*r();
      S.click={at:now,x:at.x,y:at.y};
      if (p) {
        const had=S.vsel.has(p[0]);
        if (!had) { if (!ctrl(e)) S.vsel.clear();S.vsel.add(p[0]); }
        this.g={mode:e.altKey?'scale':'move',p,had,ctrl:ctrl(e),x:at.x,y:at.y,tick:at.tick,v:K.ofY(at.y),
          curve:K.curve().slice(),ticks:[...S.vsel],moved:false,L:live(e.altKey?'Scale volume points':'Move volume points')};
        return;
      }
      if (e.altKey && S.vsel.size) {
        this.g={mode:'scale',x:at.x,y:at.y,curve:K.curve().slice(),ticks:[...S.vsel],moved:false,L:live('Scale volume points')};
        return;
      }
      if (twice) { S.click=null;return this.add(e,at,true); }
      this.g={mode:'rect',a:at,b:at,keep:ctrl(e)?new Set(S.vsel):null,moved:false,e:{ctrl:ctrl(e)}};
    },
    // a new point at the pointer; drag: it goes on under the hand
    add(e,at,drag) {
      const K=KIND.vol, t=Math.max(0,Math.round(at.tick)), v=K.ofY(at.y);
      const pts=K.curve().filter(p=>p[0]!==t).concat([[t,v]]).sort((a,b)=>a[0]-b[0]);
      if (!ctrl(e)) S.vsel.clear();
      S.vsel.add(t);
      if (!drag) { V.apply(K.whole(pts),'Add a volume point');return; }
      const L=live('Add a volume point');
      L.add(K.whole(pts));
      this.g={mode:'move',p:[t,v],had:true,x:at.x,y:at.y,tick:at.tick,v,curve:pts,ticks:[t],moved:true,L,keepOpen:true};
    },
    move(e,at) {
      const d=this.g, K=KIND.vol, def=volDef();
      if (!d || !def) return;
      if (d.mode==='wipe') {
        d.lo=Math.min(d.lo,at.tick);d.hi=Math.max(d.hi,at.tick);
        const gone=K.curve().filter(p=>p[0]>=d.lo && p[0]<=d.hi).map(p=>p[0]);
        if (gone.length) { d.L.add(K.whole(K.curve().filter(p=>!gone.includes(p[0]))));for (const t of gone) S.vsel.delete(t); }
      } else if (d.mode==='rect') {
        if (!d.moved && Math.hypot(at.x-d.a.x,at.y-d.a.y)<3*r()) return;
        d.moved=true;d.b=at;
        const s=new Set(d.keep || []);
        for (const p of K.curve()) {
          const x=V.geo.xOf(p[0]), y=K.toY(p[1]);
          if (x>=Math.min(d.a.x,at.x) && x<=Math.max(d.a.x,at.x) && y>=Math.min(d.a.y,at.y) && y<=Math.max(d.a.y,at.y)) s.add(p[0]);
        }
        S.vsel=s;
      } else if (d.mode==='scale') {
        d.moved=true;
        const chosen=d.curve.filter(p=>d.ticks.includes(p[0]));
        const vals=N.scaleAbout(chosen.map(p=>p[1]),d.y-at.y);
        const next=d.curve.map(p=>{ const i=chosen.indexOf(p);return i<0 ? p : [p[0],CUR().snapValue(def,vals[i])]; });
        d.L.set(K.whole(next));
      } else {
        if (!d.moved && Math.hypot(at.x-d.x,at.y-d.y)<3*r()) return;
        d.moved=true;
        const dT=e.shiftKey ? 0 : Math.round(at.tick-d.tick), dV=K.ofY(at.y)-d.v;
        const m=CUR().movePoints(d.curve,d.ticks,dT,p=>CUR().snapValue(def,p[1]+dV));
        if (!m) return;
        const next=d.curve.filter(p=>p[0]<m.from || p[0]>m.to).concat(m.pts).sort((a,b)=>a[0]-b[0]);
        if (d.keepOpen) d.L.add(K.whole(next));else d.L.set(K.whole(next));
        S.vsel=new Set(m.ticks);
      }
    },
    up(e,at) {
      const d=this.g, K=KIND.vol;this.g=null;
      if (!d) return;
      if (d.mode==='wipe') {
        S.rightAt=Date.now();
        if (d.one!=null && K.curve().some(p=>p[0]===d.one)) { d.L.add(K.whole(K.curve().filter(p=>p[0]!==d.one)));S.vsel.delete(d.one); }
        d.L.end();
      } else if (d.mode==='rect') { if (!d.moved) this.add({ctrlKey:d.e.ctrl},d.a,false); }
      else {
        d.L.end();
        if (!d.moved && d.p) {
          if (d.ctrl) { if (d.had) S.vsel.delete(d.p[0]); }
          else S.vsel=new Set([d.p[0]]);
        }
      }
      void at;
    },
    cancel() { const d=this.g;this.g=null;if (d && d.L) d.L.cancel(); },
    paint(ctx,G) {
      paintVolume(ctx,G,true);
      const d=this.g;
      if (!d || d.mode!=='rect' || !d.moved) return;
      const L=V.look();
      ctx.save();ctx.globalAlpha=.25;ctx.fillStyle=L.partLine || L.part || '#7fb0e0';
      ctx.fillRect(d.a.x,d.a.y,d.b.x-d.a.x,d.b.y-d.a.y);
      ctx.globalAlpha=1;ctx.lineWidth=G.r;ctx.strokeStyle=L.partLine || L.part || '#7fb0e0';ctx.strokeRect(d.a.x,d.a.y,d.b.x-d.a.x,d.b.y-d.a.y);
      ctx.restore();
    }
  };
  function volDelete() {
    const K=KIND.vol, keep=K.curve().filter(p=>!S.vsel.has(p[0]));
    if (keep.length===K.curve().length) return false;
    V.apply(K.whole(keep),'Delete volume points');S.vsel.clear();
    return true;
  }

  // ---- Split (C): a click on a note splits it on the grid
  const splitTool={
    id:'studioSplit',label:'Split',keyAlt:'5',
    title:'Split: click a note to split it on the grid (C)',
    tlq:{group:'edit',order:3,key:'C',enum:'Split'},
    icon:svg('<rect x="3" y="9" width="7.5" height="6" rx="1.500"/><rect x="13.500" y="9" width="7.500" height="6" rx="1.500"/><path d="M12 4v16"/>'),
    hints:['Click a note: Split it on the grid'],
    cursor:at=>at && at.note ? 'text' : 'default',
    down(e,at) {
      if (!active() || e.button!==0 || !at.note) return;
      const ops=N.split(V.part,at.note,snap(at.tick));
      if (!ops.length) return say('Click farther from the ends of the note, on a grid line inside it',2200);
      V.apply(ops,'Split note');V.select([]);
    }
  };

  // ---- Vibrato (V): a zone on the note with dials under it
  const DIALS=[['fadeIn','Fade in'],['depth','Depth'],['rate','Rate'],['fadeOut','Fade out']];
  const vibFields=()=>{ const f=window.MAPVocalFormats && window.MAPVocalFormats[V.part.kind];return f && Array.isArray(f.vibFields) ? f.vibFields : null; };
  const lengthOf=n=>secOf(n.on+n.dur)-secOf(n.on);
  // a note's zone on the canvas: where the vibrato starts and ends, and its dials: under it, or over it (side -1) where the
  // roll's lower edge or its scroll bar would be on them
  function zoneOf(n) {
    if (!n.vib) return null;
    const vib=n.vib, G=V.G, k=G.r, len=lengthOf(n), start=Math.min(Math.max(0,+vib.start || 0),len);
    const x0=V.geo.xOf(n.on)+start*G.pps, x1=V.geo.xOf(n.on+n.dur), y=V.geo.yOf(n.key), h=G.nh || G.rowH;
    const fields=vibFields(), list=DIALS.filter(d=>!fields || fields.includes(d[0]));
    // ((1.1.15) the dials stand in every zone that is wide enough for them, at any zoom (a wide one had none at the zoom the
    // editor opens with); row: where they are, or would be: they fade on the way out
    const gap=Math.min(Math.max(20*k,.076*G.pps),(x1-x0)/(list.length+.4));
    const side=y+G.rowH>G.y1-15*k && y<=G.y1 && y-G.rowH-8*k>=G.y0 ? -1 : 1;
    const row=list.map((d,i)=>({id:d[0],label:d[1],x:(x0+x1)/2+(i-(list.length-1)/2)*gap,y:y+side*G.rowH}));
    return {n,vib,x0,x1,y,h,side,row,dials:gap>=16*k ? row : [],len};
  }
  const zoneSeen=z=>z.x1>V.G.x0 && z.x0<V.G.x0+V.G.aw && z.y+z.h/2>V.G.y0 && z.y-z.h/2<V.G.y1;
  const dialsSeen=z=>z.dials.some(d=>d.x>=V.G.x0 && d.x<=V.G.x0+V.G.aw && d.y>=V.G.y0 && d.y<=V.G.y1-10*V.G.r);
  // a vibrato as it is drawn now: its values glide after an undo or a preset; the one in the hand is at the pointer
  function vibNow(n) {
    const v={...n.vib}, held=!!vibTool.g && vibTool.g.id===n.id;
    for (const f of ['start','depth','rate','fadeIn','fadeOut']) if (Number.isFinite(v[f])) v[f]=V.eased('vib '+f+V.choice+'/'+n.id,v[f],held);
    return v;
  }
  const dialShare=(z,id)=>{
    const v=z.vib, spanS=Math.max(.001,z.len-(+v.start || 0));
    return id==='rate' ? ((+v.rate || 5.5)-2)/8 : id==='depth' ? (+v.depth || 0)/2 : (+v[id] || 0)/spanS;
  };
  const dialText=(z,id)=>{
    const v=z.vib;
    return id==='rate' ? (Math.round((+v.rate || 5.5)*10)/10)+' Hz' : id==='depth' ? Math.round((+v.depth || 0)*100)+' cents' :
      Math.round((+v[id] || 0)*1000)+' ms';
  };
  function vibHit(at) {
    const k=r();
    let found=null;
    for (const n of V.part.notes) {
      if (!n.vib || V.geo.xOf(n.on+n.dur)<V.G.x0 || V.geo.xOf(n.on)>V.G.x0+V.G.aw) continue;
      const z=zoneOf(n);
      for (const d of z.dials) if (Math.hypot(at.x-d.x,at.y-d.y)<=9*k) return {z,part:'dial',dial:d};
      if (Math.abs(at.y-z.y)<=z.h/2+3*k && at.x>=z.x0-4*k && at.x<=z.x1+4*k && !found)
        found={z,part:Math.abs(at.x-z.x0)<=4*k ? 'start' : 'body'};
    }
    return found;
  }
  // ((1.1.15) the bar's words for the Vibrato tool: what is true where the pointer is. No dials are promised where none are in sight
  function vibHints(at) {
    const h=at && at.zone==='roll' && caps().vibrato ? vibHit(at) : null, start='Drag the zone: Move its start', gone='Right Click: Remove the vibrato', own=vibFields();
    const turn=own && !own.includes('fadeIn') ? 'Drag a dial: Depth, rate' : 'Drag a dial: Fade in, depth, rate, fade out';
    if (h) return h.part==='dial' ? ['Drag: '+h.dial.label,gone] : [...(!h.z.dials.length ? ['Zoom in: Show its dials'] : dialsSeen(h.z) ? [turn] : []),start,gone];
    const zones=caps().vibrato && V.G ? V.part.notes.filter(n=>n.vib && V.geo.xOf(n.on+n.dur)>V.G.x0 && V.geo.xOf(n.on)<V.G.x0+V.G.aw).map(zoneOf).filter(zoneSeen) : [];
    return ['Double Click: Add a vibrato',...(zones.some(dialsSeen) ? [turn] : []),...(zones.length ? [start,gone] : ['Click: Select the note'])];
  }
  // … said again when the zone under a pointer that rests changed (a vibrato added, removed or undone, a zoom, the rows scrolled)
  function vibSay() {
    const p=S.vibAt;
    if (!p || !active() || V.tool()!=='tlqVibrato' || vibTool.g || !V.setHint) return;
    S.vib=caps().vibrato ? vibHit(p) : null;
    const h=V.pure.hintsOf('tlqVibrato','roll',vibHints(p),{tlq:true});
    V.setHint(h.place,h.hints);
  }
  const vibTool={
    id:'tlqVibrato',label:'Vibrato',
    title:'Vibrato: double-click a note for a vibrato, then drag its dials (V)',
    tlq:{group:'edit',order:4,key:'V',enum:'Vibrato'},
    icon:svg('<path d="M2.5 12c1.600-5 3.200-5 4.800 0s3.200 5 4.800 0 3.200-5 4.800 0 3.200 5 4.600 0"/>'),
    hints:at=>vibHints(at),
    cursor:()=>!S.vib ? 'default' : S.vib.part==='body' ? 'move' : 'ew-resize',
    hover(e,at) { S.vibAt=at.zone==='roll' ? {x:at.x,y:at.y,zone:'roll'} : null;S.vib=S.vibAt && caps().vibrato ? vibHit(at) : null; },
    down(e,at) {
      this.g=null;
      if (!active() || at.zone!=='roll') return;
      if (!caps().vibrato) return say(why('vibrato','This singer has no vibrato settings on a note'),2600);
      const h=vibHit(at);
      if (right(e)) {
        if (h) { S.rightAt=Date.now();V.apply([{t:'set',id:h.z.n.id,f:{vib:null}}],'Remove vibrato'); }
        return;
      }
      if (h) {
        if (!V.selection.includes(h.z.n.id)) V.select([h.z.n.id]);
        this.g={h,x:at.x,vib:{...h.z.n.vib},id:h.z.n.id,len:h.z.len,L:live('Vibrato'),at:0};
        return;
      }
      if (at.note) {
        const has=V.selection.includes(at.note.id);
        V.select(ctrl(e) ? (has ? V.selection.filter(id=>id!==at.note.id) : [...V.selection,at.note.id]) : [at.note.id]);
      } else if (V.selection.length) V.select([]);
    },
    move(e,at) {
      const d=this.g;
      if (!d) return;
      const now=performance.now();
      if (now-d.at<16) return;
      d.at=now;
      const ms=(at.x-d.x)/V.G.pps*1000;
      const vib=N.vibratoDial(d.vib,d.h.part==='dial'?d.h.dial.id:'start',ms,d.len);
      d.L.set([{t:'set',id:d.id,f:{vib}}]);
      const n=V.part.notes.find(x=>x.id===d.id);
      if (n && n.vib) { const z=zoneOf(n);S.vib={z,part:d.h.part,dial:d.h.part==='dial'?z.dials.find(x=>x.id===d.h.dial.id) || d.h.dial:null}; }
    },
    up() { const d=this.g;this.g=null;if (d) d.L.end(); },
    cancel() { const d=this.g;this.g=null;if (d) d.L.cancel(); },
    paint(ctx,G) {
      if (!active() || !caps().vibrato) return;
      // ((1.1.15) what comes, goes and lights up here fades (V.presence): zones, dials, the light on them, the words of a dial
      const rows=G.hi+' '+G.rowH+' '+G.y1;
      if (rows!==S.vibRows) { S.vibRows=rows;vibSay(); }
      const k=G.r, L=V.look(), ink=L.ink || '#fff', chosen=new Set(V.selection), hot=S.vib && S.vib.z.n.id, id=n=>n.id;
      const zones=V.part.notes.filter(n=>n.vib).map(n=>({id:n.id,own:n.vib,vib:vibNow(n),on:V.eased('vibOn'+V.choice+'/'+n.id,n.on),dur:V.eased('vibDur'+V.choice+'/'+n.id,n.dur),key:V.eased('vibKey'+V.choice+'/'+n.id,n.key)})); // (as they are now: one that is gone still fades; they glide with their notes)
      const dial=S.vib && S.vib.dial, lit=new Map(V.presence('vibLit',zones.filter(n=>n.id===hot || chosen.has(n.id)),id).map(p=>[p.it.id,p.a]));
      const dials=new Map(V.presence('vibDials',zones.map(zoneOf).filter(z=>z.dials.length).map(z=>z.n.id+' '+z.side),t=>t).map(p=>[p.it,p.a])); // (changing sides they fade over)
      const on=new Map(V.presence('vibDial',dial ? [{id:hot+' '+dial.id}] : [],id).map(p=>[p.it.id,p.a])), said=[], where=new Map();
      ctx.save();
      ctx.beginPath();ctx.rect(G.x0,G.y0,G.aw,G.y1-G.y0);ctx.clip();
      for (const {it:n,a} of V.presence('vibZone',zones,id)) {
        const z=zoneOf(n);
        where.set(n.id,z);
        if (z.x1<G.x0 || z.x0>G.x0+G.aw) continue;
        const top=z.y-z.h/2-3*k, hgt=z.h+6*k, alpha=a*(.7+.3*(lit.get(n.id) || 0));
        ctx.globalAlpha=alpha;
        ctx.lineWidth=1.5*k;ctx.strokeStyle=ink;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(z.x0,top,Math.max(2*k,z.x1-z.x0),hgt,6*k);else ctx.rect(z.x0,top,Math.max(2*k,z.x1-z.x0),hgt);
        ctx.stroke();
        ctx.globalAlpha*=.12;ctx.fillStyle=ink;ctx.fill();
        for (const side of [1,-1]) {
          const there=dials.get(n.id+' '+side), y=z.y+side*G.rowH;
          if (!there) continue;
          ctx.globalAlpha=alpha*there;
          for (const d of z.row) {
            const share=Math.min(1,Math.max(0,dialShare(z,d.id)));
            ctx.beginPath();ctx.arc(d.x,y,7*k,0,7);ctx.fillStyle=L.bg || '#222';ctx.fill();ctx.lineWidth=(1.3+.7*(on.get(n.id+' '+d.id) || 0))*k;ctx.stroke();
            ctx.beginPath();ctx.moveTo(d.x,y);ctx.arc(d.x,y,5*k,-Math.PI/2,-Math.PI/2+share*2*Math.PI);ctx.closePath();
            ctx.fillStyle=L.partLine || L.part || ink;ctx.fill();
          }
        }
        const d=n.id===hot && dial && z.dials.find(x=>x.id===dial.id);
        // (under the dials; no room there: over the zone's frame, clear of the note; over dials that stand over it)
        const over=d && (z.side<0 ? d.y-19*k : d.y+30*k>G.y1 ? top-12*k : 0);
        if (d) said.push({id:n.id+' '+(over ? -1 : 1),n:n.id,x:d.x-z.x1,y:(over || d.y+19*k)-z.y,t:d.label+' '+dialText({...z,vib:n.own},d.id)});
      }
      for (const {it:w,a} of V.presence('vibWords',said,id)) { // (over all of them, on a ground of its own: the notes of the rows below showed through; on its way out it stays with its note)
        const z=where.get(w.n);
        if (!z) continue;
        ctx.font='600 '+10.5*k+'px "MAP Inter","Segoe UI","Helvetica Neue","Yu Gothic UI","Hiragino Sans","Microsoft YaHei UI","PingFang SC","Malgun Gothic",system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
        const tw=ctx.measureText(w.t).width/2+6*k, x=Math.min(G.x0+G.aw-tw-4*k,Math.max(G.x0+tw+4*k,z.x1+w.x)), y=Math.max(G.y0+11*k,z.y+w.y);
        ctx.globalAlpha=.94*a;ctx.fillStyle=L.panel || L.bg || '#222';
        ctx.beginPath();ctx.roundRect(x-tw,y-9*k,2*tw,18*k,6*k);ctx.fill();
        ctx.globalAlpha=a;ctx.fillStyle=ink;ctx.fillText(w.t,x,y+.5*k);
      }
      ctx.restore();
    }
  };
  function vibAdd(note) {
    if (!caps().vibrato) return say(why('vibrato','This singer has no vibrato settings on a note'),2600);
    if (note.vib) return;
    const vib=N.vibratoNew(lengthOf(note),vibFields());
    if (!vib) return say('Note is too short for a vibrato',2200);
    V.apply([{t:'set',id:note.id,f:{vib}}],'Add vibrato');
  }
  function vibRemove() {
    const ids=new Set(V.selection), list=V.part.notes.filter(n=>n.vib && (!ids.size || ids.has(n.id)));
    if (!list.length) return false;
    V.apply(list.map(n=>({t:'set',id:n.id,f:{vib:null}})),'Remove vibrato');
    return true;
  }

  const pitchDraw=drawTool('pitch',{
    id:'tlqPitch',label:'Pitch Draw',title:'Pitch Draw: draw the pitch line by hand (1)',
    tlq:{group:'pitch',order:10,key:'1',enum:'Pitch'},
    icon:svg('<path d="M2.500 16c2.500-7 4.500-7 6.500-1s3.500 2 5-2"/><path d="M14.500 14.500l6-6 2 2-6 6-2.600.600z"/>'),
    hints:['Drag: Draw the pitch','Shift + Drag: A straight line','Right Drag: Erase','Ctrl + Drag: Choose a time range']
  });
  const volDraw=drawTool('vol',{
    id:'tlqVol',label:'Volume Draw',title:'Volume Draw: draw the volume curve by hand (3)',
    tlq:{group:'volume',order:30,key:'3',enum:'Dynamic'},
    icon:svg('<path d="M3 20h18"/><path d="M3 15c3 0 3-8 6-8s3 5 5.500 5 2.500-3 6.500-3"/>'),
    hints:['Drag: Draw the volume','Shift + Drag: A straight line','Right Drag: Erase','Ctrl + Drag: Choose a time range']
  });
  // (the Split tool keeps the id of studio-editor.js's, which registers this one in its place)
  const TOOLS=[vibTool,blurTool,pitchDraw,lockTool,volDraw,volPoints];
  // the bar's order, with the editor's own tools in the reference editor's places
  const ORDER=[['select','Z','Note'],['draw','X','NotePen'],['studioSplit','C','Split'],['tlqVibrato','V','Vibrato'],['tlqBlur','B','Blur'],
    ['tlqPitch','1','Pitch'],['pitchPoints','2','Anchor'],['tlqVol','3','Dynamic'],['tlqVolPoints','4','DynamicAnchor'],['tlqLock','','Lock']];
  const CURVE_TOOLS=['tlqPitch','tlqLock','tlqVol','tlqVolPoints','pitchPoints','pitchCurves'];
  const kindOfTool=id=>id==='tlqVol' || id==='tlqVolPoints' ? 'vol' : CURVE_TOOLS.includes(id) ? 'pitch' : id==='tlqBlur' ? blurTool.kind() : '';

  // ---- copy, cut, paste and delete by tool, as the reference editor splits them
  function rangeCopy(kind) {
    const s=span(), K=KIND[kind];
    if (!s || K.why()) return false;
    const c=N.curveClip(t=>(K.drawn(t) ? K.value(t) : null),s[0],s[1],grid());
    if (!c.pts.length) { say('Nothing drawn in this time range',1800);return false; }
    S.clip=Object.assign(c,{kind});
    say('Copied the '+K.name+' in the time range',1600);
    return true;
  }
  function pointsCopy() {
    const pts=KIND.vol.curve().filter(p=>S.vsel.has(p[0]));
    if (!pts.length) return false;
    S.clip={kind:'vol',length:pts[pts.length-1][0]-pts[0][0],pts:pts.map(p=>[p[0]-pts[0][0],p[1]]),points:true};
    say(pts.length===1?'1 point copied':pts.length+' points copied',1600);
    return true;
  }
  function rangeClear(kind) {
    const s=span(), K=KIND[kind];
    if (!s || refuse(kind)) return false;
    V.apply(K.erase(s[0],s[1]),'Clear '+K.name);
    return true;
  }
  function curvePaste(kind) {
    const c=S.clip, K=KIND[kind];
    if (!c || c.kind!==kind) { say(c ? 'The copied curve is '+KIND[c.kind].name+': pick its tool to paste it' : 'Copy a time range first',2400);return; }
    if (refuse(kind)) return;
    const at=snap(V.geo.tickAt(V.G.playX));
    if (c.points) {
      const add=c.pts.map(p=>[at+p[0],p[1]]), has=new Set(add.map(p=>p[0]));
      V.apply(K.whole(K.curve().filter(p=>!has.has(p[0])).concat(add).sort((a,b)=>a[0]-b[0])),'Paste volume points');
      S.vsel=has;
      return;
    }
    V.apply(K.write(c.pts.map(p=>[at+p[0],p[1]]),false),'Paste '+K.name);
  }
  function rangeNotes() { const s=span();return s ? N.notesIn(V.part,s[0],s[1]) : null; }

  // ---- the keys (asked before the editor's own). true: taken.
  const NOTE_TOOLS=['select','draw'];
  function key(e,ks) {
    if (!active()) return false;
    const tool=V.tool(), kind=kindOfTool(tool);
    const pick=id=>{ if (!e.repeat) setTool(id);return true; };
    switch (ks) {
      case 'Z': return pick('select');
      case 'X': return pick('draw');
      case 'C': return pick('studioSplit');
      case 'V': return pick('tlqVibrato');
      case 'B': return pick(tool==='tlqBlur' ? (S.prev && S.prev!=='tlqBlur' ? S.prev : 'select') : 'tlqBlur');
      case '1': return pick('tlqPitch');
      case '2': return pick('pitchPoints');
      case '3': return pick('tlqVol');
      case '4': return pick('tlqVolPoints');
      case 'Ctrl+U': case 'Shift+Up': V.run('octaveUp');return true;
      case 'Ctrl+D': case 'Shift+Down': V.run('octaveDown');return true;
      case 'Ctrl+Shift+D': V.run('duplicate');return true;
      case 'Ctrl+W': V.run('phonemeLane');return true;
      case 'Ctrl+P': V.view.pitch=!V.view.pitch;say(V.view.pitch?'Pitch line shown':'Pitch line hidden',1200);return true;
      case 'Home': V.run('seekStart');return true;
      case 'End': V.run('seekEnd');return true;
      case 'Ctrl+Tab': return lastPart();
      case 'Escape': {
        const had=!!S.range || S.vsel.size>0;
        S.range=null;S.vsel.clear();
        return had && !V.selection.length && !V.busy();
      }
      case 'Ctrl+A':
        if (tool==='tlqVolPoints') { S.vsel=new Set(KIND.vol.curve().map(p=>p[0]));return true; }
        if (tool==='pitchPoints') { V.run('selectAllParams');return true; }
        return kind ? true : false;
      case 'Delete': case 'Backspace':
        if (tool==='tlqVibrato') { if (!vibRemove()) say('No vibrato on the selected notes',1600);return true; }
        if (tool==='tlqVolPoints') { if (!(span() && rangeClear('vol')) && !volDelete()) say('Select volume points first',1600);return true; }
        if (kind && tool!=='pitchPoints') { if (!rangeClear(kind)) { if (!span()) say(V.keyText('Ctrl + Drag to choose a time range first'),2000); } return true; }
        if (tool==='pitchPoints' && span()) { rangeClear('pitch');return true; }
        if (NOTE_TOOLS.includes(tool) && span()) { const ids=rangeNotes();if (ids.length) { V.select(ids);V.run('delete'); } return true; }
        return false;
      case 'Ctrl+C': case 'Ctrl+X': {
        const cut=ks==='Ctrl+X';
        if (tool==='tlqVolPoints' && !span()) { if (pointsCopy()) { if (cut) volDelete(); } else say('Select volume points first',1600);return true; }
        if (kind && (tool!=='pitchPoints' || span())) {
          if (!span()) { say(V.keyText('Ctrl + Drag to choose a time range first'),2000);return true; }
          if (rangeCopy(kind) && cut) rangeClear(kind);
          return true;
        }
        if ((NOTE_TOOLS.includes(tool) || tool==='tlqVibrato') && span()) { const ids=rangeNotes();if (ids.length) { V.select(ids);V.run(cut?'cut':'copy'); } return true; }
        return false;
      }
      case 'Ctrl+V':
        if (kind && tool!=='pitchPoints') { curvePaste(kind);return true; }
        if (tool==='pitchPoints' && S.clip && S.clip.kind==='pitch' && !S.clip.points) { curvePaste('pitch');return true; }
        return false;
    }
    return false;
  }
  function setTool(id) {
    if (id==='pitchPoints' || id==='tlqPitch' || id==='tlqLock') V.view.pitch=true;
    V.tool(id);
  }
  // Ctrl+Tab: back to the part that was edited before this one
  function lastPart() {
    const now=V.choice, was=S.parts.filter(v=>v!==now).pop(), c=was && V.parts().find(p=>p.v===was);
    if (c) V.switchTo(c);else say('No other part was edited before this one',1800);
    return true;
  }
  addEventListener('keydown',e=>{ S.ctrlHeld=e.ctrlKey || e.metaKey;S.altHeld=e.altKey; },true);
  addEventListener('keyup',e=>{ S.ctrlHeld=e.ctrlKey || e.metaKey;S.altHeld=e.altKey; },true);
  addEventListener('blur',()=>{ S.ctrlHeld=S.altHeld=false; });

  // ---- the right-click menus
  const keyText=s=>V.keyText(s).replace(/\+/g,' + ');
  const phonNoteAt=at=>at.zone==='roll' && !at.note ? V.part.notes.find(n=>n.phon && at.tick>=n.on && at.tick<=n.on+n.dur &&
    at.keyF>n.key+.5 && at.keyF<=n.key+1.4) || null : null;
  function noteMenu(at,items,it) {
    const sel=V.selection.length, tick=snap(at.tick), inside=at.note && tick>at.note.on && tick<at.note.on+at.note.dur;
    const fn=(label,on,run,o)=>Object.assign({label,on:!!on,fn:run,key:''},o);
    if (!at.note) {
      const ph=phonNoteAt(at);
      if (ph) return [
        fn('Edit Phonemes…',true,()=>V.editLyric(ph.id,'phon')),
        fn('Clear Typed Phonemes',true,()=>V.apply([{t:'set',id:ph.id,f:{phon:''}}],'Clear phonemes'))];
      return [fn('Paste',V.hasClip,()=>V.run('paste',{tick}),{key:keyText('Ctrl+V'),why:V.hasClip?'':'Copy some notes first'}),
        ...items.filter(x=>x && x.cmd!=='paste')];
    }
    const more=items.filter(x=>x && !['split','copy','cut','delete','insertLyrics','editPhonemes'].includes(x.cmd));
    return [
      fn('Split Here',inside,()=>{ const ops=N.split(V.part,at.note,tick);if (ops.length) { V.apply(ops,'Split note');V.select([]); } else say('Too close to the end of the note',1800); },
        {why:inside?'':V.keyText('The grid line here is not inside the note (hold Alt for the exact place)')}),
      fn('Split by Phonemes',sel>0 && caps().phonemes!==false,()=>V.run('splitByPhonemes'),{why:caps().phonemes===false?why('phonemes',''):''}),
      null,
      it('Copy','copy'),it('Cut','cut'),
      null,
      it('Octave Up','octaveUp',{key:keyText('Ctrl+U')}),it('Octave Down','octaveDown',{key:keyText('Ctrl+D')}),
      null,
      it('Insert Lyrics…','insertLyrics'),it('Edit Phonemes','editPhonemes'), // (the Phoneme Timing lane sends people to it)
      null,
      it('Delete','delete'),
      null,
      {label:'More',on:true,sub:more}
    ];
  }
  function rulerMenu(e,at) {
    const tick=snap(at.tick,e), can=V.has('setTempo') && V.can('setTempo'), AR=window.MAPVocalArrange;
    const bar=VE.barAt(V.part,tick), marks=AR && AR.marks ? AR.marks() : null;
    const whyNot=can?'':'The tempo of this part can\'t be changed here';
    const T=window.MAPVocalTop.pure, SLASH=/^\s*(\d+)\s*\/\s*(\d+)\s*$/;
    const bpmOk=v=>/^\s*\d+([.,]\d+)?\s*$/.test(v) && T.parseBpm(v)!=null;
    const sigWords=v=>{ const m=SLASH.exec(v);if (!m || T.parseMeter(v)) return 'Two numbers with a slash, like 3/4 or 6/8';
      return +m[1]>=1 && +m[1]<=32 ? 'The second number: 1, 2, 4, 8, 16 or 32' : 'The first number: from 1 to 32'; };
    const bpmAt=()=>{ let b=120;for (const m of (marks && marks.tempo) || V.part.tempo || []) if (m.tick<=tick) b=m.bpm;return b; };
    const items=[
      {label:'Add Tempo Here…',on:can,why:whyNot,key:'',fn:()=>ask({title:'Tempo',fields:[{id:'bpm',label:'Beats a minute',value:String(Math.round(bpmAt()*100)/100)}],ok:'Add',
        check:is=>({ok:bpmOk(is('bpm')),words:T.bpmWords()})},v=>V.run('setTempo',{bpm:T.parseBpm(v.bpm),tick}))},
      {label:'Add Time Signature Here…',on:V.has('setMeter') && V.can('setMeter'),why:whyNot,key:'',fn:()=>ask({title:'Time signature',
        fields:[{id:'sig',label:'From bar '+(bar.bar+1),value:bar.num+'/'+bar.den}],ok:'Add',
        check:is=>({ok:!!T.parseMeter(is('sig')),words:sigWords(is('sig'))})},v=>V.run('setMeter',{...T.parseMeter(v.sig),bar:bar.bar}))},
      null,
      {label:'Show Tempo/Signature Lanes',on:V.has('tempoLanes'),check:!!(AR && AR.state().lanesOn),key:'',fn:()=>V.run('tempoLanes')},
      {label:'Play From Here',on:true,key:'',fn:()=>{ const s=secOf(tick);V.view.seek(s,{scroll:false});if (!endTell(s) && typeof playOn==='function' && !playOn()) window.MAPVocalHost.toggle(); }} // ((1.1.15) it only moved the playhead)
    ];
    V.menu(items,e,at);
  }
  // ((1.1.15) the song is over before the place asked for (the player's song is as long as its audio; the notes may go on): the
  // playhead stays at that end, and a word says why. sec: the place asked for, near: how much of a miss doesn't count
  function endTell(sec,near) {
    let end=NaN;
    try { end=+window.MAPVocalHost.end(); } catch {}
    if (!active() || !(end>0) || !(sec>end+(near || .05))) return false;
    const last=V.part.notes.reduce((m,n)=>Math.max(m,n.on+n.dur),0), at=Math.floor(end/60)+':'+String(Math.floor(end%60)).padStart(2,'0');
    const media=typeof tracks!=='undefined' && tracks.length ? 'audio' : 'video';
    say(secOf(last)>end+.05 && !(typeof scoreOnly==='function' && scoreOnly()) ? 'The song ends with its '+media+', at '+at : 'The song ends at '+at,3200);
    return true;
  }
  // … after a press in the ruler, once, when it is let go
  let onRuler=false;
  const rulerAt=e=>{ // (the canvas's x where e is in the ruler, else null)
    const G=V.G, h=V.head;
    if (!active() || !G || !h || !V.owns(e.target)) return null;
    const p=lpoint(e), x=p.x*G.r, y=p.y*G.r;
    return x>=G.x0 && x<=G.x0+G.aw && y>=h.y && y<G.y0 ? x : null;
  };
  document.addEventListener('pointerdown',e=>{ onRuler=e.button===0 && rulerAt(e)!=null; },{capture:true,passive:true});
  document.addEventListener('pointerup',e=>{
    if (!onRuler) return;
    onRuler=false;
    const G=V.G;
    if (!active() || !G) return;
    const x=Math.min(G.x0+G.aw,Math.max(G.x0,lpoint(e).x*G.r)), tick=Math.max(0,V.geo.tickAt(x));
    endTell(secOf(V.side.prefs.snapPlayhead===false || e.altKey ? tick : V.gridTick(tick)),4*G.r/G.pps);
  },{passive:true});

  function ctx(e,at) {
    if (!active()) return false;
    if (Date.now()-S.rightAt<600) { S.rightAt=0;return true; } // (the menu event of a right press that erased)
    if (at.zone==='ruler') { rulerMenu(e,at);return true; }
    const tool=V.tool();
    if (at.zone==='roll' && tool==='tlqVibrato') {
      const tick=snap(at.tick);
      V.menu([{label:'Paste',on:V.hasClip,key:keyText('Ctrl+V'),why:V.hasClip?'':'Copy some notes first',fn:()=>V.run('paste',{tick})}],e,at);
      return true;
    }
    return tool==='studioSplit' || TOOLS.some(t=>t.id===tool);
  }

  // ---- small windows of the editor's own
  const shut=d=>{ if (window.MAPMotion?.gone) MAPMotion.gone(d);else { if (d.open) d.close();d.remove(); } };
  // cross: a window with no buttons at its foot has the round cross; the others are left there, and by Esc. A press beside one does nothing
  function dialog(cls,title,cross) {
    if (V.floatsShut) V.floatsShut(); // (one thing at a time: no menu, card or other question stays behind it)
    const d=document.createElement('dialog');
    d.className='tq-dialog '+cls;
    d.setAttribute('aria-label',title);
    const h=document.createElement('h3');
    h.textContent=title;
    if (cross) {
      const head=document.createElement('header'), x=document.createElement('button');
      x.type='button';x.className='sw-x';x.title='Close (Esc)';x.setAttribute('aria-label','Close');
      x.innerHTML='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>';
      x.onclick=()=>shut(d);
      head.append(h,x);d.append(head);
    } else d.append(h);
    d.addEventListener('close',()=>shut(d));
    d.addEventListener('keydown',e=>e.stopPropagation());
    (document.getElementById('app') || document.body).append(d);
    return d;
  }
  /* a question with a box or two → done(what they say) at its blue button. ((1.1.15) check(is) → { ok, words, bad }, is(id): what a box
     says now. words stand under the box `under` (else under the last one) from the start: what is wanted, or what will come of it.
     Not ok: the button is gray, and the words turn red with what is typed (an empty box is not wrong yet; bad: when it is). The window used to close
     over a value it couldn't use, and what was typed was lost */
  function ask(o,done) {
    const d=dialog('tq-ask',o.title), form=document.createElement('form'), values={}, boxes={};
    form.method='dialog';
    if (o.text) { const p=document.createElement('p');p.textContent=o.text;form.append(p); }
    for (const f of o.fields) {
      const label=document.createElement('label'), cap=document.createElement('span');
      cap.textContent=f.label;
      const box=document.createElement('input');
      box.type='text';box.value=f.value || '';box.spellcheck=false;box.autocomplete='off';label.append(cap,box);
      box.dataset.field=f.id;boxes[f.id]=box;form.append(label);
    }
    const want=document.createElement('small'), under=boxes[o.under || o.fields[o.fields.length-1].id];
    want.className='sw-want';want.id='tqWant';want.setAttribute('aria-live','polite');
    under.after(want);under.setAttribute('aria-describedby','tqWant');
    const row=document.createElement('footer'), no=document.createElement('button'), yes=document.createElement('button');
    no.type='button';no.textContent='Cancel';no.onclick=()=>shut(d);
    yes.type='submit';yes.textContent=o.ok || 'OK';yes.className='tq-go';
    row.append(no,yes);form.append(row);d.append(form);
    form.onsubmit=e=>{
      e.preventDefault();
      if (yes.disabled) return;
      for (const f of o.fields) values[f.id]=boxes[f.id].value;
      shut(d);
      if (active()) done(values);
    };
    for (const f of o.fields) boxes[f.id].onkeydown=e=>{ if (e.key==='Enter' && !e.isComposing) { e.preventDefault();form.requestSubmit(); } };
    const look=typed=>{
      const c=o.check(id=>boxes[id].value), bad=!!typed && !c.ok && (c.bad ?? !!under.value.trim());
      yes.disabled=!c.ok;if (want.textContent!==c.words) want.textContent=c.words;
      want.classList.toggle('bad',bad);under.setAttribute('aria-invalid',String(bad));
    };
    form.addEventListener('input',look);look();
    d.showModal();
    const first=boxes[o.fields[0].id];
    first.focus();first.select();
    return d;
  }
  const count=n=>n===1?'1 note':n+' notes';
  const selectWith=()=>ask({title:'Select notes with',text:text('tlq.select','Notes whose phonemes or lyric hold this text are selected. Capital letters don\'t matter.'),
    fields:[{id:'phon',label:'Phonemes'},{id:'lyric',label:'Lyric'}],ok:'Select',
    check:is=>{ const ids=N.selectWith(V.part,is('lyric'),is('phon'));return {ok:!!ids && ids.length>0,bad:!!ids && !ids.length,words:!ids?'Type in one of the boxes, or in both':ids.length?'In '+count(ids.length):'In no note'}; }},v=>{
    const ids=N.selectWith(V.part,v.lyric,v.phon) || [];
    V.select(ids);
    say(count(ids.length)+' selected',1600);
    if (ids.length) V.revealNote(ids[0]);
  });
  const replace=field=>ask({title:field==='lyric'?'Replace lyrics':'Replace phonemes',
    text:V.selection.length ? 'In the selected notes.' : 'In every note of this part.',
    fields:[{id:'find',label:'Find',value:field==='lyric'?'-':''},{id:'to',label:'Replace with',value:field==='lyric'?'+':''}],ok:'Replace',under:'find',
    check:is=>{
      if (field==='phon' && caps().phonemes===false) return {ok:false,bad:true,words:why('phonemes','This singer has no typed phonemes')};
      const what=is('find'), scope=V.selection.length ? new Set(V.selection) : null;
      const n=what ? V.part.notes.filter(x=>(!scope || scope.has(x.id)) && String(x[field] || '').includes(what)).length : 0;
      return {ok:n>0,bad:!!what && !n,words:!what?'Capital letters matter here':n?'In '+count(n):'In no note'};
    }},v=>{
    const ops=N.replaceText(V.part,V.selection,field,v.find,v.to);
    if (!ops.length) return; // (the same text again: nothing to change)
    V.apply(ops,field==='lyric'?'Replace lyrics':'Replace phonemes');
    say('Changed '+count(ops.length),1600);
  });
  function connect() {
    const ops=N.connectTo(V.part,V.selection);
    if (!ops.length) return say(V.selection.length<2 ? 'Select two notes or more' : 'The selected notes already meet',1800);
    V.apply(ops,'Connect notes');
  }
  function splitEdge(mode) {
    const ops=N.splitEdge(V.part,V.selection,mode,V.snapStep(0));
    if (!ops.length) return say(V.selection.length ? 'The selected notes are too short for that on this grid' : 'Select the notes first',2200);
    V.apply(ops,'Split notes');
  }
  function splitByPhonemes() {
    if (caps().phonemes===false) return say(why('phonemes','This singer has no typed phonemes'),2600);
    const plan=N.phonemePieces(V.part,V.selection), s=V.session;
    if (!plan.length) return say('Type the phonemes of the selected notes first (two or more each)',2600);
    if (V.holding) return say(V.holdWhy,1600);
    const open=!!s.begin;
    if (open) s.begin('Split by phonemes');
    try {
      for (const p of plan) {
        for (const at of p.at.slice().reverse()) s.apply([{t:'split',id:p.id,at}],'Split by phonemes');
        const pieces=V.part.notes.filter(n=>n.on>=p.on && n.on<p.end).sort((a,b)=>a.on-b.on);
        s.apply(pieces.slice(0,p.symbols.length).map((n,i)=>({t:'set',id:n.id,f:{lyric:p.symbols[i],phon:p.symbols[i]}})),'Split by phonemes');
      }
    } catch {}
    if (open) try { s.end(); } catch {}
  }

  // ---- the Shortcut list
  /* 'Ctrl + Shift + S or F6', 'Shift + Drag a point' → the keys each on a small cap, as on the Settings page and in the search
     window; the rest (and the signs between them) as words */
  const KEY=/^(Ctrl|Control|Cmd|Shift|Alt|Option|Tab|Esc|Escape|Enter|Delete|Space|Home|End|F\d+|[A-Z0-9])$/, ARROW={Up:'↑',Down:'↓',Left:'←',Right:'→'};
  function keyCaps(words) {
    const out=document.createElement('span');
    out.className='tq-caps';
    for (const bit of String(words).split(/( \+ | \/ | or (?=Ctrl|Control|Cmd|Shift|Alt|Option))/)) {
      if (!KEY.test(bit) && !ARROW[bit]) { out.append(bit);continue; }
      const cap=document.createElement('kbd');cap.textContent=ARROW[bit] || bit;out.append(cap);
    }
    return out;
  }
  function shortcutRows() {
    const k=s=>V.keyText(s).replace(/\+/g,' + '); // (a key gets a cap of its own, what the mouse does stays words: keyCaps() above)
    return [
      ['File',[[k('Ctrl+N'),'New'],[k('Ctrl+O'),'Open'],[k('Ctrl+S'),'Save the project'],[k('Ctrl+Shift+S'),'Save as'],[k('Ctrl+Shift+I'),'Import'],
        [k('Ctrl+Z'),'Undo'],[k('Ctrl+Y')+' or '+k('Ctrl+Shift+Z'),'Redo']]],
      ['Editing',[[k('Ctrl+C'),'Copy'],[k('Ctrl+X'),'Cut'],[k('Ctrl+V'),'Paste at the playhead'],[k('Ctrl+A'),'Select all'],['Delete','Delete the selection'],
        [k('Ctrl+Click'),'Add a note to the selection or take it out'],[k('Shift+Click'),'Select every note up to this one'],['Esc','Let go of the selection'],
        [k('Ctrl+Shift+D'),'Duplicate the selected notes'],[k('Ctrl+G'),'Snap the selected notes to the grid'],[k('Ctrl+T'),'Transpose'],[k('Ctrl+M'),'Mute the selected notes'],
        [k('Ctrl+F'),'Find and replace']]],
      ['View',[[k('Ctrl+W'),'Show or hide the phoneme lane'],[k('Ctrl+P'),'Show or hide the pitch line'],[k('Ctrl+B'),'Note settings'],[k('Ctrl+Tab'),'Back to the part edited before'],
        [k('Ctrl+K'),'Find a command'],
        ['F6','To the buttons of the next part of the editor (Shift + F6: the one before)'],['Tab','On a button: the next one']]],
      ['Tools',[['Z','Select'],['X','Note'],['C','Split'],['V','Vibrato'],['B','Blur, and back to the tool before'],['1','Pitch Draw'],['2','Pitch Points'],['3','Volume Draw'],['4','Volume Points']]],
      ['Piano roll',[['Double click (Select)','Make a note'],['Drag (Note)','Make a note as long as the drag'],['Double click a note','Type its lyric'],
        ['Tab / Shift + Tab','The next or the previous note, also while typing a lyric'],['Enter','Type the lyric of the selected note, or take the typed one'],['Esc','Leave the lyric as it was'],
        ['Up / Down','A semitone up or down'],[k('Ctrl+U')+' / '+k('Ctrl+D'),'An octave up or down (also Shift + Up / Down)'],
        [k('Ctrl+Shift+Right')+' / Left','Shift the lyrics to the next or the previous note'],[k('Ctrl+L'),'Insert lyrics'],
        [V.keyText('Alt + Drag'),'Move or resize without the grid'],['Shift + Drag','Move in pitch only'],[k('Ctrl+Drag'),'Move in time only'],['Right click','The menu of the note or the place']]],
      ['Pitch and volume',[['Drag','Draw by hand'],['Shift + Drag','A straight line from where the drag began'],['Right drag','Erase back to the singer\'s own line'],
        [k('Ctrl+Drag'),'Choose a time range to copy, cut or clear'],['Double click (Points)','Add a point and drag it'],['Drag a point','Move the selected points'],
        ['Drag an empty place (Points)','Select the points in the box'],[k('Ctrl+Click')+' a point','Add it to the selection or take it out'],['Right click a point','Delete it'],
        ['Shift + Drag a point','Up and down only'],[V.keyText('Alt + Drag (Volume Points)'),'Scale the selected points about their middle'],[k('Alt+S'),'Fewer points for the same line']]],
      ['Blur tool',[['Drag over a curve','Smooth it'],[V.keyText('Alt + Wheel'),'Brush size']]],
      ['Vibrato tool',[['Double click a note','Add a vibrato'],['Click a note','Select it'],[k('Ctrl+Click'),'Add it to the selection or take it out'],['Right click the zone','Remove the vibrato'],
        ['Drag a dial','Fade in, depth, rate or fade out'],['Drag the zone or its left edge','Move where the vibrato starts'],['Delete','Remove the vibrato of the selected notes']]],
      ['Ruler',[['Click or drag','Move the playhead'],['Right click','Add a tempo or a time signature']]],
      ['View and playback',[[k('Ctrl+Wheel'),'Zoom in time'],['Shift + Wheel','Scroll in time'],['Wheel','Scroll the rows'],['Middle drag','Move the view'],
        ['Space','Play or pause'],[k('Ctrl+Space'),'Stop'],['Home','To the beginning'],['End','To the end'],['Left / Right','The playhead a grid step back or on'],[k('Alt+L'),'Loop']]]
    ];
  }
  function shortcutList() {
    if (document.querySelector('.tq-keys[open]')) return true;
    const d=dialog('tq-keys','Shortcut list',true), box=document.createElement('div');
    box.className='tq-keylist';box.tabIndex=0;
    for (const [name,rows] of shortcutRows()) {
      const h=document.createElement('h3');h.textContent=name;box.append(h);
      for (const [keys,what] of rows) {
        const row=document.createElement('div'), b=document.createElement('span');
        b.textContent=what;row.append(keyCaps(keys),b);box.append(row);
      }
    }
    d.append(box);d.showModal();box.focus();
    return true;
  }

  // ---- the commands (the menus, the command search and the keys run them)
  const COMMANDS=[
    ['selectNotesWith','Select Notes With…',()=>{ selectWith();return true; },()=>V.part.notes.length>0],
    ['replaceLyrics','Replace Lyrics…',()=>{ replace('lyric');return true; },()=>V.part.notes.length>0],
    ['replacePhonemes','Replace Phonemes…',()=>{ replace('phon');return true; },()=>V.part.notes.length>0],
    ['inputLyricsWords','Insert Lyrics…',()=>V.run('insertLyrics'),()=>V.selection.length>0], // (its name from when it was a window of its own)
    ['connectNotes','Connect Notes',()=>{ connect();return true; },()=>V.selection.length>1],
    ['splitByPhonemes','Split by Phonemes',()=>{ splitByPhonemes();return true; },()=>V.selection.length>0],
    ['splitStart','Split a Grid Step off the Start',()=>{ splitEdge('start');return true; },()=>V.selection.length>0],
    ['splitEnd','Split a Grid Step off the End',()=>{ splitEdge('end');return true; },()=>V.selection.length>0],
    ['splitBoth','Split a Grid Step off Both Ends',()=>{ splitEdge('both');return true; },()=>V.selection.length>0],
    ['removeVibrato','Remove Vibrato',()=>{ if (!vibRemove()) say('No vibrato on the selected notes',1600);return true; },()=>!!caps().vibrato],
    ['shortcutList','Shortcut List',shortcutList,()=>true]
  ];
  // for the command search (studio.js) and the bar (the look): what is here now
  function commands() {
    if (!active()) return [];
    /* everything in the menus, and what only the right-click menus have: [name, run, icon, key, other words that find it, can it
       run now, why not] */
    const clean=k=>{ const [a]=V.keyText(k.replace(/, .*/,'')).split(','); return a.replace(/\b(Right|Left|Up|Down)$/,d=>ARROW[d]).replace('Escape','Esc'); };
    const top=window.MAPVocalTop?.commands ? window.MAPVocalTop.commands() : [];
    const list=[], known=new Set(); // (what stands in two menus is named once)
    for (const c of top) { const name='Editor / '+c.label;if (!known.has(name)) { known.add(name);list.push([name,c.go,'tabSettings',clean(c.key),c.menu,c.on,c.why]); } }
    for (const c of COMMANDS) {
      const name='Editor / '+c[1].replace('…','');let on=false;
      if (known.has(name)) continue;
      try { on=!!c[3](); } catch {}
      list.push([name,()=>V.run(c[0]),'tabSettings','','',on,c[0]==='removeVibrato'?why('vibrato','This singer has no vibrato settings on a note'):'Select the notes first']);
    }
    for (const [id,k] of ORDER) { const t=toolOf(id);if (t) list.push(['Editor tool / '+(t.tlqLabel || t.label),()=>setTool(id),'tabSettings',k]); }
    for (const s of N.snaps) { // (the finer grids of the tool bar's list, which the View menu doesn't have)
      const name='Editor / Piano Roll / Grid / '+s.label;
      if (!known.has(name)) list.push([name,()=>{ V.grid=s.id; },'tabSettings','','View']);
    }
    return list;
  }
  const NAMES={select:'Select',draw:'Note',pitchPoints:'Pitch Points'};
  function toolOf(id) {
    const t=id==='studioSplit' ? splitTool : TOOLS.find(x=>x.id===id);
    if (t) return t;
    const c=CUR() && CUR().tools && CUR().tools[id];
    return NAMES[id] ? {id,label:NAMES[id],tlqLabel:NAMES[id],own:c || null} : null;
  }
  // the tools in the reference editor's order: { id, label, key, group, enum }
  const toolList=()=>ORDER.map(([id,k,en])=>{ const t=toolOf(id);return t && {id,label:t.tlqLabel || t.label,key:k,enum:en,
    group:['select','draw','studioSplit','tlqVibrato','tlqBlur'].includes(id)?'edit':id==='tlqVol' || id==='tlqVolPoints'?'volume':'pitch',button:id!=='tlqLock'}; }).filter(Boolean);

  // ---- on and off with the Studio layout
  const EXT={
    key, ctx, menu:noteMenu, resizeAlone:true,
    toolAs:{pitchCurves:'tlqPitch'}, // (Alt+4, the menus and the side bar's Draw: the drawing tool that has a button to light up)
    free:e=>!!e.altKey,
    dragMode(e,m) {
      const c=ctrl(e), s=!!e.shiftKey, a=!!e.altKey;
      if (a && !c && !s) return {axis:'',snap:false,dup:false,fine:0};
      return m;
    },
    // Note tool: a plain click draws nothing; a double-click or a drag does
    drawKeep(d) {
      if (V.tool()!=='draw') return true;
      const cell=Math.abs(V.geo.xOf(d.on+d.step)-V.geo.xOf(d.on)), now=Date.now(), was=S.drew;
      if (d.far>.15*cell) { S.drew=null;return true; }
      if (was && now-was.at<450 && Math.abs(d.x0-was.x)<6*r() && d.key===was.key) { S.drew=null;return true; }
      S.drew={at:now,x:d.x0,key:d.key};
      return false;
    }
  };
  const sheet=document.createElement('link');
  sheet.rel='stylesheet';sheet.href=studioFile('studio-tlq-tools.css');
  const under={id:'tlqRange',order:50,paint:paintRange};
  let underReg=null;
  // Pitch Draw stands in the bar for the editor's own Pitch Control Curves mode (the same job; what asks for that mode gets this one: EXT.toolAs)
  function barOnly(own) { const t=CUR() && CUR().tools && CUR().tools.pitchCurves;if (t) { if (own) delete t.bar;else t.bar=false; } }
  function setEnabled(on) {
    on=!!on;
    if (S.on===on) return;
    S.on=on;
    if (on) {
      if (!sheet.isConnected) document.head.append(sheet);
      barOnly(false);
      for (const t of TOOLS) V.registerTool(t);
      V.registerTool(splitTool);
      for (const c of COMMANDS) V.registerCommand(c[0],c[2],c[3]);
      V.ext=EXT;
      if (V.tool()==='pitchCurves') V.tool('tlqPitch');
      underReg=V.registerUnder(under);
    } else {
      if (V.ext===EXT) V.ext=null;
      barOnly(true);
      for (const t of TOOLS) V.unregisterTool(t.id);
      for (const c of COMMANDS) V.unregisterCommand(c[0]);
      if (underReg) underReg.remove();
      underReg=null;S.range=null;S.vsel.clear();
    }
  }
  V.on('tool',id=>{
    if (id!==S.now) { S.prev=S.now || 'select';S.now=id; }
    const k=id==='tlqBlur' ? '' : kindOfTool(id);
    if (k) S.lastCurve=k;
    S.vib=S.vibAt=null;S.hover=null;
  });
  V.on('view',vibSay);V.on('change',vibSay);
  // (the pointer left the roll: the brush's ring, the light on a zone and the words of a dial stayed there)
  document.addEventListener('pointerover',e=>{ if (S.on && (S.hover || S.vib || S.vibAt) && !V.owns(e.target) && !V.busy()) S.hover=S.vib=S.vibAt=null; },{passive:true});
  V.on('part',()=>{ const c=V.choice;if (c && S.parts[S.parts.length-1]!==c) { S.parts.push(c);if (S.parts.length>8) S.parts.shift(); } S.range=null;S.vsel.clear();S.vib=S.vibAt=null; });
  V.on('mode',on=>{ if (!on) { S.range=null;S.vsel.clear();S.parts=[]; } });
  V.on('dblclick',o=>{
    if (!active() || V.tool()!=='tlqVibrato' || !o || !o.at || !o.at.note || o.at.zone!=='roll') return;
    if (!vibHit(o.at)) vibAdd(o.at.note);
  });
  new MutationObserver(()=>setEnabled(root.classList.contains('studio'))).observe(root,{attributes:true,attributeFilter:['class']});
  setEnabled(root.classList.contains('studio'));

  window.MAPStudioTlqTools={
    get enabled() { return S.on; }, setEnabled, splitTool, commands, tools:toolList, snaps:N.snaps, shortcutList, shortcutRows,
    get range() { return span(); }, set range(v) { S.range=v && v.length===2 ? {a:v[0],b:v[1]} : null; },
    get brush() { return S.radius; }, set brush(v) { S.radius=Math.min(120,Math.max(8,+v || 25)); },
    get volumePoints() { return [...S.vsel]; }, get clip() { return S.clip; },
    endTell,
    _test:{S,KIND,lockOps,vibHit,vibHints,zoneOf,key}
  };
})();
