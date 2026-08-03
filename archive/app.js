/* =========================================================
   MaintLink — logique de l'application (vanilla JS)
   ========================================================= */
'use strict';

const STORE = 'maintlink-v1';
const uid = () => 'r' + Math.floor(performance.now() * 1000).toString(36) + Math.floor(Math.random() * 1e6).toString(36);

const seedMachines = () => ([
  { id:'m1', name:'Presse hydraulique A2', line:'Ligne 1', state:'ok',     meta:'Cycle nominal · 142 t' },
  { id:'m2', name:'Convoyeur principal',   line:'Ligne 1', state:'warn',   meta:'Vibration anormale détectée' },
  { id:'m3', name:'Four de traitement',    line:'Ligne 2', state:'ok',     meta:'Température stable · 780°C' },
  { id:'m4', name:'Robot de soudure R7',   line:'Ligne 2', state:'danger', meta:'ARRÊT — défaut axe 3' },
]);

let db = load();
function load(){
  try { const d = JSON.parse(localStorage.getItem(STORE)); if (d && d.machines) return d; } catch(e){}
  return { machines: seedMachines(), requests: [], _tab:'recues', _view:'combined' };
}
function save(){ localStorage.setItem(STORE, JSON.stringify(db)); }

const stateLabel  = { ok:'OK', warn:'Alerte', danger:'Panne' };
const statusLabel = { envoyee:'Envoyée', recue:'Reçue', planifiee:'Planifiée', en_cours:'En cours', terminee:'Terminée' };
const prioLabel   = { haute:'Haute', moyenne:'Moyenne', basse:'Basse' };
const activeStatuses = ['envoyee','recue','planifiee','en_cours'];

const $ = s => document.querySelector(s);
function fmt(ts){
  const d = new Date(ts);
  return d.toLocaleDateString('fr-FR',{day:'2-digit',month:'short'}) + ' ' +
         d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
}

/* ---------- rendu : usine ---------- */
function renderMachines(){
  $('#machines').innerHTML = db.machines.map(m => {
    const canRequest = m.state !== 'ok';
    return `<div class="card machine">
      <span class="dot ${m.state}"></span>
      <div><div class="name">${m.name}</div><div class="meta">${m.line} · ${m.meta}</div></div>
      <span class="spacer"></span>
      <span class="pill ${m.state}">${stateLabel[m.state]}</span>
      ${canRequest ? `<button class="btn btn-usine btn-sm" data-req="${m.id}">Demander une intervention</button>` : ''}
    </div>`;
  }).join('');
}

function renderUsineRequests(){
  const el = $('#usine-requests');
  const list = db.requests.slice().reverse();
  if (!list.length){
    el.innerHTML = `<div class="empty">Aucune demande envoyée pour l'instant.<br>Cliquez « Demander une intervention » sur une machine en alerte.</div>`;
    return;
  }
  el.innerHTML = list.map(r => `
    <div class="req p-${r.priorite}">
      <div class="top"><span class="rtitle">${r.machineName}</span><span class="spacer"></span>
        <span class="status s-${r.status}">${statusLabel[r.status]}</span></div>
      <div class="desc">${esc(r.desc) || '—'}</div>
      <div class="foot"><span class="stamp">Envoyée ${fmt(r.created)}</span>
        ${r.rdv ? `<span class="stamp">· RDV ${fmt(r.rdv)}</span>` : ''}</div>
    </div>`).join('');
}

/* ---------- rendu : centrale ---------- */
function renderCentral(){
  const tab = db._tab || 'recues';
  const body = $('#central-body');
  $('#c-recues').textContent = db.requests.filter(r => r.status === 'envoyee').length;

  let list, emptyMsg;
  if (tab === 'recues'){
    list = db.requests.filter(r => activeStatuses.includes(r.status)).reverse();
    emptyMsg = 'Aucune demande en cours de traitement.';
  } else if (tab === 'planning'){
    list = db.requests.filter(r => ['planifiee','en_cours'].includes(r.status)).sort((a,b)=>(a.rdv||0)-(b.rdv||0));
    emptyMsg = 'Aucune intervention planifiée.<br>Planifiez une demande reçue pour la voir ici.';
  } else {
    list = db.requests.filter(r => r.status === 'terminee').reverse();
    emptyMsg = "L'historique des interventions réalisées apparaîtra ici.";
  }
  body.innerHTML = list.length ? list.map(reqCardCentral).join('') : `<div class="empty">${emptyMsg}</div>`;
}

function reqCardCentral(r){
  let actions = '';
  if (r.status === 'envoyee')        actions = `<button class="btn btn-primary btn-sm" data-adv="${r.id}:recue">Accuser réception</button>`;
  else if (r.status === 'recue')     actions = `<button class="btn btn-primary btn-sm" data-plan="${r.id}">Planifier</button>`;
  else if (r.status === 'planifiee') actions = `<button class="btn btn-primary btn-sm" data-adv="${r.id}:en_cours">Démarrer l'intervention</button>`;
  else if (r.status === 'en_cours')  actions = `<button class="btn btn-primary btn-sm" data-adv="${r.id}:terminee">Clôturer ✓</button>`;
  const isNew = r.status === 'envoyee';
  return `<div class="req p-${r.priorite}">
    <div class="top">${isNew ? '<span class="badge-new">NOUVEAU</span>' : ''}
      <span class="rtitle">${r.machineName}</span><span class="spacer"></span>
      <span class="status s-${r.status}">${statusLabel[r.status]}</span></div>
    <div class="desc">${esc(r.desc) || '—'} <span class="stamp">· Priorité ${prioLabel[r.priorite]}</span></div>
    <div class="foot"><span class="stamp">Reçue ${fmt(r.created)}</span>
      ${r.rdv ? `<span class="stamp">· RDV ${fmt(r.rdv)}</span>` : ''}
      <span class="spacer"></span><span class="actions">${actions}</span></div>
  </div>`;
}

function renderAll(){ renderMachines(); renderUsineRequests(); renderCentral(); save(); }
function esc(s){ return (s||'').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

/* ---------- flux : création de demande ---------- */
let pendingMachine = null;
function openReq(mid){
  const m = db.machines.find(x => x.id === mid); if (!m) return;
  pendingMachine = m;
  $('#f-machine').value  = m.name;
  $('#f-priorite').value = m.state === 'danger' ? 'haute' : 'moyenne';
  $('#f-desc').value     = m.meta;
  $('#overlay').classList.add('show');
}
function closeModal(){ $('#overlay').classList.remove('show'); pendingMachine = null; }

function sendRequest(){
  if (!pendingMachine) return;
  db.requests.push({
    id: uid(), machineId: pendingMachine.id, machineName: pendingMachine.name,
    desc: $('#f-desc').value.trim(), priorite: $('#f-priorite').value,
    status: 'envoyee', created: Date.now(), rdv: null
  });
  closeModal(); flyAcross(); renderAll();
  toast('Demande envoyée à la plateforme centrale →');
}

/* ---------- flux : traitement côté centrale ---------- */
function advance(id, to){
  const r = db.requests.find(x => x.id === id); if (!r) return;
  r.status = to;
  if (to === 'terminee'){
    const m = db.machines.find(x => x.id === r.machineId);
    if (m){ m.state = 'ok'; m.meta = 'Réparée · cycle nominal'; }
    db._tab = 'historique'; syncTabs();
    toast("Intervention clôturée — ajoutée à l'historique ✓");
  } else if (to === 'recue'){ toast("Réception accusée — l'usine est notifiée"); }
  else if (to === 'en_cours'){ toast('Intervention démarrée'); }
  renderAll();
}

function planifier(id){
  const r = db.requests.find(x => x.id === id); if (!r) return;
  const d = new Date(Date.now() + 24*3600*1000); d.setHours(9,0,0,0);
  r.rdv = d.getTime(); r.status = 'planifiee';
  db._tab = 'planning'; syncTabs();
  renderAll();
  toast("Intervention planifiée — RDV proposé à l'usine");
}

/* ---------- UI ---------- */
let toastTimer;
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
function flyAcross(){
  const f = $('#flow'); if (!f) return;
  f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
}
function syncTabs(){
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === (db._tab || 'recues')));
}
function applyView(){
  const v = db._view || 'combined';
  const stage = $('#stage');
  stage.classList.toggle('only-usine',   v === 'usine');
  stage.classList.toggle('only-central', v === 'central');
  document.querySelectorAll('.seg button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
}

/* ---------- événements ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-req],[data-adv],[data-plan],[data-view],.tab');
  if (!t) return;
  if (t.dataset.req)  return openReq(t.dataset.req);
  if (t.dataset.adv){ const [id,to] = t.dataset.adv.split(':'); return advance(id,to); }
  if (t.dataset.plan) return planifier(t.dataset.plan);
  if (t.dataset.view){ db._view = t.dataset.view; applyView(); save(); return; }
  if (t.classList.contains('tab')){ db._tab = t.dataset.tab; syncTabs(); renderCentral(); save(); }
});

$('#cancel').onclick  = closeModal;
$('#send').onclick    = sendRequest;
$('#overlay').onclick = e => { if (e.target.id === 'overlay') closeModal(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

$('#reset').onclick = () => {
  if (!confirm('Réinitialiser la démo ? Toutes les demandes seront effacées.')) return;
  const view = db._view;
  db = { machines: seedMachines(), requests: [], _tab:'recues', _view:view };
  syncTabs(); renderAll();
};

$('#seed').onclick = () => {
  const candidates = db.machines.filter(m => m.state === 'ok');
  if (!candidates.length){ toast('Toutes les machines sont déjà en alerte'); return; }
  const m = candidates[Math.floor(Math.random() * candidates.length)];
  const scen = [['warn','Surchauffe palier détectée'],['warn','Baisse de pression détectée'],['danger','ARRÊT — capteur HS']];
  const s = scen[Math.floor(Math.random() * scen.length)];
  m.state = s[0]; m.meta = s[1];
  renderMachines(); save();
  toast('⚠️ Nouvelle alerte : ' + m.name);
};

/* ---------- init ---------- */
syncTabs(); applyView(); renderAll();
