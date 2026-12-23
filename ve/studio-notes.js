// The desktop inspector plans ordinary vocaledit.js operations. It never
// mutates the live part or a singer's private data. A batch is one undo step.
(function studioNotes() {
  'use strict';
  const minimum=part=>Math.max(1,Math.round((part.tpq || 480)/16));
  const byTime=(a,b)=>a.on-b.on || a.key-b.key;
  const ordered=part=>part.notes.slice().sort(byTime);
  const set=(note,f)=>({t:'set',id:note.id,f});
  const keyName=key=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][key%12]+(Math.floor(key/12)-1);
  function selected(part,ids) {
    const wanted=new Set(ids);
    return part.notes.filter(n=>wanted.has(n.id)).sort(byTime);
  }

  // A literal search. Neither a lyric nor a replacement is code or a regular
  // expression. In particular '$&' and '-' must be written exactly as typed.
  function search(part,field,query,replace,settings={}) {
    if (!query || !['lyric','phon'].includes(field)) return {ids:[],ops:[]};
    const ids=[], ops=[];
    const literal=query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const re=new RegExp(settings.exact?'^(?:'+literal+')$':literal,settings.matchCase?'gu':'giu');
    const scope=settings.ids?new Set(settings.ids):null;
    for (const n of part.notes) {
      if (scope && !scope.has(n.id)) continue;
      const value=String(n[field] || '');
      re.lastIndex=0;
      if (!re.test(value)) continue;
      ids.push(n.id);
      const next=value.replace(re,()=>replace);
      if (next!==value) ops.push(set(n,{[field]:next}));
    }
    return {ids,ops};
  }

  // Only connect neighboring selected notes. Never bridge an unselected
  // syllable, shorten a note, or change notes in a chord.
  function connect(part,ids) {
    const selectedIds=new Set(ids), notes=ordered(part), ops=[];
    let priorEnd=-Infinity;
    for(let i=0;i+1<notes.length;i++) {
      const a=notes[i], b=notes[i+1];
      if (selectedIds.has(a.id) && selectedIds.has(b.id) && priorEnd<=a.on &&
          a.on+a.dur<b.on && notes[i+2]?.on!==b.on && b.on-a.on>=minimum(part)) {
        ops.push(set(a,{dur:b.on-a.on}));
      }
      priorEnd=Math.max(priorEnd,a.on+a.dur);
    }
    return ops;
  }

  // Quantize the chosen edge(s) by a fraction of the distance to a grid line.
  // Shared boundaries move as a unit. The core resolves overlaps by trimming
  // notes, so leave imported chords and already overlapping notes untouched.
  function quantize(part,ids,edge,amount,snap) {
    if (!['start','end','both'].includes(edge) || !Number.isFinite(amount) || amount<=0) return [];
    const wanted=new Set(ids), notes=ordered(part), min=minimum(part), ops=[];
    const toward=t=>Math.round(t+(snap(t)-t)*Math.min(1,amount));
    let priorEnd=0;
    const movable=notes.map((n,i)=>{
      const end=n.on+n.dur;
      const ok=wanted.has(n.id) && n.dur>=min && n.on>=priorEnd && end<=(notes[i+1]?.on ?? Infinity);
      priorEnd=Math.max(priorEnd,end);
      return ok;
    });
    let left=0;
    for(let i=0;i<notes.length;i++) {
      const note=notes[i], originalEnd=note.on+note.dur, next=notes[i+1];
      if (!movable[i]) { left=Math.max(left,originalEnd);continue; }
      const on=edge==='end'?note.on:Math.max(left,Math.min(originalEnd-min,toward(note.on)));
      let right=next?.on ?? Infinity;
      if (edge==='both' && movable[i+1] && next.on===originalEnd)
        right=next.on+next.dur-min;
      const end=edge==='start'?originalEnd:Math.min(right,Math.max(on+min,toward(originalEnd)));
      if (!Number.isFinite(on+end) || end-on<min) { left=originalEnd;continue; }
      if (on!==note.on || end!==originalEnd) ops.push(set(note,{on,dur:end-on}));
      left=end;
    }
    return ops;
  }

  function split(part,note,tick) {
    if (!note || !Number.isFinite(tick)) return [];
    const at=Math.round(tick), min=minimum(part);
    if (at-note.on<min || note.on+note.dur-at<min) return [];
    return [{t:'split',id:note.id,at}];
  }

  // Rate in Hz, depth in semitones and onset/fades in seconds, matching the
  // existing Notes Panel. Restrict presets to fields supported by this voice.
  const vibratoPresets={
    gentle:{depth:.22,rate:5.1,start:.28,fadeIn:.14,fadeOut:.08},
    natural:{depth:.42,rate:5.5,start:.21,fadeIn:.12,fadeOut:.09},
    wide:{depth:.72,rate:5.8,start:.15,fadeIn:.10,fadeOut:.08}
  };
  // preset: one of these names, or the values themselves (the Studio's own list: studio-tlq-params.js VIBRATOS)
  function vibrato(notes,preset,seconds,fields) {
    const values=typeof preset==='string'?vibratoPresets[preset]:preset;
    if (!values) return [];
    const ops=[];
    for (const note of notes) {
      const length=seconds(note.on+note.dur)-seconds(note.on);
      if (!(length>=.22) || /^(?:[-+]|br|sil|pau|r)$/i.test((note.lyric||'').trim())) continue;
      const vib={...note.vib};
      for (const field of Object.keys(vibratoPresets.natural)) {
        const v=values[field];
        if (!Number.isFinite(v) || (fields && !fields.includes(field))) continue;
        vib[field]=field==='start'?Math.min(v,length*.42):
          field==='fadeIn'||field==='fadeOut'?Math.min(v,length*.24):v;
      }
      if (Object.keys(vib).length) ops.push(set(note,{vib}));
    }
    return ops;
  }
  // The vibrato presets are listed in two places (the Pitch page, the Vibrato tool card): one choice, shown by both lists.
  let presetLists=[];
  function presetList(select) {
    if (presetLists.length) select.value=presetLists[0].value;
    presetLists=presetLists.filter(s=>s.isConnected).concat(select);
    select.addEventListener('change',()=>{ for (const s of presetLists) s.value=select.value; });
  }
  // ((tlq-tools) The commands of the Studio editor in the reference editor's style, as plans of
  // ordinary operations. All of them are plain arithmetic on a part.

  // Connect Notes: each selected note reaches the next selected one. It
  // closes gaps and removes overlaps, and stops at an unselected note between.
  function connectTo(part,ids) {
    const chosen=selected(part,ids), all=ordered(part), ops=[];
    for(let i=0;i+1<chosen.length;i++) {
      const a=chosen[i], b=chosen[i+1];
      let end=b.on;
      for (const n of all) if (n.on>a.on && n.on<end && n.id!==b.id) { end=n.on;break; }
      const dur=end-a.on;
      if (dur>=1 && dur!==a.dur) ops.push(set(a,{dur}));
    }
    return ops;
  }

  // Note Splitting: cut one grid cell off the start, the end or both. A note
  // no longer than a cell (two for both) is left alone. The later split comes
  // first so that the note keeps its id for the earlier one.
  function splitEdge(part,ids,mode,cell) {
    const ops=[], c=Math.max(1,Math.round(cell));
    if (!['start','end','both'].includes(mode)) return ops;
    for (const n of selected(part,ids)) {
      if (n.dur<=c || (mode==='both' && n.dur<=2*c)) continue;
      if (mode!=='start') ops.push({t:'split',id:n.id,at:n.on+n.dur-c});
      if (mode!=='end') ops.push({t:'split',id:n.id,at:n.on+c});
    }
    return ops;
  }

  // Split by Phonemes: a note with typed phonemes becomes one piece for each.
  // times(note) may give each phoneme's start in ticks; else equal pieces.
  function phonemePieces(part,ids,times) {
    const out=[], min=minimum(part);
    for (const n of selected(part,ids)) {
      const symbols=String(n.phon || '').trim().split(/\s+/).filter(Boolean);
      if (symbols.length<2 || n.dur<symbols.length*min) continue;
      let at=typeof times==='function' ? times(n,symbols) : null;
      if (!Array.isArray(at) || at.length!==symbols.length) at=symbols.map((_,i)=>n.on+Math.round(n.dur*i/symbols.length));
      at=at.map(Math.round);
      let ok=at[0]<=n.on;
      for(let i=1;i<at.length;i++) if (at[i]-(i>1?at[i-1]:n.on)<min || n.on+n.dur-at[i]<min) ok=false;
      if (!ok) at=symbols.map((_,i)=>n.on+Math.round(n.dur*i/symbols.length));
      out.push({id:n.id,on:n.on,end:n.on+n.dur,symbols,at:at.slice(1)});
    }
    return out;
  }

  // Select Notes With: a note is chosen when its lyric holds the lyric text
  // or its phonemes hold the phoneme text, whatever the case of the letters.
  function selectWith(part,lyric,phon) {
    const l=String(lyric || '').trim().toLowerCase(), p=String(phon || '').trim().toLowerCase();
    if (!l && !p) return null;
    return part.notes.filter(n=>(l && String(n.lyric || '').toLowerCase().includes(l)) ||
      (p && String(n.phon || '').toLowerCase().includes(p))).map(n=>n.id);
  }

  // Replace: every place the text occurs, exactly as typed, in the selected
  // notes or in all of them when none is selected.
  function replaceText(part,ids,field,find,replacement) {
    if (!find || !['lyric','phon'].includes(field)) return [];
    const scope=ids && ids.length ? new Set(ids) : null, ops=[];
    for (const n of part.notes) {
      if (scope && !scope.has(n.id)) continue;
      const value=String(n[field] || '');
      if (!value || !value.includes(find)) continue;
      const next=value.split(find).join(String(replacement ?? ''));
      if (next!==value) ops.push(set(n,{[field]:next}));
    }
    return ops;
  }

  // The notes that start inside a stretch of time.
  const notesIn=(part,from,to)=>part.notes.filter(n=>n.on>=from && n.on<to).map(n=>n.id);

  // A new vibrato in the proportions of the reference editor's default: it starts 40%
  // into the note, a period of 175 ms, a quarter of a semitone deep, and fades
  // over 15% of its own length. Null when the note is too short for one.
  function vibratoNew(length,fields) {
    if (!(length*.6>=.1)) return null;
    const span=length*.6, period=Math.min(.175,span);
    const all={start:length*.4,rate:Math.round(10/period)/10,depth:.25,fadeIn:span*.15,fadeOut:span*.15};
    const vib={};
    for (const [k,v] of Object.entries(all)) if (!fields || fields.includes(k)) vib[k]=Math.round(v*1000)/1000;
    return vib;
  }
  // One dial of the Vibrato tool dragged sideways by so many milliseconds of
  // the roll: the rate's period by 2/3 ms a ms, the depth by 1/300 of a
  // semitone, a fade by 1/6 % of the vibrato's length; the two fades together
  // never take more than all of it.
  function vibratoDial(vib,dial,ms,length) {
    const v={...vib}, span=Math.max(.001,length-(v.start || 0));
    if (dial==='rate') {
      const period=Math.min(500,Math.max(100,1000/(v.rate || 5.5)-ms*2/3));
      v.rate=Math.round(10000/period)/10;
    } else if (dial==='depth') v.depth=Math.round(Math.min(2,Math.max(0,(v.depth || 0)+ms/300))*1000)/1000;
    else if (dial==='fadeIn' || dial==='fadeOut') {
      const other=dial==='fadeIn'?'fadeOut':'fadeIn';
      const share=Math.min(1,Math.max(0,(v[dial] || 0)/span+ms/600));
      v[dial]=Math.round(share*span*1000)/1000;
      if (share+(v[other] || 0)/span>1) v[other]=Math.round((1-share)*span*1000)/1000;
    } else if (dial==='start') v.start=Math.round(Math.min(Math.max(0,length-.05),Math.max(0,(v.start || 0)+ms/1000))*1000)/1000;
    return v;
  }

  // A straight run of values on a grid of ticks, both ends included.
  function ramp(t0,v0,t1,v1,step) {
    const s=Math.max(1,Math.round(step)), out=[];
    if (t1<t0) { [t0,t1,v0,v1]=[t1,t0,v1,v0]; }
    const a=Math.round(t0/s), b=Math.round(t1/s);
    for(let i=a;i<=b;i++) out.push([i*s,b===a?v1:v0+(v1-v0)*(i-a)/(b-a)]);
    return out;
  }
  // The Blur tool's brush on a series of evenly spaced values: each value
  // inside the brush goes part of the way to the weighted mean of its
  // neighbors (six to each side), most at the middle of the brush and not at
  // all at its rim. weight(i) is 1 at the center and 0 at the rim or outside.
  function blur(values,weight,strength=.35) {
    const n=values.length, out=values.slice();
    const g=[];for(let k=-6;k<=6;k++) g.push(Math.exp(-k*k/18));
    for(let i=0;i<n;i++) {
      const w=Math.min(1,Math.max(0,weight(i)));
      if (!(w>0) || values[i]==null) continue;
      let sum=0,total=0;
      for(let k=-6;k<=6;k++) { const v=values[i+k]; if (v==null) continue; sum+=v*g[k+6];total+=g[k+6]; }
      if (total>0) out[i]=values[i]+(sum/total-values[i])*strength*w;
    }
    return out;
  }
  // Copy of a stretch of a curve: the values on a grid, counted from its
  // start, with the places where nothing is drawn left out.
  function curveClip(value,from,to,step) {
    const s=Math.max(1,Math.round(step)), pts=[];
    for(let t=from;t<=to;t+=s) { const v=value(t); if (v!=null && Number.isFinite(v)) pts.push([t-from,v]); }
    return {length:to-from,pts};
  }
  // Scale chosen values about their mean by a drag of so many pixels.
  function scaleAbout(values,pixels) {
    if (!values.length) return [];
    const mean=values.reduce((a,b)=>a+b,0)/values.length;
    const factor=Math.min(8,Math.max(.05,Math.exp(pixels/120)));
    return values.map(v=>mean+(v-mean)*factor);
  }
  // The Studio editor's Snap list: shares of a quarter note as the reference editor
  // lists them, written as shares of a whole note for the grid.
  const snaps=[1,2,4,8,16,32,3,6,12,24,48,96,5,10,20,40,80,160].map(n=>({id:'1/'+4*n,label:'1/'+4*n,ticks:480/n}));

  const api={keyName,selected,search,connect,quantize,split,vibrato,presetList,
    connectTo,splitEdge,phonemePieces,selectWith,replaceText,notesIn,
    vibratoNew,vibratoDial,ramp,blur,curveClip,scaleAbout,snaps};
  if (typeof module==='object' && module.exports) module.exports=api;
  if (typeof window!=='undefined') window.MAPStudioNotes=api;
})();
