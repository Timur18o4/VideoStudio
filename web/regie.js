"use strict";
const $ = id => document.getElementById(id);
let token = "", record = null, state = null, busy = false, dirty = false;
let historyChoice = null, historyKey = "", timer, polling = false;
let portraits = [], modelSets = [];
let motion=null;
function showMotion(){
  $("motion-name").textContent=motion?.name || "";
  $("remove-motion").hidden=!motion;
}
async function voices(selected=""){
  const list=await api("/api/regie/voices");
  const option=node("option","Stimme generieren lassen"); option.value="";
  $("voice").replaceChildren(option,...list.map(v=>{const el=node("option",v.name);el.value=v.id;return el;}));
  $("voice").value=selected;
}
function readAudio(file){
  return new Promise((ok,fail)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(",")[1]);r.onerror=()=>fail(Error("Lesefehler"));r.readAsDataURL(file);});
}
$("voice-file").onchange=async()=>{
  const f=$("voice-file").files[0]; if(!f || busy)return;
  busy=true;controls();
  try{
    if(f.size>24*1024*1024)throw Error("Maximal 24 MB pro Stimmprobe.");
    const saved=await api("/api/regie/voices",{name:$("voice-name").value.trim()||f.name.slice(0,100),audio:await readAudio(f)});
    await voices(saved.id);changed();notice("voice-note","Stimme gespeichert: "+saved.name);
  }catch(e){notice("voice-note",e.message,true);}finally{busy=false;$("voice-file").value="";controls();}
};
$("motion-file").onchange=async()=>{
  const f=$("motion-file").files[0];if(!f || busy)return;
  busy=true;controls();
  try{
    notice("message","Bewegungsvorlage wird importiert …");
    const response=await fetch("/api/import-clip",{method:"POST",headers:{"X-Studio-Token":token,"X-Clip-Name":encodeURIComponent(f.name)},body:f});
    const result=await response.json();if(!response.ok)throw Error(result.error||"Upload fehlgeschlagen.");
    motion={id:result.id,name:result.name};showMotion();changed();notice("message","Bewegungsvorlage bereit.");
  }catch(e){notice("message",e.message,true);}finally{busy=false;$("motion-file").value="";controls();}
};
action("remove-motion",()=>{motion=null;showMotion();changed();});
action("prepare-model",()=>api("/api/regie/prepare",{}));
let savingAutostart=false;
$("autostart").onchange=async()=>{
  const box=$("autostart"), enabled=box.checked;
  savingAutostart=true;box.disabled=true;
  try{
    const saved=await api("/api/autostart",{enabled});
    if(saved.enabled!==enabled)throw Error("Windows hat die Änderung nicht übernommen.");
    notice("autostart-note",enabled?"Autostart für dein Windows-Konto aktiviert.":"Autostart deaktiviert.");
  }catch(e){box.checked=!enabled;notice("autostart-note",e.message,true);}
  finally{savingAutostart=false;box.disabled=false;}
};
action("current-film",()=>{historyChoice=null;$("film-details").hidden=true;showJob(state.job);$("render").scrollIntoView({block:"start"});});
let localPhase = null;
function showPhase() {
  const server = state?.planning;
  const phase = localPhase && server?.request !== localPhase.request ? localPhase : server || localPhase;
  $("planning").hidden = !phase;
  if (!phase) return;
  $("phase").textContent = phase.message;
  $("phase").classList.toggle("error",phase.state==="error");
  $("phase-bar").hidden = phase.state !== "running";
  const elapsed = Math.max(0, Math.floor(Date.now()/1000-phase.started));
  const timing = Math.floor(elapsed/60) + " min " + elapsed%60 + " s";
  let detail = phase.state === "running" ? "Planung läuft seit " + timing : "";
  if (Number.isFinite(phase.completed) && phase.total>0) {
    const percent = Math.min(100,Math.floor(100*phase.completed/phase.total));
    const mb = n => (n/1e6).toLocaleString("de-DE",{maximumFractionDigits:0});
    detail += " · " + mb(phase.completed) + " / " + mb(phase.total) + " MB ("+percent+" % dieser Datei)";
    $("phase-bar").value = percent;
  } else { $("phase-bar").removeAttribute("value"); }
  $("phase-detail").textContent = detail;
  $("recover-plan").hidden = !phase.plan_id || phase.plan_id===record?.id || busy;
}
const failed = ["error", "cancelled", "interrupted"];
const running = job => ["queued", "running", "cancelling"].includes(job?.state);
const sec = n => Number(n).toLocaleString("de-DE", {maximumFractionDigits: 2});
function node(tag, value) {
  const el = document.createElement(tag); el.textContent = value; return el;
}
function notice(id, msg, error = false) {
  $(id).textContent = msg; $(id).classList.toggle("error", error);
}
async function api(path, body, retry = true) {
  const options = {headers: {"X-Studio-Token": token}};
  if (body !== undefined) {
    options.method = "POST"; options.body = JSON.stringify(body);
    options.headers["Content-Type"] = "application/json";
  }
  const res = await fetch(path, options);
  if (res.status === 403 && retry) {
    token = (await api("/api/session", undefined, false)).token;
    return api(path, body, false);
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Die Anfrage ist fehlgeschlagen.");
  return data;
}
const defaultOutput = {aspect:"auto",fps:24,resolution:720,container:"mp4"};
function readOutput() {
  return {aspect:$("aspect").value, fps:Number($("fps").value), resolution:Number($("resolution").value), container:$("container").value};
}
function restoreOutput(output) {
  for (const [key,value] of Object.entries({...defaultOutput,...output})) $(key).value=String(value);
}
function persist() {
  try { localStorage.setItem("regie-entwurf", JSON.stringify({
    id: record?.id, idea: $("idea").value, examples: $("examples").value,
    change: $("change").value, dirty, url: $("url").value, reuse: $("reuse").checked, portraits, output:readOutput(),motion,voice:$("voice").value,dialogue:$("dialogue").value
  })); } catch {}
}
function mediaLinks() {
  const fields = [$("url").value.trim(), ...(($("idea").value + " " + $("examples").value).match(/https?:\/\/[^\s<>"«»]+/gi) || [])];
  return [...new Set(fields.filter(Boolean).map(s => s.replace(/[),.;!?]+$/, "")))];
}
function controls() {
  const active = running(state?.job) || state?.planning?.state==="running", priorJob = record?.job;
  const retry = priorJob && state?.job?.id === priorJob && failed.includes(state.job.state);
  $("plan").disabled = busy || active || !$("idea").value.trim();
  $("revise").disabled = busy || active || !record || !$("change").value.trim() || !$("idea").value.trim();
  $("confirm").disabled = !state?.ready || (!!state.production && state.production.state!=="ready") || busy || active || dirty || !record ||
    !!$("change").value.trim() || (!!priorJob && !retry);
  $("confirm").textContent = retry ? "Erstellung erneut bestätigen" : "Plan bestätigen & Film erstellen";
  $("vision-label").hidden = !($("files").files.length || mediaLinks().length);
  $("reuse-label").hidden = !record?.references?.length;
  for (const id of ["idea","examples","url","files","change","example","allow-vision","reuse","quit"]) $(id).disabled = busy;
  for (const id of ["portraits","model-set","model-name","save-set","dialogue","voice-file","voice-name","voice","motion-file","remove-motion",...Object.keys(defaultOutput)]) $(id).disabled = busy;
  $("portrait-list").inert = busy;
}
function drawPortraits() {
  $("save-model").hidden = !portraits.length;
  $("portrait-list").replaceChildren(...portraits.map((p,i) => {
    const row = node("div",""); row.className = "portrait";
    const img = document.createElement("img"); img.src = "/library/images/"+p.id+".jpg"; img.alt = "Modelbild "+(i+1);
    const label = document.createElement("label"); label.append(document.createTextNode("Bild "+(i+1)));
    const name = document.createElement("input"); name.value = p.name; name.maxLength = 220;
    name.oninput = () => { p.name = name.value; $("model-set").value = ""; changed(); };
    label.append(name);
    const remove = node("button","Entfernen"); remove.className = "link";
    remove.onclick = () => { portraits.splice(i,1); $("model-set").value = ""; drawPortraits(); changed(); };
    row.append(img,label,remove); return row;
  }));
}
async function addPortraits() {
  const files = Array.from($("portraits").files);
  if (!files.length || busy) return;
  busy = true; controls(); $("portraits").value = "";
  try {
    if (files.length + portraits.length > 8) throw Error("Pro Bilderset sind bis zu acht Fotos möglich.");
    for (const f of files) {
      if (f.size > 12*1024*1024) throw Error(f.name + " ist größer als 12 MB.");
      const image = await new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(Error(f.name + " konnte nicht gelesen werden."));
        reader.readAsDataURL(f);
      });
      const saved = await api("/api/images",{image});
      portraits.push({id:saved.id,name:f.name.slice(0,220)});
      $("model-set").value = ""; drawPortraits(); changed();
    }
    notice("portrait-status","Die Modelbilder stehen für den Regieplan bereit.");
  } catch(e) { notice("portrait-status",e.message,true); }
  finally { busy = false; controls(); }
}
function drawSets(selected = "") {
  const placeholder = node("option","Bilderset wählen …"); placeholder.value = "";
  $("model-set").replaceChildren(placeholder,...modelSets.map(s => {
    const option = node("option",s.name+" ("+s.portraits.length+")"); option.value=s.id; return option;
  }));
  $("model-set").value = selected;
}
function pictureInputs() {
  return portraits.map((p,i) => ({id:p.id,name:p.name.trim() || "Modelbild "+(i+1)}));
}
$("portraits").onchange = addPortraits;
$("model-set").onchange = () => {
  const s = modelSets.find(item=>item.id===$("model-set").value);
  if (!s) return;
  portraits = s.portraits.map(p=>({...p})); $("model-name").value=s.name;
  drawPortraits(); changed(); notice("portrait-status","Bilderset geladen.");
};
action("save-set",async () => {
  if (busy) return;
  busy = true; controls();
  try {
    const name = $("model-name").value.trim() || pictureInputs()[0].name.slice(0,100);
    const saved = await api("/api/regie/modelle",{name,portraits:pictureInputs()});
    modelSets.unshift(saved); drawSets(saved.id); notice("portrait-status","Bilderset gespeichert.");
  } catch(e) { notice("portrait-status",e.message,true); }
  finally { busy = false; controls(); }
});
function changed() {
  dirty = true;
  if (record) notice("plan-status", "Deine Eingabe hat sich geändert. Erstelle oder überarbeite zuerst den Plan.");
  persist(); controls();
}
function displayPlan(value) {
  record = value;
  const p = record.plan, n = p.shots.length;
  $("empty").hidden = true; $("proposal").hidden = false;
  $("title").textContent = p.title;
  const out=value.output || defaultOutput;
  $("meta").textContent = sec(p.seconds) + " Sekunden · " + p.aspect + " · " + out.resolution+"p · "+out.fps+" FPS · "+out.container.toUpperCase()+" · " +
    (n === 1 ? "Eine durchgehende Aufnahme" : n + " Einstellungen mit " + (n-1) + (n === 2 ? " Schnitt" : " Schnitten"));
  $("summary").textContent = p.summary; $("reason").textContent = p.reason;
  if(value.planner) $("meta").textContent += " · Regie: "+value.planner;
  $("ref-notes").replaceChildren(...value.references.map(r => node("p", r.name + " · " + r.description)));
  $("shots").replaceChildren(); $("technical").replaceChildren();
  let frame = 0;
  p.shots.forEach((s, i) => {
    const li = node("li", ""), start = frame / out.fps;
    frame += s.frames;
    li.append(node("small", sec(start) + "–" + sec(frame/out.fps) + " s"), document.createTextNode(s.plain));
    if (value.portraits?.length) {
      const pic = value.portraits.find(p => p.id===s.portrait);
      li.append(node("small",pic ? "Modelbild · "+pic.name : "Aufnahme ohne Modelbild"));
      if(pic){
        const thumb=document.createElement("img");thumb.src="/library/images/"+pic.id+".jpg";
        thumb.alt="Startbild: "+pic.name;thumb.className="shot-portrait";li.append(thumb);
      }
      if(pic && value.motion) li.append(node("small","Bewegung aus deinem Videoclip"));
    }
    $("shots").append(li);
    if(s.speech) li.append(node("p",(value.voice ? "Mit deiner Stimmprobe: " : "Gesprochen: ")+s.speech));
    $("technical").append(node("strong", (i+1) + ". " + s.camera), node("pre", s.submitted));
  });
  notice("plan-status", record.job ? "Dieser Plan wurde bereits zur Erstellung freigegeben." : "");
  controls();
}
function waitMedia(el, event, action) {
  return new Promise((resolve, reject) => {
    const done = error => {
      clearTimeout(timeout); el.removeEventListener(event, loaded); el.removeEventListener("error", broken);
      error ? reject(error) : resolve();
    };
    const loaded = () => done(), broken = () => done(new Error("Medium konnte nicht gelesen werden."));
    const timeout = setTimeout(broken, 18000);
    el.addEventListener(event, loaded); el.addEventListener("error", broken);
    try { action(); } catch (e) { done(e); }
  });
}
async function sample(src, video, remote) {
  const el = video ? document.createElement("video") : new Image();
  if (remote) el.crossOrigin = "anonymous";
  try {
    if (video) { el.preload = "auto"; el.muted = true; el.playsInline = true; }
    await waitMedia(el, video ? "loadeddata" : "load", () => { el.src = src; });
    const w = video ? el.videoWidth : el.naturalWidth, h = video ? el.videoHeight : el.naturalHeight;
    if (!w || !h || (video && !(el.duration > 0 && Number.isFinite(el.duration)))) throw Error("Ungültiges Medium.");
    const canvas = document.createElement("canvas");
    const cw = video ? 320 : Math.max(1, Math.round(w * Math.min(1,800/Math.max(w,h))));
    const ch = video ? 240 : Math.max(1, Math.round(h * Math.min(1,800/Math.max(w,h))));
    canvas.width = cw * (video ? 3 : 1); canvas.height = ch * (video ? 2 : 1);
    const ctx = canvas.getContext("2d"); ctx.fillRect(0,0,canvas.width,canvas.height);
    const scale = Math.min(cw/w, ch/h);
    for (let i=0; i<(video ? 6 : 1); i++) {
      if (video) await waitMedia(el, "seeked", () => { el.currentTime = el.duration * (i+0.5)/6; });
      ctx.drawImage(el, i%3*cw + (cw-w*scale)/2, Math.floor(i/3)*ch + (ch-h*scale)/2, w*scale, h*scale);
    }
    return canvas.toDataURL("image/jpeg", .84).split(",")[1];
  } finally {
    el.removeAttribute("src"); if (video) el.load();
  }
}
async function examples() {
  const files = Array.from($("files").files), links = mediaLinks(), items = [];
  if (files.length + links.length > 3) throw Error("Bitte insgesamt höchstens drei Beispiele auswählen.");
  for (const file of files) {
    const url = URL.createObjectURL(file);
    try { items.push({name:file.name, jpeg:await sample(url, file.type.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file.name), false)}); }
    catch { throw Error(file.name + " lässt sich hier nicht lesen. Bitte ein JPEG, PNG oder ein im Browser abspielbares Video wählen."); }
    finally { URL.revokeObjectURL(url); }
  }
  for (const link of links) {
    const u = new URL(link);
    if (u.protocol !== "https:" || u.username || u.password) throw Error("Für Stilbeispiele bitte einen direkten HTTPS-Medienlink verwenden.");
    if (/(^|\.)(youtube\.com|youtu\.be|tiktok\.com|instagram\.com)$/.test(u.hostname))
      throw Error("Das ist eine Videoseite. Gib die Referenz als Videodatei, als Screenshots oder in deinen Worten mit und entferne den Seitenlink.");
    const video = /\.(mp4|mov|webm|m4v)$/i.test(u.pathname);
    let jpeg;
    try { jpeg = await sample(u.href, video, true); }
    catch {
      try { if (video) throw Error(); jpeg = await sample(u.href, true, true); }
      catch { throw Error("Der Link liefert kein lesbares Medium oder der Anbieter sperrt die Bildanalyse. Bitte die Datei auswählen oder den Stil beschreiben und den Link entfernen."); }
    }
    items.push({name:(u.pathname.split("/").pop() || u.hostname).slice(0,220), jpeg});
  }
  return items;
}
async function makePlan(revise) {
  if (busy) return;
  busy = true; controls(); const msg = revise ? "plan-status" : "message";
  localPhase={request:Date.now().toString(36)+Math.random().toString(36).slice(2),started:Date.now()/1000,state:"running",
    message:$("files").files.length || mediaLinks().length ? "Stilbeispiele im Browser für die Bildanalyse vorbereiten" : "Filmidee an die lokale Regie senden"};
  showPhase(); notice(msg,"Der aktuelle Schritt steht unter „Dein Regieplan“.");
  $("review").scrollIntoView({block:"start",behavior:"smooth"});
  try {
    const media = await examples();
    const previous = record?.id;
    localPhase.message="Anfrage an die lokale Regie senden"; showPhase();
    const result = await api("/api/regie/plan", {
      idea:$("idea").value, examples:$("examples").value, change:revise ? $("change").value : "",
      voice:$("voice").value || "",motion:motion?.id || "",dialogue:$("dialogue").value,check_brief:true,
      previous, output:readOutput(), request:localPhase.request, portraits:pictureInputs(), reuse_references:$("reuse").checked, references:media, allow_vision_download:$("allow-vision").checked
    });
    dirty = false; $("change").value = ""; $("files").value = ""; $("url").value = "";
    $("reuse").checked = true; displayPlan(result); persist();
    localPhase={...localPhase,state:"done",message:"Regieplan fertig · bereit zur Freigabe",plan_id:result.id};
    if (state) state.planning=localPhase;
    notice("message", "Dein Plan ist bereit. Lies ihn durch oder beschreibe, was du ändern möchtest.");
    $("review").scrollIntoView({block:"start",behavior:"smooth"});
  } catch(e) {
    notice(msg,e.message,true); localPhase={...localPhase,state:"error",message:e.message};
    if (state?.planning?.request===localPhase.request) state.planning=localPhase;
  }
  finally { busy = false; controls(); showPhase(); }
}
function showJob(job) {
  if (!job) return;
  const active = running(job), url = job.state === "done" ? job.video : "";
  $("render").hidden = false; $("job-title").textContent = job.title || "Dein Film";
  $("job-message").textContent = job.message || (url ? "Dein Film ist fertig." : "");
  const now=Date.now()/1000, elapsed=n=>Math.max(0,Math.floor(n/60))+" min "+Math.max(0,Math.floor(n)%60)+" s";
  $("render-signal").textContent=active ? [job.render_detail,job.render_total>0 && job.render_step!=null ? job.render_step+" / "+job.render_total+" im aktuellen Schritt" : "",job.shot_started?"Szene seit "+elapsed(now-job.shot_started):"",job.last_signal?"Letzte Renderermeldung vor "+elapsed(now-job.last_signal):"Warte auf die erste Renderermeldung"].filter(Boolean).join(" · ") : "";
  $("cancel").hidden = !active; $("cancel").disabled = job.state === "cancelling";
  $("progress").hidden = !active;
  const live = active && job.live_preview;
  $("live").hidden = !live;
  if (live && $("live").getAttribute("src") !== live) $("live").src = live;
  if (job.progress == null) $("progress").removeAttribute("value"); else $("progress").value = job.progress;
  $("video").hidden = $("download").hidden = !url;
  if (url && $("video").getAttribute("src") !== url) {
    $("video").src = url; $("download").href = url + "?download=1";
    $("download").download = url.endsWith(".webm") ? "Mein-Film.webm" : "Mein-Film.mp4";
  } else if (!url && $("video").hasAttribute("src")) {
    $("video").pause(); $("video").removeAttribute("src"); $("video").load();
  }
}
async function selectFilm(job) {
  historyChoice = job;
  showJob(job);
  $("render").scrollIntoView({block:"start"});
  $("film-details").hidden = false;
  $("variation").hidden = true;
  const panel = $("film-info");
  panel.replaceChildren(node("p","Filmdaten werden geladen …"));
  try {
    const data = await api("/api/history/details",{job:job.id});
    const saved = data.direction;
    if (historyChoice !== job) return;
    panel.replaceChildren();
    function field(label, value) {
      if (value) panel.append(node("strong",label),node("p",value));
    }
    const out = job.output || saved?.output || {};
    field("Ausgabe",[out.aspect === "auto" ? saved?.plan.aspect : out.aspect,
      out.width && out.height ? out.width+" × "+out.height : out.resolution && out.resolution+"p",
      out.fps && out.fps+" FPS",out.container?.toUpperCase(),sec(job.seconds)+" s"].filter(Boolean).join(" · "));
    if (saved) {
      field("Filmidee",saved.idea);
      field("Letzter Änderungswunsch",saved.change);
      field("Stilvorgaben",saved.examples);
      for (const ref of saved.references || []) field(ref.name,ref.description);
      field("Modelbilder",saved.portraits?.map(p=>p.name).join(", "));
      field("Bewegungsvorlage",saved.motion);
      field("Stimme",Array.from($("voice").options || []).find(o=>saved.voice && o.value===saved.voice)?.textContent || saved.voice);
      field("Dialog",saved.dialogue);
      field("Regieplan",saved.plan.summary);
      saved.plan.shots.forEach((shot,i)=>field("Szene "+(i+1)+" · "+sec(shot.seconds)+" s",shot.plain));
    } else field("Regieplan","Für diesen älteren Film ist kein Regieplan hinterlegt.");
    const prompt = data.prompt || saved?.plan.shots.map(s=>s.submitted).join("\n\n");
    if (prompt) {
      const details=node("details","");
      details.append(node("summary","Anweisungen an die Video-KI"),node("pre",prompt));
      panel.append(details);
    }
    if (data.settings?.length) {
      const details=node("details","");
      details.append(node("summary","Technische Rendereinstellungen je Szene"),node("pre",JSON.stringify(data.settings,null,2)));
      panel.append(details);
    }
    $("variation").hidden = !saved;
  } catch(e) { if(historyChoice===job) panel.replaceChildren(node("p",e.message)); }
}
action("variation",async()=>{
  if (!historyChoice || busy) return;
  if (($("idea").value.trim() || $("change").value.trim()) &&
      !window.confirm("Die Vorlage als neuen Entwurf öffnen und den aktuellen Editorinhalt ersetzen?")) return;
  const job=historyChoice;
  busy=true;controls();
  try {
    const saved=await api("/api/history/variation",{job:job.id});
    loadEditor(saved);
    notice("plan-status","Vorlage geladen. Beschreibe deine Variation oder bestätige den übernommenen Plan.");
    $("review").scrollIntoView({block:"start"});
  } finally {busy=false;controls();}
});
let filmList=[];
function drawHistory() {
  const favorites=$("favorites-only").checked;
  const visible=filmList.filter(job=>!favorites || job.favorite);
  $("history").replaceChildren(...visible.map(job => {
    const row=node("div","");
    const button=node("button",job.title || "Film"); button.className="film";
    button.append(node("small",(job.created ? new Date(job.created*1000).toLocaleString("de-DE")+" · " : "")+sec(job.seconds)+" s"));
    button.onclick=()=>selectFilm(job);
    const star=node("button",job.favorite ? "★ Favorit entfernen" : "☆ Als Favorit markieren");
    star.className="link";
    star.onclick=async()=>{
      star.disabled=true;
      try {
        const saved=await api("/api/history/favorite",{job:job.id,enabled:!job.favorite});
        job.favorite=saved.favorite;drawHistory();
      } catch(e) {star.disabled=false;notice("history-note",e.message,true);}
    };
    row.append(button,star);return row;
  }));
  if(!visible.length) $("history").append(node("p",favorites ? "Noch keine Favoriten." : "Hier erscheinen deine fertigen Filme."));
}
$("favorites-only").onchange=drawHistory;
async function history() {
  filmList=await api("/api/history");
  drawHistory();
}
async function refresh() {
  if (polling) return;
  polling = true;
  try {
    state = await api("/api/state"); const job = state.job;
    if(!savingAutostart){$("autostart").checked=state.autostart===true;$("autostart").disabled=typeof state.autostart!=="boolean";}
    $("current-film").hidden=!running(job);
    if(running(job))$("current-film").textContent="Laufender Auftrag · "+(job.title || "Film")+" · Szene "+((job.shot_index || 0)+1)+" von "+(job.shots?.length || 1);
    $("production-state").textContent=state.production?.message || "Lokale Video-KI";
    $("prepare-model").hidden=!(state.production?.state==="error" || (!state.production && state.ready));
    if (state.planning?.state==="running" && localPhase?.state!=="running") localPhase=null;
    showPhase();
    $("setup").hidden = state.ready;
    $("setup-message").textContent = state.setup?.message || "Für die lokale Videoerstellung fehlen Dateien (Gesamtumfang der Modelle: " + state.download_gb + " GB).";
    $("setup-start").disabled = state.setup?.state === "running";
    showJob(historyChoice || job);
    const key = job?.state === "done" ? job.id : "";
    if (key !== historyKey) { await history(); historyKey = key; }
    controls();
  } finally { polling = false; }
}
async function confirmPlan() {
  if ($("confirm").disabled || !record) return;
  busy = true; controls();
  try {
    const job = await api("/api/regie/confirm", {id:record.id, approved:true, retry:!!record.job});
    historyChoice = null; $("film-details").hidden=true; record.job = job.id; persist(); showJob(job);
    notice("plan-status", "Der bestätigte Plan ist zur Erstellung freigegeben.");
    await refresh(); $("render").scrollIntoView({block:"start",behavior:"smooth"});
  } catch(e) { notice("plan-status", e.message, true); }
  finally { busy = false; controls(); }
}
function action(button, handler) {
  $(button).onclick = () => Promise.resolve().then(handler).catch(e => notice("message", e.message, true));
}
for (const id of ["idea","examples","url","files","reuse"]) $(id).addEventListener("input", changed);
for (const id of Object.keys(defaultOutput)) $(id).addEventListener("change",changed);
$("voice").onchange=changed;$("dialogue").oninput=changed;
$("change").oninput = () => { persist(); controls(); };
action("example", () => {
  $("idea").value = "Ein 11 Sekunden langer Hochkant-Werbespot für EMBERHOUSE. Ein Double Smash Cheeseburger fliegt auseinander und kracht im Takt wieder zusammen. Warmes Feuerlicht, Käsefäden und brutzelnder Sound. Am Ende steht er auf dunklem Marmor, dahinter die schwarze Box mit dem kupferfarbenen Flammenlogo. Keine Menschen, keine Schrift.";
  changed();
});
action("plan", () => makePlan(false)); action("revise", () => makePlan(true)); action("confirm", confirmPlan);
function loadEditor(saved) {
  $("model-set").value="";$("model-name").value="";
  $("idea").value=saved.idea; $("examples").value=saved.examples; $("change").value="";
  $("files").value=""; $("url").value=""; $("reuse").checked=true;
  portraits=saved.portraits || []; drawPortraits(); dirty=false;
  restoreOutput(saved.output);
  $("voice").value=saved.voice||"";$("dialogue").value=saved.dialogue||"";motion=saved.motion?{id:saved.motion,name:"Gespeicherte Bewegungsvorlage"}:null;showMotion();
  displayPlan(saved); persist(); showPhase();
}
action("recover-plan",async () => loadEditor(await api("/api/regie/open",{id:state.planning.plan_id})));
action("folder", () => api("/api/open-folder", {}));
action("setup-start", async () => { await api("/api/setup", {}); await refresh(); });
action("cancel", async () => { await api("/api/cancel", {}); await refresh(); });
action("quit", async () => {
  await api("/api/quit", {}); clearInterval(timer); busy = true; controls();
  notice("message", "Webstudio wurde beendet. Du kannst diesen Tab schließen.");
});
async function init() {
  token = (await api("/api/session")).token;
  modelSets = await api("/api/regie/modelle"); drawSets();
  let draft; try { draft = JSON.parse(localStorage.getItem("regie-entwurf")); } catch {}
  if (draft) {
    for (const k of ["idea","examples","change","url"]) $(k).value = draft[k] || "";
    $("reuse").checked = draft.reuse !== false; dirty = !!draft.dirty;
    if (draft.id) {
      try { displayPlan(await api("/api/regie/open", {id:draft.id})); }
      catch(e) { notice("message", e.message, true); }
    }
    portraits = draft.portraits || record?.portraits || [];
  }
  drawPortraits();
  restoreOutput(draft?.output || record?.output);
  await voices(draft?.voice ?? record?.voice ?? "");$("dialogue").value=draft?.dialogue ?? record?.dialogue ?? "";motion=draft?.motion || null;showMotion();
  await refresh(); await history(); controls();
  timer = setInterval(() => refresh().catch(() => notice("message", "Die Verbindung zum lokalen Studio ist unterbrochen.", true)), 2500);
}
controls(); init().catch(e => notice("message", e.message, true));
