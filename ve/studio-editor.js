// The Studio layout's properties column. All edits go through the live vocal session
// so the roll, score, undo stack, and format adapters see the same change.
(function studioEditor() {
  'use strict';
  const V=window.MAPVocalUI, N=window.MAPStudioNotes, engine=window.MAPVocalEdit;
  if (!STUDIO_HERE || !V || !N || !engine) return;
  const root=document.documentElement;
  const dock=document.createElement('aside');
  dock.id='stInspector';
  dock.hidden=true;
  dock.setAttribute('aria-label','Vocal editor properties');
  const icon=path=>'<svg viewBox="0 0 20 20" aria-hidden="true">'+path+'</svg>';
  const sideIcon=icon('<rect x="2" y="3" width="16" height="14" rx="3"/><path d="M8 3v14"/>');
  const findIcon=icon('<circle cx="8.5" cy="8.5" r="5.7"/><path d="m13 13 4.4 4.4"/>');
  const doneIcon=icon('<path d="m3 11 4 4L17 5"/>');
  const undoIcon=icon('<path d="M3 9h9a5 5 0 1 1 0 10H8M3 9l5-5M3 9l5 5" transform="translate(0 -1)"/>');
  const blade='<circle cx="5" cy="5" r="2.6"/><circle cx="5" cy="15" r="2.6"/><path d="M7 7l10 10M7 13 17 3"/>';
  dock.innerHTML=`
    <header>
      <button id="stFoldInspector" title="Hide sidebar" aria-label="Hide sidebar" aria-expanded="true" aria-controls="stEditBody">${sideIcon}</button>
      <strong>Editor</strong>
      <button id="stEditorDone" title="Return to the player" aria-label="Done">${doneIcon}<span>Done</span></button>
    </header>
    <div id="stEditBody">
      <div class="se-tabs" role="tablist" aria-label="Inspector">
        <button role="tab" id="stTabNotes" aria-selected="true" aria-controls="stNoteTools">${icon('<path d="M7 14V5l10-2v9M7 8l10-2"/><ellipse cx="4.5" cy="14.5" rx="2.5" ry="2"/><ellipse cx="14.5" cy="12.5" rx="2.5" ry="2"/>')}Notes</button>
        <button role="tab" id="stTabPitch" aria-selected="false" aria-controls="stPitchTools" tabindex="-1">${icon('<path d="M2 12c3 0 3-7 6-7s3 10 6 10 3-7 5-7"/>')}Pitch</button>
        <button role="tab" id="stTabFind" aria-selected="false" aria-controls="stFindTools" title="Find and replace (Ctrl+F)" tabindex="-1">${findIcon}Find</button>
      </div>
      <div class="se-scroll">
        <section class="se-overview">
          <div class="se-line"><strong id="stPartName"></strong><button id="stFit" title="Zoom to the whole part">Fit</button></div>
          <canvas id="stPartMap" tabindex="0" role="slider" aria-label="Piano roll position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" title="Click or drag to move the piano roll"></canvas>
          <div class="se-line"><span id="stNoteCount"></span><button id="stChooseNotes">Select all</button></div>
        </section>
        <div role="tabpanel" id="stNoteTools" aria-labelledby="stTabNotes">
          <details open><summary>Selected note<span id="stNoteKey"></span></summary>
            <div class="se-content">
              <div id="stNoNote" class="st-fold" hidden></div>
              <label>Lyric<input type="text" id="stNoteLyric" autocomplete="off" spellcheck="false" aria-label="Note lyric"></label>
              <label>Phonemes<input type="text" id="stNotePhon" autocomplete="off" placeholder="Automatic" spellcheck="false" aria-label="Note phonemes"></label>
              <div class="se-line st-fold" id="stNoteSpan"><span></span><output></output></div>
              <div class="se-grid" id="stTranspose" aria-label="Transpose in semitones">
                <button data-command="octaveDown" title="Down an octave">−12</button>
                <button data-command="down" title="Down a semitone">−1</button>
                <button data-command="up" title="Up a semitone">+1</button>
                <button data-command="octaveUp" title="Up an octave">+12</button>
              </div>
              <div class="se-grid">
                <button id="stConnect" title="Extend adjacent selected notes to close the gaps">Connect</button>
                <button data-command="split" title="Split selected notes in half">Split</button>
                <button data-command="merge" title="Merge selected notes">Merge</button>
              </div>
            </div>
          </details>
          <details open><summary>Quantize</summary>
            <div class="se-content">
              <div id="stEdge" class="se-grid se-choices" role="group" aria-label="Edges to quantize">
                <button data-edge="start" aria-pressed="false">Start</button>
                <button data-edge="end" aria-pressed="false">End</button>
                <button data-edge="both" aria-pressed="true">Both</button>
              </div>
              <label class="se-strength">Strength<output for="stQAmount" id="stQLabel">100%</output>
                <input id="stQAmount" type="range" min="1" max="100" step="1" value="100">
              </label>
              <button id="stQuantize" class="se-accent">Apply to grid</button>
            </div>
          </details>
          <details open><summary>Lyrics</summary>
            <div class="se-content">
              <button data-command="insertLyrics">Insert lyrics…</button>
              <div class="se-grid"><button data-command="lyricsLeft" title="Shift lyrics earlier">← Shift</button><button data-command="lyricsRight" title="Shift lyrics later">Shift →</button></div>
            </div>
          </details>
        </div>
        <div role="tabpanel" id="stPitchTools" aria-labelledby="stTabPitch" hidden>
          <details open><summary>Pitch curve</summary>
            <div class="se-content">
              <div class="se-grid"><button data-tool="pitchPoints">Points</button><button data-tool="tlqPitch">Draw</button></div>
              <button data-command="resetPitch">Reset selected pitch</button>
              <small id="stPitchHint" class="st-fold" hidden></small>
            </div>
          </details>
          <details open><summary>Vibrato</summary>
            <div class="se-content">
              <label>Preset<select id="stVibType"></select></label>
              <div class="se-grid"><button id="stVibApply" class="se-accent">Apply</button><button data-command="resetVib">Remove</button></div>
              <small id="stVibHelp"></small>
            </div>
          </details>
          <details open><summary>Automation</summary>
            <div class="se-content">
              <button data-panel="params">Parameter lane</button>
              <button data-panel="phon">Phoneme lane</button>
              <button data-panel="props">Note settings</button>
            </div>
          </details>
        </div>
        <div role="tabpanel" id="stFindTools" aria-labelledby="stTabFind" hidden>
          <details id="stFindGroup" open><summary>Find and replace</summary>
            <div class="se-content">
              <label>In<select id="stFindField"><option value="lyric">Lyrics</option><option value="phon">Phonemes</option></select></label>
              <input type="text" placeholder="Find in this part" id="stSearchTerm" aria-label="Find in part" autocomplete="off" spellcheck="false">
              <input type="text" placeholder="Replace with" id="stReplacement" aria-label="Replacement" autocomplete="off" spellcheck="false">
              <label class="se-switch">Match case<input type="checkbox" role="switch" id="stMatchCase" autocomplete="off"></label>
              <label class="se-switch" title="Match the entire field of a note">Whole note<input type="checkbox" role="switch" id="stExact" autocomplete="off"></label>
              <div class="se-line"><span id="stMatches" role="status"></span><button id="stPrev" title="Previous result" aria-label="Previous result">↑</button><button id="stNext" title="Next result" aria-label="Next result">↓</button></div>
              <button id="stSelectHits">Select matches</button>
              <div class="se-grid"><button id="stReplace">Replace</button><button id="stReplaceAll" class="se-accent">Replace all</button></div>
            </div>
          </details>
        </div>
      </div>
    </div>
    <footer>
      <button data-command="undo" aria-label="Undo" title="Undo (Ctrl+Z)">${undoIcon}</button>
      <button data-command="redo" aria-label="Redo" title="Redo (Ctrl+Y)">${undoIcon}</button>
      <button id="stExportNotes" title="Save the edited score to a file">Save score…</button>
    </footer>`;
  $('app').append(dock);
  const tabs=Array.from(dock.querySelectorAll('[role=tab]'));
  const reduced=()=>root.classList.contains('st-calm');
  const pressed=(el,b)=>el.setAttribute('aria-pressed',String(b));
  const seconds=t=>engine.secOf(V.part,t);
  const active=()=>enabled && V.active && !!V.part && !!V.session;
  const line=(el,value)=>{ if (el.textContent!==value) el.textContent=value; };
  let enabled=false, queued=false, edge='both', selectedTab=0;
  function measure() {
    markLayout(400);
    window.dispatchEvent(new Event('resize'));
  }
  // Only fold on a deliberate click. A normal window resize must keep the
  // inspector and canvas aligned, including at high DPI and when paused.
  new ResizeObserver(()=>{ if (active()) markLayout(100); }).observe(dock);
  function fold(closed) {
    dock.classList.toggle('se-folding',!reduced());
    dock.classList.toggle('se-closed',closed);
    $('stEditBody').inert=closed;
    const button=$('stFoldInspector');
    button.setAttribute('aria-expanded',String(!closed));
    button.title=closed?'Show sidebar':'Hide sidebar'; // ((1.1.15) the user's "add a show/hide sidebar button"
    button.setAttribute('aria-label',button.title);
    measure();
    const settle=()=>{ // (its width may get another goal on the way: only once nothing moves it any more)
      const tween=dock.getAnimations().find(a=>a.transitionProperty==='width');
      if (tween) tween.finished.then(settle,settle);
      else {dock.classList.remove('se-folding');markLayout(100);}
    };
    settle();
  }
  $('stFoldInspector').onclick=()=>fold(!dock.classList.contains('se-closed'));
  $('stEditorDone').onclick=()=>window.MAPMotion?.scene ? MAPMotion.scene(()=>V.leave()) : V.leave(); // ((1.1.15) the editor fades into the player
  $('stExportNotes').onclick=()=>V.side.saveScore();
  $('stChooseNotes').onclick=()=>V.run(V.selection.length===V.part.notes.length?'unselect':'selectAll');
  function page(index) {
    const unseen=dock.classList.contains('se-closed') && getComputedStyle($('stEditBody')).visibility==='hidden';
    if (dock.classList.contains('se-closed')) fold(false);
    const from=selectedTab, box=dock.querySelector('.se-scroll');
    selectedTab=index;
    // ((1.1.15) the old page fades where it was, the new one slides in; always from its top (MAPMotion.turn). Folded, nobody
    // saw the old one: the new one is simply there and comes in with the bar
    MAPMotion.turn(box,()=>{
      tabs.forEach((t,i)=>{
        const visible=i===index;
        t.setAttribute('aria-selected',String(visible));
        t.tabIndex=visible?0:-1;
        $(t.getAttribute('aria-controls')).hidden=!visible;
      });
      box.scrollTop=0;
    },{views:()=>unseen?[]:tabs.map(t=>$(t.getAttribute('aria-controls'))),back:index<from});
    if (index===2) {
      $('stFindGroup').open=true;
      $('stSearchTerm').focus({preventScroll:true});
      $('stSearchTerm').select();
    }
    schedule();
  }
  tabs.forEach((t,i)=>{
    t.onclick=()=>page(i);
    t.onkeydown=e=>{
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      e.preventDefault();e.stopPropagation();
      const j=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length;
      page(j);tabs[j].focus();
    };
  });
  window.addEventListener('keydown',e=>{
    if (!active() || e.isComposing || document.querySelector('dialog[open]')) return;
    if (e.target===map && ['Home','End','ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault();e.stopPropagation();
      const end=Math.max(0,duration-V.view.secs);
      const target=e.key==='Home'?0:e.key==='End'?end:V.view.start+(e.key==='ArrowLeft'?-1:1)*V.view.secs/5;
      V.view.scrollTo(Math.max(0,Math.min(end,target)),{smooth:!reduced()});
      return;
    }
    if ((e.ctrlKey||e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase()==='f') {
      e.preventDefault();e.stopPropagation();page(2);
    } else if (dock.contains(e.target) && e.key==='Escape') {
      // ((1.1.15) the other panels' text boxes and a dot being dragged give up by themselves: a blur here took what was typed
      if (e.target.closest('.tq-pane') && e.target.matches('textarea,.vc-pad.on,input:not([type=range],[type=checkbox],[type=radio],[type=color],[type=button])')) return;
      if (e.target.matches('input[type=text]')) e.target.value=e.target.dataset.prior??e.target.value;
      e.preventDefault();e.stopPropagation();e.target.blur();
    }
  },true);

  function commit(ops,label) {
    if (!active() || !ops.length) return [];
    if (V.holding || V.busy()) {
      V.say(V.holdWhy || 'Finish the current edit first',1700);
      return [];
    }
    try { return V.session.apply(ops,label) || []; }
    catch { V.say('Couldn\'t apply this change',2000);return []; }
  }
  const scissors={
    id:'studioSplit',label:'Split note here',keyAlt:'5',group:'mode',cursor:'crosshair',
    icon:'<g transform="scale(1.2)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">'+blade+'</g>',
    hints:['Click to split a note','Ctrl + Alt to ignore snapping','Right click to select'],
    down(e,at) {
      if (e.button===2) { V.tool('select');return; }
      if (e.button!==0 || !at.note || !active()) return;
      let ops=N.split(V.part,at.note,V.snapTick(at.tick,e));
      if (!ops.length) ops=N.split(V.part,at.note,at.tick);
      if (!ops.length) return V.say('Split farther from the edge',1500);
      const ids=commit(ops,'Split note');
      if (ids.length) V.select(ids);
    }
  };
  for (const b of dock.querySelectorAll('[data-command]')) b.onclick=()=>{
    if (active() && V.can(b.dataset.command)) V.run(b.dataset.command);
    schedule();
  };
  for (const b of dock.querySelectorAll('[data-panel]')) b.onclick=()=>V.showPanel(b.dataset.panel);
  for (const b of dock.querySelectorAll('[data-tool]')) b.onclick=()=>{
    V.view.pitch=true;
    V.tool(V.tool()===b.dataset.tool?'select':b.dataset.tool);
  };
  for (const b of dock.querySelectorAll('[data-edge]')) b.onclick=()=>{
    edge=b.dataset.edge;
    for (const choice of b.parentElement.children) pressed(choice,b===choice);
  };
  $('stQAmount').oninput=e=>{ $('stQLabel').value=e.target.value+'%';paintRange(e.target); };
  paintRange($('stQAmount'));
  $('stQuantize').onclick=()=>{
    const ops=N.quantize(V.part,V.selection,edge,Number($('stQAmount').value)/100,V.gridTick);
    if (!ops.length) return V.say('No edges to move on this grid',1800);
    commit(ops,'Quantize '+edge);
  };
  $('stConnect').onclick=()=>{
    const ops=N.connect(V.part,V.selection);
    if (!ops.length) return V.say('Select neighboring notes with a gap',1800);
    commit(ops,'Connect notes');
  };
  // The presets are the Vibrato tool card's (that file is loaded after this one: filled at the first look)
  const vibratos=()=>window.MAPTlqParams?.pure.VIBRATOS || [];
  function fillVibratos() {
    const list=$('stVibType');
    if (list.options.length) return;
    for (const v of vibratos()) list.add(new Option(v.label,v.id));
    N.presetList(list);
  }
  $('stVibApply').onclick=()=>{
    if (!V.side.caps().vibrato) return;
    const fields=window.MAPVocalFormats?.[V.side.kind]?.vibFields;
    const notes=N.selected(V.part,V.selection);
    const preset=vibratos().find(v=>v.id===$('stVibType').value);
    const ops=N.vibrato(notes,preset,seconds,Array.isArray(fields)?fields:null);
    if (!ops.length) return V.say('Select sung notes at least 220 ms long',1900);
    commit(ops,'Vibrato: '+preset.label);
  };

  // Keep a typed word attached to the note that was focused, even if a
  // click in the arrangement changes the current part or the selection.
  for (const [id,field] of [['stNoteLyric','lyric'],['stNotePhon','phon']]) {
    const input=$(id);
    let session,note;
    const begin=()=>{ session=V.session;note=V.selection[0]; };
    input.onfocus=begin;
    input.oninput=()=>{ if (!session) begin(); };
    function finish() {
      if (active() && session===V.session && note && input.value!==input.dataset.prior &&
          (field==='lyric' || V.side.caps().phonemes))
        commit([{t:'set',id:note,f:{[field]:input.value}}],field==='lyric'?'Edit lyric':'Edit phonemes');
      session=note=null;
      schedule();
    }
    input.onkeydown=e=>{ if (e.key==='Enter' && !e.isComposing) { e.preventDefault();finish();input.blur(); } };
    input.onblur=input.onchange=finish;
  }

  // The map shows the entire part. Its viewport moves independently of
  // playback, and a click changes only the position of the piano roll.
  const map=$('stPartMap'), ctx=map.getContext('2d');
  let mapW=0,mapH=0; // (its size on the page, told by the observer below: never measured while painting)
  const thumb=document.createElement('span');
  thumb.id='stViewRange';
  const area=document.createElement('div');
  area.className='se-map st-fold';
  map.replaceWith(area);area.append(map,thumb);
  let duration=0;
  function range() {
    if (!duration || !active()) return;
    const start=Math.min(1,Math.max(0,V.view.start/duration));
    const end=Math.max(start,Math.min(1,(V.view.start+V.view.secs)/duration));
    const pct=Math.round(Math.max(0,Math.min(1,V.view.start/Math.max(.001,duration-V.view.secs)))*100);
    if (map.getAttribute('aria-valuenow')!==String(pct)) map.setAttribute('aria-valuenow',String(pct));
    thumb.style.left=start*100+'%';
    thumb.style.width=(end-start)*100+'%';
  }
  function drawMap(notes,ids) {
    let top=0, low=127, last=0;
    for (const n of notes) {
      top=Math.max(top,n.key);low=Math.min(low,n.key);last=Math.max(last,n.on+n.dur);
    }
    const highlight=new Set(ids);
    duration=notes.length?seconds(last):0;
    area.hidden=!duration;
    $('stFit').disabled=!duration;
    // Use the current contrast mode even when the player is mid-fade.
    const palette=PAL[root.classList.contains('st-light')?'light':'dark'].vars;
    const look=V.look(), ink=look.tint || palette['--accent'];
    dock.style.setProperty('--se-part',ink);
    if (!duration) return;
    range();
    // ((1.1.15) as many pixels as the screen has there, and every edge on one of them: it was one picture of 440 x 102,
    // stretched to its place
    const r=devicePixelRatio||1, w=Math.round(mapW*r), h=Math.round(mapH*r);
    if (!w || !h) return; // (not in sight: painted when it is)
    if (map.width!==w) map.width=w;
    if (map.height!==h) map.height=h;
    ctx.clearRect(0,0,w,h);
    const bar=Math.max(1,Math.round(r)), tall=Math.max(2,Math.round(3*r));
    ctx.fillStyle=palette['--muted'];ctx.globalAlpha=.16;
    for (let k=1;k<8;k++) ctx.fillRect(Math.round(k*w/8),0,bar,h);
    ctx.globalAlpha=1;
    const span=Math.max(8,top-low), dy=(h-13*r)/span, y0=h/2+(top+low)*dy/2;
    const step=Math.max(1,Math.ceil(notes.length/3200));
    for (let i=0;i<notes.length;i+=step) {
      const n=notes[i], x=Math.round(w*seconds(n.on)/duration), end=Math.round(w*seconds(n.on+n.dur)/duration)-bar;
      ctx.fillStyle=highlight.has(n.id)?look.mapSel:look.mapNote;
      ctx.fillRect(x,Math.round(y0-n.key*dy-tall/2),Math.max(bar,end-x),tall);
    }
  }
  // Another size, or another display scale: painted anew once it stands still (a panel that glides sends many sizes).
  let settling=0;
  const redraw=()=>{ if (active()) drawMap(V.part.notes,V.selection); };
  const sized=()=>{ clearTimeout(settling);settling=setTimeout(redraw,90); };
  new ResizeObserver(list=>{
    const {width,height}=list.at(-1).contentRect, first=!mapW;
    if (!width || (width===mapW && height===mapH)) return;
    mapW=width;mapH=height;
    if (first) redraw(); else sized();
  }).observe(map);
  (function scale() { matchMedia('(resolution: '+devicePixelRatio+'dppx)').addEventListener('change',()=>{ sized();scale(); },{once:true}); })();
  function navigate(e) {
    if (!duration) return;
    const b=map.getBoundingClientRect();
    const t=duration*(e.clientX-b.left)/b.width;
    const start=Math.max(0,Math.min(duration-V.view.secs,t-V.view.secs/2));
    V.view.scrollTo(start,{smooth:!reduced() && e.type==='pointerdown'});
  }
  map.onpointerdown=e=>{
    if (e.button!==0) return;
    if (e.isTrusted) map.setPointerCapture(e.pointerId);
    navigate(e);
  };
  map.onpointermove=e=>{ if (map.hasPointerCapture(e.pointerId)) navigate(e); };
  $('stFit').onclick=()=>{
    if (!active() || !duration) return;
    // ((1.1.15) one glide: the zoom, and the start of the part on the way (a jump there ended the zoom: it took two presses)
    V.view.secs=duration*1.05;
    V.view.fitRows(); // (all its rows, not only the first note's)
    V.view.scrollTo(0,{smooth:!reduced()});
  };
  V.on('view',range);
  let isLight=root.classList.contains('st-light');
  new MutationObserver(()=>{
    const light=root.classList.contains('st-light');
    if (light===isLight) return;
    isLight=light;
    V.retint?.(); // ((1.1.15) the roll, the Arrangement and the lanes kept the old theme for up to 0.4 s
    if (active()) drawMap(V.part.notes,V.selection);
  }).observe(root,{attributes:true,attributeFilter:['class']});

  // Search only in this part. Rebuild the match list at the point of an
  // edit so it can never refer to a previous voice or a stale note.
  function results() {
    return N.search(V.part,$('stFindField').value,$('stSearchTerm').value,$('stReplacement').value,
      {exact:$('stExact').checked,matchCase:$('stMatchCase').checked});
  }
  function updateSearch() {
    if (!active() || selectedTab!==2) return;
    const {ids,ops}=results(), n=ids.length;
    const current=V.selection.length===1?ids.indexOf(V.selection[0]):-1;
    line($('stMatches'),current>=0?(current+1)+' of '+n:n+' match'+(n===1?'':'es'));
    for (const id of ['stPrev','stNext','stSelectHits']) $(id).disabled=!n;
    $('stReplace').disabled=!ops.length || V.holding;
    $('stReplaceAll').disabled=!ops.length || V.holding;
  }
  function moveMatch(dir) {
    const {ids}=results();
    if (!ids.length) return;
    const i=ids.indexOf(V.selection[0]);
    const id=ids[i<0?(dir===1?0:ids.length-1):(i+dir+ids.length)%ids.length];
    V.select([id]);V.revealNote(id);
  }
  for (const id of ['stMatchCase','stExact']) $(id).onchange=e=>{ e.target.blur();updateSearch(); };
  for (const id of ['stSearchTerm','stReplacement']) {
    $(id).oninput=updateSearch;
    $(id).onkeydown=e=>{
      if (e.key!=='Enter' || e.isComposing) return;
      e.preventDefault();
      if (id==='stReplacement') $('stReplace').click(); else moveMatch(e.shiftKey?-1:1);
    };
  }
  $('stFindField').onchange=updateSearch;
  $('stPrev').onclick=()=>moveMatch(-1);
  $('stNext').onclick=()=>moveMatch(1);
  $('stSelectHits').onclick=()=>{
    const {ids}=results();
    if (ids.length) { V.select(ids);V.revealNote(ids[0]); }
  };
  $('stReplace').onclick=()=>{
    const {ops}=results();
    const op=ops.find(item=>item.id===V.selection[0]) || ops[0];
    if (!op) return;
    if (commit([op],'Replace word').length) { V.select([op.id]);V.revealNote(op.id); }
    updateSearch();
  };
  $('stReplaceAll').onclick=()=>{
    const {ops}=results();
    const changed=commit(ops,'Replace all');
    if (changed.length) { V.select(changed);V.revealNote(changed[0]); }
    updateSearch();
  };

  // Other words in something as wide as its words: its width glides, and words of another kind (a key's name, a count)
  // fade in. Not while a selection box is dragged (nothing is measured then), nor where it can't be seen.
  function refit(el,value,seen=true) {
    const was=el.textContent, change=()=>{ el.textContent=value; };
    if (was===value) return;
    if (!seen || V.dragging || !window.MAPMotion) change();
    else if (/^\d/.test(was)!==/^\d/.test(value)) MAPMotion.words(el,value);
    else MAPMotion.resize(el,change,{w:true,h:false});
  }
  function refresh() {
    if (!active()) return;
    fillVibratos();
    const notes=V.part.notes, ids=V.selection, count=ids.length;
    const chosen=count?N.selected(V.part,ids):[];
    const first=chosen[0], single=count===1 && first;
    const caps=V.side.caps(), held=V.holding;
    line($('stPartName'),V.part.name || V.side.track?.name || 'Vocal part');
    $('stPartName').title=$('stPartName').textContent;
    line($('stNoteCount'),count?count+' selected':notes.length+' note'+(notes.length===1?'':'s'));
    // (as wide with either word: nothing is laid out again for it while every note in the roll fades to its other look)
    const choose=$('stChooseNotes'), said=count===notes.length && count?'Deselect':'Select all';
    if (choose.textContent!==said) {
      choose.textContent=said;
      if (window.MAPMotion && MAPMotion.live()) choose.animate([{color:'transparent'},{}],{duration:220,easing:'ease-out'});
    }
    $('stChooseNotes').disabled=!notes.length;
    drawMap(notes,ids);
    // ((1.1.15) the fields keep their places, grayed while no note or several are chosen, and the row under them says how
    // long, or what to do: nothing under it moves when a note is chosen. How to begin: only in a part with no notes
    $('stNoNote').hidden=!!notes.length;
    if (!notes.length) line($('stNoNote'),V.tool()==='draw' ? 'Drag across a row to draw a note. Double-click it to edit the lyric.' :
      V.tool()==='select' ? 'Double-click an empty row to add a note.' : 'Choose the pencil in the piano roll to draw your first note.');
    const [spanName,spanLength]=$('stNoteSpan').children;
    const key=$('stNoteKey');
    line(key.previousSibling,count>1?'Selected notes':'Selected note'); // (none chosen: always the same title, whatever was chosen before)
    if (count) refit(key,single?N.keyName(single.key):count+' notes',key.classList.contains('on')); // (none: its last words stay while the chip fades)
    key.classList.toggle('on',!!count);
    if (first) {
      const last=chosen.reduce((t,n)=>Math.max(t,n.on+n.dur),0);
      const length=seconds(last)-seconds(first.on);
      line(spanName,single?'Length':'Span');
      line(spanLength,length.toFixed(3)+' s'); // (as the times in Note settings)
    } else if (notes.length) {
      line(spanName,'Select a note to edit its properties.');
      line(spanLength,'');
    }
    $('stNoteSpan').hidden=!notes.length; // (a part with no notes: how to begin stands over the fields)
    for (const [id,field] of [['stNoteLyric','lyric'],['stNotePhon','phon']]) {
      const el=$(id);
      if (document.activeElement!==el) el.dataset.prior=el.value=single && single[field] || '';
      el.disabled=held || !single || (field==='phon' && !caps.phonemes);
    }
    $('stNotePhon').title=V.side.why('phonemes');
    $('stFindField').options[1].disabled=!caps.phonemes;
    if (!caps.phonemes) $('stFindField').value='lyric';
    $('stConnect').disabled=held || count<2;
    $('stQuantize').disabled=held || !count;
    $('stVibType').disabled=!caps.vibrato;
    $('stVibApply').disabled=!caps.vibrato || !count || held;
    line($('stVibHelp'),caps.vibrato?'Applies to sung notes of 220 ms or longer.':V.side.why('vibrato'));
    line($('stPitchHint'),V.side.why('pitchPoints'));
    $('stPitchHint').hidden=!!caps.pitchPoints;
    for (const b of dock.querySelectorAll('[data-command]')) {
      const cmd=b.dataset.command;
      b.disabled=!V.can(cmd) || (!count && !['undo','redo'].includes(cmd)) || (cmd==='resetPitch' && !caps.pitchPoints) || (cmd==='resetVib' && !chosen.some(n=>n.vib));
    }
    for (const b of dock.querySelectorAll('[data-tool]')) {
      pressed(b,V.tool()===b.dataset.tool);
      b.disabled=!caps.pitchPoints;
    }
    for (const b of dock.querySelectorAll('[data-panel]')) pressed(b,V.panelOpen(b.dataset.panel));
    $('stExportNotes').hidden=!V.side.canSave;
    $('stExportNotes').disabled=held;
    updateSearch();
  }
  function schedule() {
    if (queued || !active()) return;
    queued=true;
    queueMicrotask(()=>{queued=false;refresh();});
  }
  // The piano key under the pointer, worked out with the roll's own geometry
  // each time the keyboard is drawn (so it also follows a scroll).
  let pointerX=null,pointerY=null;
  function point(e) { const p=e.pointerType==='touch'?null:lpoint(e);pointerX=p&&p.x;pointerY=p&&p.y; }
  function clearPoint() { pointerX=pointerY=null; }
  // → {key, over: on the keyboard itself, down: pressed} or null. keys: the
  // keyboard as it is drawn ({bw: a black key's length, whiteKey(p) → its top
  // and bottom, black(p)}), so a white key answers beside the black ones too.
  function keyAt(G,keys) {
    const held=V.pressedKey;
    if (held!=null) return {key:held,over:true,down:true};
    if (pointerY==null) return null;
    const x=pointerX*G.r,y=pointerY*G.r;
    if (y<G.y0 || y>=G.y1 || x<G.bx || x>=G.x0+G.aw) return null;
    let key=Math.round(G.hi+.5-(y-G.y0)/G.rowH);
    const over=x<G.x0;
    if (over && keys && keys.black(key) && x>=G.bx+keys.bw) {
      const up=keys.whiteKey(key+1);
      key=y<up[1]?key+1:key-1;
    } else if (over && keys && !keys.black(key)) {
      const [top,bottom]=keys.whiteKey(key);
      if (y<top) key+=keys.black(key+1)?2:1; else if (y>=bottom) key-=keys.black(key-1)?2:1;
    }
    return key>=0 && key<=127 ? {key,over,down:false} : null;
  }
  // Use the real panel buttons so the editor's shortcuts, saved choice and
  // plugin entry points continue to go through the same handlers as a click.
  const panelIcons={
    properties:['Properties','<path d="M4 5h16M4 12h16M4 19h16"/><circle cx="9" cy="5" r="2.300" fill="var(--st-panel)"/><circle cx="15.500" cy="12" r="2.300" fill="var(--st-panel)"/><circle cx="8" cy="19" r="2.300" fill="var(--st-panel)"/>'], // ((tlq-params) studio-tlq-props.js
    voice:['Voice','<rect x="8.25" y="2.5" width="7.5" height="12.5" rx="3.75"/><path d="M4.6 11.2a7.4 7.4 0 0 0 14.8 0M12 18.6v3M9 21.6h6M8.4 7h2.2M8.4 10h2.2"/>'],
    props:['Note settings','<path d="M7.500 12.200V5l8-1.700v7.200"/><circle cx="5.300" cy="12.200" r="2.200"/><circle cx="13.300" cy="10.500" r="2.200"/><path d="M3 19.500h8.300M15.700 19.500H21"/><circle cx="13.500" cy="19.500" r="2.200"/>'], // ((1.1.15) a note over a slider: its name and its picture were those of the Notes tab
    effects:['Effects','<path d="M5 3v4m0 5v9m7-18v10m0 5v3m7-18v6m0 5v7"/><circle cx="5" cy="9.5" r="2.35"/><circle cx="12" cy="15.5" r="2.35"/><circle cx="19" cy="11.5" r="2.35"/>'],
    export:['Export','<path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4.5M13.5 3 19 8.5M13.5 3v5.5H19m0 0V11m-5 6.5h7m-2.8-3 3 3-3 3"/>'], // ((tlq-formats) studio-tlq-formats.js
    render:['Render','<path d="M12 15V2.75m-5 5 5-5 5 5M4 13v5.25A2.75 2.75 0 0 0 6.75 21h10.5A2.75 2.75 0 0 0 20 18.25V13"/>'],
    products:['Products','<path d="M10.9 2.7a2.4 2.4 0 0 1 2.2 0l7.7 4.15v10.1l-7.7 4.3a2.4 2.4 0 0 1-2.2 0l-7.7-4.3V6.85ZM3.3 6.9 12 11.6l8.7-4.7M12 11.6v9.7m-4.6-16.6 9 4.7v3.8"/>'],
    settings:['Settings','<path d="M9.8 3.7 10.4 2h3.2l.6 1.7 2.1.9 1.7-.8 2.2 2.3-.8 1.6.9 2.1 1.7.6v3.2l-1.7.6-.9 2.1.8 1.7-2.2 2.2-1.7-.8-2.1.9-.6 1.7h-3.2l-.6-1.7-2.1-.9-1.7.8L3.8 18l.8-1.7-.9-2.1-1.7-.6v-3.2l1.7-.6.9-2.1-.8-1.6L6 3.8l1.7.8Z"/><circle cx="12" cy="12" r="3.4"/>']
  };
  const sideGlyph=path=>'<svg class="se-glyph" viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>';
  const railKey='map.desktop.studio.editor.sidebar';
  const foldRail=document.createElement('button');
  foldRail.id='stFoldTools';
  foldRail.className='se-item';
  foldRail.type='button';
  foldRail.innerHTML=sideGlyph('<rect x="2.5" y="4" width="19" height="16" rx="3"/><path d="M15 4v16"/><path d="M18 7v10" stroke-width="2.3"/>')+'<span class="se-caption">Hide sidebar</span>';
  const marker=document.createElement('span');
  marker.id='stToolSelection';
  marker.setAttribute('aria-hidden','true');
  let rail, compact, preference, travel, panelTween, currentPanel, pendingPanel=false;
  let railWidth;
  function measureRail() {
    // Same breakpoints as #stBoard. Only read viewport size on entry or resize.
    const width=innerWidth;
    railWidth=width<=830?150:width<=1060?154:Math.round(Math.min(182,Math.max(159,width*.13)));
  }
  const originals=new WeakMap();
  // Keep the native controls and their keyboard/MIDI handlers. Both playback
  // shapes stay mounted so aria-pressed can switch them without a DOM update.
  const seekStart='<rect x="2" y="5" width="2.6" height="14" rx="1.2"/><path d="M12 5.7c.8-.6 1.8-.1 1.8.9v10.8c0 1-1 1.5-1.8.9l-6.4-5.4a1.17 1.17 0 0 1 0-1.8zM20.6 5.7c.8-.6 1.8-.1 1.8.9v10.8c0 1-1 1.5-1.8.9l-6.4-5.4a1.17 1.17 0 0 1 0-1.8z"/>';
  const transportIcons={
    play:`<path class="se-play" d="M5.7 5.1c0-1.35 1.47-2.18 2.64-1.5l11.8 6.9a1.74 1.74 0 0 1 0 3l-11.8 6.9c-1.17.68-2.64-.15-2.64-1.5z"/>
      <g class="se-pause"><rect x="5" y="4" width="5.3" height="16" rx="1.6"/><rect x="13.7" y="4" width="5.3" height="16" rx="1.6"/></g>`,
    stop:'<rect x="4.8" y="4.8" width="14.4" height="14.4" rx="2.7"/>',
    rec:'<circle cx="12" cy="12" r="7.45"/>',
    rew:seekStart,
    ffw:'<g transform="translate(24 0) scale(-1 1)">'+seekStart+'</g>',
    loop:'<path class="se-stroke" d="M3.2 11V9.6a3.2 3.2 0 0 1 3.2-3.2h13.4M16.5 3l3.4 3.4-3.4 3.4m4.3 3.2v1.4a3.2 3.2 0 0 1-3.2 3.2H4.2M7.5 21l-3.4-3.4 3.4-3.4"/>',
    metro:'<path class="se-stroke" d="M14.2 4.5l-.4-1.3H9.2L4.9 20.4h14.2l-2.2-8.8M6.2 16.2h11.6M11.6 16.2 19.5 4.5M15.5 7.4l2.7 1.8"/>',
    back:'<path class="se-stroke" d="M4 4.5v15m15.5-14v4a4 4 0 0 1-4 4H8.6m3.8-3.9-3.9 3.9 3.9 3.9"/>'
  };
  function transport(on) {
    const bar=$('vtTr');
    if (!bar) return;
    for (const [name,path] of Object.entries(transportIcons)) {
      const button=bar.querySelector('.vt-'+name);
      if (!button || originals.has(button)===on) continue;
      if (on) {
        originals.set(button,Array.from(button.childNodes));
        button.innerHTML='<svg class="se-transport" viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>';
      } else {
        button.replaceChildren(...originals.get(button));
        originals.delete(button);
      }
    }
  }
  try { preference=localStorage.getItem(railKey); } catch {}
  function setCompact(small) {
    compact=small;
    rail.classList.toggle('thin',small);
    foldRail.title=small?'Show sidebar':'Hide sidebar';
    foldRail.setAttribute('aria-label',foldRail.title);
    foldRail.setAttribute('aria-expanded',String(!small));
  }
  foldRail.onclick=()=>{
    if (!rail) return;
    preference=compact?'normal':'small';
    try { localStorage.setItem(railKey,preference); } catch {}
    travel=reduced()?null:{from:rail.offsetWidth,start:performance.now()};
    setCompact(!compact);
    measure();
  };
  // The canvas, input layer and floating panels reserve the same width
  // throughout a fold. Never measure the DOM inside the roll's paint loop.
  function sideWidth(room) {
    if (!rail || room<360) return 0;
    const narrow=room<520;
    if (foldRail.hidden!==narrow) foldRail.hidden=narrow;
    const small=narrow || (preference ? preference==='small' : room<735);
    if (small!==compact) { travel=null;setCompact(small); }
    const goal=small?59:railWidth;
    if (travel) {
      const t=Math.min(1,(performance.now()-travel.start)/250);
      if (t<1 && !reduced()) return Math.round(goal+(travel.from-goal)*(1-t)**3);
      travel=null;
    }
    return goal;
  }
  function sideKeys(e) {
    if (!rail || !['ArrowUp','ArrowDown','Home','End'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    const buttons=Array.from(rail.querySelectorAll('button:enabled:not([hidden])'));
    const i=buttons.indexOf(e.target);
    if (i<0) return;
    e.stopPropagation();e.preventDefault();
    const j=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length;
    buttons[j].focus();
  }
  function markPanel(initial=false) {
    if (!rail) return;
    const previous=currentPanel;
    const button=rail.querySelector('button[data-panel][aria-pressed=true]');
    const id=button?.dataset.panel;
    const panel=id && V.panelEl(id);
    const title=panel?.querySelector('.vs-title i');
    if (title && panelIcons[id] && !title.querySelector('.se-glyph')) {
      originals.set(title,Array.from(title.childNodes));
      title.innerHTML=sideGlyph(panelIcons[id][1]);
    }
    if (previous===button && !initial) return;
    const backwards=previous && button && !!(previous.compareDocumentPosition(button)&Node.DOCUMENT_POSITION_PRECEDING);
    currentPanel=button;
    panelTween?.cancel();
    if (!button) { marker.remove(); return; }
    button.prepend(marker);
    if (!initial) {
      const scroller=$('veSide').querySelector('.vs-body');
      if (scroller) scroller.scrollTop=0;
      panelTween=window.MAPStudioPanels?.slidePanel(panel,backwards);
    }
  }
  function prepareSidebar() {
    if (!enabled || !V.active) return;
    rail=$('veSideBar');
    if (!rail) return;
    measureRail();
    window.addEventListener('resize',measureRail);
    rail.classList.add('se-nav');
    rail.addEventListener('keydown',sideKeys,true);
    for (const b of rail.querySelectorAll('button[data-panel]')) {
      const spec=panelIcons[b.dataset.panel];
      if (originals.has(b)) continue;
      originals.set(b,Array.from(b.childNodes));
      b.classList.add('se-item');
      b.setAttribute('aria-controls','veSide');
      if (spec) b.innerHTML=sideGlyph(spec[1]);
      const caption=document.createElement('span');
      caption.className='se-caption';
      caption.textContent=spec?.[0] || b.dataset.panel;
      b.append(caption);
    }
    rail.append(foldRail);
    markPanel(true);
  }
  function releaseSidebar() {
    if (!rail) return;
    rail.removeEventListener('keydown',sideKeys,true);
    window.removeEventListener('resize',measureRail);
    rail.classList.remove('se-nav','thin');
    for (const n of document.querySelectorAll('#veSideBar button[data-panel],#veSide .vs-title i')) {
      if (!originals.has(n)) continue;
      n.replaceChildren(...originals.get(n));
      originals.delete(n);
      n.classList.remove('se-item');
      n.removeAttribute('aria-controls');
    }
    marker.remove();foldRail.remove();
    panelTween?.cancel();
    rail=currentPanel=travel=null;
    compact=undefined;
  }
  // Switching panels emits a close and an open in the same task.
  V.on('panel',()=>{
    if (!rail || pendingPanel) return;
    pendingPanel=true;
    queueMicrotask(()=>{pendingPanel=false;markPanel();});
  });
  function show() {
    const on=enabled && V.active;
    transport(on);
    if (on) prepareSidebar(); else releaseSidebar();
    clearPoint();
    const layer=$('veLayer');
    if (layer) {
      const listen=on?'addEventListener':'removeEventListener';
      layer[listen]('pointermove',point);
      layer[listen]('pointerleave',clearPoint);
      layer[listen]('pointercancel',clearPoint);
    }
    dock.classList.remove('se-folding');
    dock.hidden=!on;
    root.classList.toggle('st-edit',on);
    if (MOBILE_BUILD) updateMobileMode(); // (a narrow window: the editor has a computer's layout there, the page under it a phone's)
    // The shared headers are built by the editor when a session opens.
    for (const [selector,title] of [['#vaRoot .va-cap','Arrangement'],['#veBar .ve-cap','Piano roll']]) {
      const label=document.querySelector(selector);
      if (label && label.textContent.toLowerCase()===title.toLowerCase()) line(label,on?title:title.toUpperCase());
    }
    if (on) { page(0);refresh(); }
    else {
      $('stSearchTerm').value=$('stReplacement').value='';
    }
    measure();
  }
  V.on('mode',()=>{ if (enabled) show(); });
  for (const name of ['part','selection','panel','voice','tool','holding','undo']) V.on(name,schedule);
  // The arrangement checks this during layout. Palette edits don't change
  // any notes, so they have no session event to invalidate the cached rows.
  let rollRevision, trackRevision, lightPalette;
  function syncPalette() {
    if (!enabled) return false;
    const rev=rlS().v, pal=TRACK_PAL.v;
    if (rev===rollRevision && pal===trackRevision && lightPalette===isLight) return false;
    rollRevision=rev;
    trackRevision=pal;
    lightPalette=isLight;
    schedule();
    return true;
  }
  // The engine sends intermediate changes while dragging. Repaint the map
  // once after release, avoiding a full pass over long scores on every move.
  V.on('change',()=>{ if (active()) queueMicrotask(()=>{if (!V.busy()) schedule();}); });
  for (const name of ['pointerup','pointercancel']) window.addEventListener(name,()=>{
    if (active() && V.busy()) schedule();
  },true);
  // Only replace the player's automatic rainbow. Chosen track colors,
  // gradients and saved files keep their exact values in both layouts.
  const accents=['#84b9f2','#6acbb2','#ba9bf4','#f0b478','#ef96ae','#79c3d8','#b0cc80','#d89bdb'];
  const lightAccents=['#3572b3','#237f70','#8058b5','#aa6228','#b3496b','#20778f','#607c2c','#99519f'];
  const font='"MAP Inter","Segoe UI","Helvetica Neue","Yu Gothic UI","Hiragino Sans","Microsoft YaHei UI","PingFang SC","Malgun Gothic",system-ui,sans-serif';
  const paints=new WeakMap();
  function scoreAccent(color,t,source=svp) {
    if (!enabled || t==null || !source || TRACK_PAL.mode!=='rainbow' || rlS().st?.cols==='theme') return color;
    const mapped=source.veMap?.[t];
    if (mapped) {
      if (mapped.t==null || !source.veBefore) return color;
      source=source.veBefore; t=mapped.t;
    }
    if (rlOwnAt(source,t)?.col || !source.names || t<0 || t>=source.names.length) return color;
    const slot=rlSlot(source,t);
    if (color!==spreadColor(slot,rlSlotN(source))) return color;
    const group=root.classList.contains('st-light') ? lightAccents : accents;
    return group[slot%group.length];
  }
  // Canvas colors are shared by the keyboard, the note renderer, the
  // overview, arrangement and parameter lanes. Build them once per theme.
  function inkOn(color) {
    // Compare text against the actual note fill, including custom colors.
    const [r,g,b]=(V.pure.rgb(color) || [128,128,128]).map(channel=>{
      const s=channel/255;
      return s<=.04045 ? s/12.92 : ((s+.055)/1.055)**2.4;
    });
    const luminance=.2126*r+.7152*g+.0722*b;
    return luminance>.184 ? '#090a0b' : '#ffffff';
  }
  // Lines, small notes and signs in a track's color: a pale one of the palette
  // is darkened in the light theme until it shows (3:1) on a part's faint
  // ground. Large areas and what is saved keep the chosen color.
  const lineOn=(color,light)=>light && /^#[0-9a-f]{6}$/i.test(color || '') ? rlSeen(color,rlMix(PAL.light.vars['--bg'],color,.2),3) : color;
  // A line's color made paler on its paper (k: how much of it is left), but
  // only as far as it still has 3:1 on that ground.
  function paleOn(color,paper,k,ground) {
    for (;k<1;k+=.04) { const c=V.pure.mix(paper,color,k);if (rlSeen(c,ground,3)===c) return c; }
    return color;
  }
  function paintStyle(base,t) {
    const part=scoreAccent(base.part,t);
    const cached=paints.get(base);
    if (cached && cached.part===part) return cached;
    const {mix}=V.pure, light=base.isLight;
    const bg=base.panel, surface=base.rowW, fg=base.ink;
    const rowW=light ? surface : mix(surface,fg,.014);
    const rowB=mix(rowW,light?fg:'#000000',light ? 0.039:.156);
    const keyW=light ? '#ffffff' : '#dadbd9', keyB=light ? '#333436' : '#3b3c3e';
    const partLine=lineOn(part,light);
    const tint=light ? mix(partLine,'#000000',.12) : mix(part,'#ffffff',.16);
    const wash=light ? mix(part,'#000000',.12) : tint; // (whole rows and keys: the color as it was chosen)
    // One track color at two opacities. Cache the translucent paints and
    // the solid color beneath each lyric once, including for custom tracks.
    const alpha=light ? .54 : .67;
    const soft=color=>'rgba('+V.pure.rgb(color).join(',')+','+alpha+')';
    const noteSel=part, note=soft(part), muteSel=mix(rowW,fg,.32), mute=soft(muteSel);
    // The overview's small notes in the light theme: solid, 3:1 also under the
    // blue of the range in view, those chosen clearly darker.
    const mapOn=mix(surface,PAL.light.vars['--accent'],.14), mapLine=light?rlSeen(V.pure.hex(V.pure.rgb(part)),mapOn,3):part;
    // Indexed by the editor's selection and mute bits, like noteState().
    const noteBases=[mix(rowW,part,alpha),part,mix(rowW,muteSel,alpha),muteSel];
    const keyHot=[mix(keyW,part,.5),part,mix(part,'#000000',.32)];
    const look={...base,studio:true,font,part,partLine,partInk:inkOn(part),tint,note,noteSel,
      noteFills:[note,noteSel,mute,muteSel],noteBases,fillNote,
      lyric:inkOn(noteBases[0]),lyricSel:inkOn(part),noteLine:light?tint:'#f0f6ff',
      other:mix(tint,rowW,.36),pitch:light?'#222932':'#f3f7fb',
      rowW,rowB,rowLine:mix(rowB,fg,.085),rowIn:mix(rowW,wash,.046),rowTonic:mix(rowW,wash,.145),
      grid:mix(rowW,fg,light ? 0.046:.035),beat:mix(rowW,fg,light ? 0.11:.086),bar:mix(rowW,fg,light ? 0.205:.19),
      ruler:mix(surface,bg,.38),rulerInk:mix(fg,bg,.08),
      keyW,keyB,keyOff:mix(keyW,keyB,.26),keyBIn:mix(keyB,wash,.28),keyGap:mix(keyW,keyB,.57),keyInk:'#303237',
      keyHot,keyHotInk:keyHot.map(inkOn), // ((1.1.15) each step's own ink
      mapNote:light?paleOn(mapLine,surface,alpha,mapOn):soft(part),mapSel:light?rlSeen(mapLine,mapOn,5):part,mute,muteInk:mix(fg,surface,.15),veil:light ? 0.92:.91};
    paints.set(base,look);
    return look;
  }
  // Live notes and the drawing preview use identical insets and radii.
  // Leave the edit handles and snapped time positions at the full bounds.
  function fillNote(ctx,x,y,w,h,r) {
    const dx=Math.min(.65*r,(w-1)/2), dy=Math.min(.85*r,h*.08);
    const width=w-2*dx, height=h-2*dy;
    ctx.beginPath();
    ctx.roundRect(x+dx,y+dy,width,height,Math.min(4.5*r,width/2,height/2));
    ctx.fill();
  }
  function drawRuler(ctx,G,L,head,lines,every) {
    const {r,x0,aw}=G, y=head.y, h=head.ruler, lw=Math.max(1,Math.round(r));
    ctx.fillStyle=L.ruler;ctx.fillRect(x0,y,aw,h);
    ctx.fillStyle=L.line;ctx.fillRect(x0,y+h-lw,aw,lw);
    ctx.textBaseline='middle';ctx.textAlign='left';
    ctx.font='600 '+11*r+'px '+font;
    for (const l of lines) {
      if (l.k===2) continue;
      const height=(l.k?4:7)*r;
      ctx.fillStyle=l.k?L.bar:L.muted;
      ctx.fillRect(l.x,y+h-height,lw,height);
      if (!l.k && (l.n-1)%every===0) {
        ctx.fillStyle=L.rulerInk;
        ctx.fillText(String(l.n),l.x+9*r,y+h/2);
      }
    }
  }
  // A short band labels each editable group. Leave the note grid and
  // keyboard free of a full-height frame, including on overlapping groups.
  function groupBand(ctx,L,x,w,y,h,tx,tw,r) {
    const pad=Math.min(3*r,w*.08), bar=h-2*r;
    if (bar<=0 || w<r) return;
    ctx.fillStyle=L.part;ctx.globalAlpha=L.isLight ? 0.115:.15;
    ctx.beginPath();ctx.roundRect(x+pad,y+r,w-2*pad,bar,Math.min(5*r,w/2));ctx.fill();
    ctx.globalAlpha=1;
    if (w>12*r) {
      ctx.fillStyle=L.partLine;
      ctx.beginPath(); ctx.roundRect(x+pad+4*r,y+4*r,3*r,Math.max(r,bar-6*r),1.5*r);ctx.fill();
    }
    if (tw<w-17*r) {
      ctx.fillStyle=L.isLight ? L.ink : L.tint;
      ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(tx,x+pad+11*r,y+h/2);
    }
  }

  // A single native menu is reused as the pointer crosses the command bar.
  // Keep its position transform independent of the animation. Each new
  // command gets an entrance, while a refresh of the same list stays still.
  // Turned round halfway (MAPMotion.reveal) it goes on from what shows.
  const menuShuts=new WeakMap(), menuGlides=new WeakMap();
  function menuMotion(el,opening) {
    menuShuts.delete(el);
    el.inert=false;
    if (!enabled || !V.active || !window.MAPMotion?.reveal) return false;
    menuGlides.get(el)?.cancel();
    const h=MAPMotion.reveal(el,{open:opening});
    if (!h) return false;
    if (opening) return true;
    menuShuts.set(el,h);
    el.inert=true;
    h.finished.then(done=>{
      if (!done || menuShuts.get(el)!==h) return;
      menuShuts.delete(el);
      el.hidden=true;el.replaceChildren();el.inert=false;h.cancel();
    });
    return true;
  }
  // The open menu becomes the next one: its box glides from the place and
  // the size it had, and the rows it had fade out over the new ones.
  function menuGlide(el,change) {
    if (!enabled || !V.active || reduced() || !window.MAPMotion?.echo) return change();
    const a=el.getBoundingClientRect(), w=el.offsetWidth, h=el.offsetHeight;
    const old=MAPMotion.echo(el)?.effect.target;
    menuGlides.get(el)?.cancel();
    change();
    const b=el.getBoundingClientRect(), dx=Math.round(a.left-b.left), dy=Math.round(a.top-b.top);
    const cut=n=>n>0 ? n+'px' : '-40px', timing={duration:MAPMotion.ms.menu,easing:MAPMotion.css.out,composite:'add'};
    const moves=[el.animate({translate:[dx+'px '+dy+'px','0px 0px']},timing)];
    if (getComputedStyle(el).clipPath==='none') moves.push(el.animate({clipPath:['inset(-40px '+cut(el.offsetWidth-w)+' '+cut(el.offsetHeight-h)+' -40px)','inset(-40px)']},{...timing,composite:'replace'}));
    old?.animate({translate:['0px 0px',-dx+'px '+-dy+'px']},{...timing,fill:'forwards'});
    const glide={cancel(){for (const m of moves) m.cancel();menuGlides.delete(el);}};
    menuGlides.set(el,glide);
    moves[0].finished.then(()=>{ if (menuGlides.get(el)===glide) menuGlides.delete(el); },()=>{});
  }
  window.MAPStudioEditor={
    get enabled(){return enabled;},
    menuMotion, menuGlide, scoreAccent, paintStyle, inkOn, lineOn, paleOn, drawRuler, groupBand, keyAt, syncPalette,
    sideWidth, prepareSidebar,
    setEnabled(on) {
      if (enabled===on) return;
      enabled=on;
      lightPalette=undefined;
      if (on) V.registerTool(window.MAPStudioTlqTools?.splitTool || scissors); // ((tlq-tools) its Split tool under the same id
      else V.unregisterTool(scissors.id);
      if (V.active || !dock.hidden) show();
    }
  };
})();
