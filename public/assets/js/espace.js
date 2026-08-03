/* =========================================================
   Espace entreprise — session, données persistantes & CRUD
   ========================================================= */
'use strict';

const DB_KEY = 'maintlink-db-v1';
const SESSION_KEY = 'maintlink-session';

const USINES = ['Usine Nord — Bizerte', 'Sud Textile — Sfax', 'Agro Delta — Tunis', 'Métal Plus — Gabès'];
const TECHS  = ['Sami K.', 'Rania H.', 'Mehdi T.'];

const roleLabel = { admin:'Administrateur', responsable:'Responsable', technicien:'Technicien' };
// le technicien n'a aucun accès aux devis, factures et bilan
// technicien : pas d'accès aux données commerciales.
// responsable : son rôle = affecter les tâches, rédiger devis/factures, traiter les demandes.
//   Il ne gère PAS de liste globale d'interventions ni de tâches : il les voit par technicien.
const HIDDEN = {
  technicien:  ['factures','devis','bilan','messages','clientfiche','techfiche','rdv','planning'],
  responsable: ['interventions','taches'],
};

const statutInt = { en_cours:['warn','En cours'], terminee:['ok','Terminée'], planifiee:['blue','Planifiée'] };
const statutFac = { payee:['ok','Payée'], partielle:['blue','Partielle'], attente:['warn','En attente'], retard:['danger','En retard'] };
const methodePay = { '':'—', especes:'Espèces', cheque:'Chèque', virement:'Virement', carte:'Carte bancaire', traite:'Traite' };
// reste à payer d'une facture
function resteFacture(f){ return f.statut==='payee' ? 0 : Math.max(0, Number(f.montant||0) - Number(f.paye||0)); }
const prioTache = { haute:['danger','Haute'], moyenne:['warn','Moyenne'], basse:['grey','Basse'] };

const MOIS = ['JAN','FÉV','MAR','AVR','MAI','JUIN','JUIL','AOÛ','SEP','OCT','NOV','DÉC'];
const JOURS = ['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
const MOIS_LONG = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const BILAN_MOIS = [{m:'Fév',v:82},{m:'Mar',v:95},{m:'Avr',v:78},{m:'Mai',v:110},{m:'Juin',v:124},{m:'Juil',v:96}];

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const uid = () => 'x' + Math.floor(performance.now()).toString(36) + Math.floor(Math.random()*1e5).toString(36);
const esc = s => (s==null?'':String(s)).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const eur = n => Number(n||0).toLocaleString('fr-FR') + ' DT';
const initials = n => (n||'').split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase();
function fmtDate(d){ if(!d) return ''; if(d.includes('/')) return d; const [y,m,dd]=d.split('-'); return `${dd}/${m}/${y}`; }
function dayBox(iso){ const p=(iso||'').split('-'); return { j:p[2]||'--', m:MOIS[(+p[1]||1)-1]||'' }; }
function fmtDateLong(iso){ const dt=new Date(iso+'T00:00:00'); if(isNaN(dt)) return iso;
  const s=`${JOURS[dt.getDay()]} ${dt.getDate()} ${MOIS_LONG[dt.getMonth()]} ${dt.getFullYear()}`; return s.charAt(0).toUpperCase()+s.slice(1); }
function emptyRow(cols){ return `<tr><td colspan="${cols}" style="text-align:center;padding:26px;color:var(--muted)">Aucun élément. Cliquez « Nouveau » pour en ajouter.</td></tr>`; }

/* ---------- base de données (persistée) ---------- */
// Base VIDE : la plateforme démarre à blanc et se remplit avec les vraies demandes.
function seedDB(){ return { interventions:[], factures:[], rdv:[], taches:[], messages:[], devis:[] }; }
const COLLECTIONS = ['interventions','factures','rdv','taches','messages','devis'];
function loadDB(){
  let d = {};
  try{ d = JSON.parse(localStorage.getItem(DB_KEY)) || {}; }catch(e){}
  // si la base n'a jamais été initialisée, on part des données d'exemple —
  // mais on conserve ce qui existe déjà (ex. demandes envoyées depuis le site public)
  const base = d.interventions ? d : Object.assign(seedDB(), d);
  COLLECTIONS.forEach(k => { if(!Array.isArray(base[k])) base[k] = []; });
  try{ localStorage.setItem(DB_KEY, JSON.stringify(base)); }catch(e){}
  return base;
}
// enregistre en local ET sur le serveur — sauf pour le technicien,
// qui ne reçoit qu'une vue partielle et passe par des actions dédiées.
function saveDB(){
  try{ localStorage.setItem(DB_KEY,JSON.stringify(db)); }catch(e){}
  if(window.API && !(session && session.role === 'technicien')) API.enregistrer(db);
}

let db = loadDB();

/* ---------- rendus ---------- */
function renderDashboard(){
  const ints = db.interventions;
  $('#dash-int').innerHTML = ints.slice(0,5).map(i=>{ const [c,l]=statutInt[i.statut]||['grey',i.statut];
    return `<tr><td><div class="m">${esc(i.machine)}</div><div class="s">${esc(i.usine)}</div></td>
      <td>${esc(i.type)}</td><td>${esc(i.tech)}</td><td><span class="tag ${c}">${l}</span></td></tr>`;
  }).join('') || emptyRow(4);

  if(session && session.role === 'technicien') renderProfil();
  else { renderEffectifResume(); renderClientsResume(); }
  const rdvs = db.rdv.slice().sort((a,b)=>a.date.localeCompare(b.date)).slice(0,4);
  $('#dash-rdv').innerHTML = rdvs.map(r=>{ const b=dayBox(r.date);
    return `<div class="rdv rdv-clic" data-rdv="${r.id}"><div class="date"><b>${b.j}</b><span>${b.m}</span></div>
      <div><div class="t">${esc(r.titre)}</div><div class="d">${esc(r.usine)}</div></div>
      <div class="time">${esc(r.heure)}</div></div>`;
  }).join('') || `<div class="empty" style="margin:10px">Aucun rendez-vous.</div>`;
}

const ICO_UPLOAD   = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`;
const ICO_DOWNLOAD = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;

function renderInterventions(){
  const tech = session && session.role === 'technicien';
  $('#int-body').innerHTML = db.interventions.map(i=>{ const [c,l]=statutInt[i.statut]||['grey',i.statut];
    const rap = i.rapport
      ? `<a class="rap" href="/rapports/${encodeURIComponent(i.rapport.fichier)}" title="Télécharger le rapport">📄 ${esc(i.rapport.nom)}</a>`
      : '';
    // seul le technicien importe un rapport ; le responsable le consulte et le télécharge
    const btnRap = tech
      ? `<button class="btn primary btn-rap" data-rapport="${i.id}">${ICO_UPLOAD} ${i.rapport?'Remplacer le rapport':'Importer mon rapport'}</button>`
      : (i.rapport
          ? `<a class="ib" href="/rapports/${encodeURIComponent(i.rapport.fichier)}" title="Télécharger le rapport de ${esc(i.rapport.par||'')}">${ICO_DOWNLOAD}</a>`
          : `<span class="s" title="Le technicien n'a pas encore déposé son rapport">—</span>`);
    return `<tr><td class="s">${fmtDate(i.date)}</td>
      <td><div class="m">${esc(i.machine)}</div><div class="s">${esc(i.usine)}</div>${rap}</td>
      <td>${esc(i.type)}</td><td>${esc(i.tech)}</td><td><span class="tag ${c}">${l}</span></td>
      <td class="act">
        ${btnRap}
        <button class="ib" data-edit="interventions:${i.id}" title="Modifier">✎</button>
        ${tech ? '' : `<button class="ib" data-del="interventions:${i.id}" title="Supprimer">🗑</button>`}</td></tr>`;
  }).join('') || emptyRow(6);
}

/* ---------- import d'un rapport de travail ---------- */
function importerRapport(id){
  const input = $('#file-rapport');
  input.value = '';
  input.onchange = () => {
    const f = input.files && input.files[0]; if(!f) return;
    if(f.size > 3 * 1024 * 1024) return alert('Fichier trop volumineux (3 Mo maximum).');
    const fr = new FileReader();
    fr.onload = async () => {
      const b64 = String(fr.result).split(',')[1] || '';
      try {
        const r = await API.envoyerRapport(id, f.name, b64);
        const it = db.interventions.find(x=>x.id===id);
        if(it && r && r.rapport) it.rapport = r.rapport;
        renderInterventions();
        alert('Rapport « ' + f.name + ' » importé.');
      } catch(e){ alert((e.data && e.data.erreur) || "Import impossible."); }
    };
    fr.readAsDataURL(f);
  };
  input.click();
}

// interventions terminées, avec rapport importé, pas encore facturées
function aFacturer(){ return db.interventions.filter(i => i.statut==='terminee' && i.rapport && !i.facturee); }

function renderFactures(){
  // bloc « À facturer » : le technicien a rendu son rapport -> prêt pour la facture
  const af = aFacturer();
  const zone = $('#fac-afacturer');
  if(zone){
    zone.innerHTML = af.length ? `
      <div class="card-block" style="border-left:4px solid var(--red)">
        <div class="toolbar"><h3 style="margin:0">🧾 À facturer <span class="badge" style="background:var(--red)">${af.length}</span></h3></div>
        <p style="color:var(--muted);font-size:13px;margin:0 0 14px">Interventions terminées dont le technicien a déposé le rapport.</p>
        <table><thead><tr><th>Date</th><th>Intervention / Usine</th><th>Technicien</th><th>Rapport</th><th class="act"></th></tr></thead>
          <tbody>${af.map(i=>`<tr>
            <td class="s">${fmtDate(i.date)}</td>
            <td><div class="m">${esc(i.machine)}</div><div class="s">${esc(i.usine)}</div></td>
            <td>${esc(i.tech)}</td>
            <td>${i.rapport?`<a class="rap" href="/rapports/${encodeURIComponent(i.rapport.fichier)}">📄 ${esc(i.rapport.nom)}</a>`:'—'}</td>
            <td class="act"><button class="btn primary" data-facturer="${i.id}">Rédiger la facture</button></td>
          </tr>`).join('')}</tbody></table>
      </div>` : '';
  }

  let total=0, du=0;
  $('#fac-body').innerHTML = db.factures.map(f=>{ const m=Number(f.montant||0); total+=m;
    const reste=resteFacture(f); const regle=Math.max(0, m-reste); du+=reste;
    const [c,l]=statutFac[f.statut]||['grey',f.statut];
    const fichier = f.fichier
      ? `<a class="rap" href="/factures/${encodeURIComponent(f.fichier.fichier)}" title="Télécharger le fichier">📎 ${esc(f.fichier.nom)}</a>`
      : '<span class="s">—</span>';
    const methode = f.methode ? `<div class="s">${methodePay[f.methode]||esc(f.methode)}</div>` : '';
    return `<tr><td class="m">${esc(f.num)}</td><td>${esc(f.usine)}</td><td class="s">${fmtDate(f.date)}</td>
      <td class="m">${eur(m)}</td>
      <td>${regle?`<span class="m">${eur(regle)}</span>`:'<span class="s">—</span>'}${methode}</td>
      <td>${reste>0?`<span class="m" style="color:var(--red)">${eur(reste)}</span>`:'<span class="tag ok">Soldée</span>'}</td>
      <td><span class="tag ${c}">${l}</span></td>
      <td>${fichier}</td>
      <td class="act">
        <button class="ib" data-facfichier="${f.id}" title="${f.fichier?'Remplacer le fichier':'Importer le fichier de la facture'}">${ICO_UPLOAD}</button>
        <button class="ib" data-edit="factures:${f.id}" title="Modifier">✎</button>
        <button class="ib" data-del="factures:${f.id}" title="Supprimer">🗑</button></td></tr>`;
  }).join('') || emptyRow(9);
  $('#fac-total').textContent = eur(total);
  $('#fac-du').textContent = eur(du);
}

// importer le fichier PDF/scan d'une facture
function importerFactureFichier(id){
  const input = $('#file-facture'); input.value='';
  input.onchange = () => {
    const f = input.files && input.files[0]; if(!f) return;
    if(f.size > 5*1024*1024) return alert('Fichier trop volumineux (5 Mo maximum).');
    const fr = new FileReader();
    fr.onload = async () => {
      const b64 = String(fr.result).split(',')[1] || '';
      try{
        const r = await API.envoyerFactureFichier(id, f.name, b64);
        const fa = db.factures.find(x=>x.id===id); if(fa && r && r.fichier) fa.fichier = r.fichier;
        renderFactures(); toast('Fichier « '+f.name+' » joint à la facture.');
      }catch(e){ alert((e.data && e.data.erreur) || 'Import impossible.'); }
    };
    fr.readAsDataURL(f);
  };
  input.click();
}

// rédiger la facture à partir d'une intervention (pré-remplie)
let factureDepuisInt = null;
function ouvrirFactureDepuisIntervention(id){
  const it = db.interventions.find(x=>x.id===id); if(!it) return;
  factureDepuisInt = id;
  openForm('factures');
  const set=(n,v)=>{ const el=$(`#modal-fields [name="${n}"]`); if(el && v!=null) el.value=v; };
  set('usine', it.usine);
  set('date', new Date().toISOString().slice(0,10));
  set('statut', 'attente');
  $('#modal-title').textContent = 'Rédiger la facture — ' + it.machine;
}

function renderRdv(){
  const tech = session && session.role === 'technicien';
  const list = db.rdv.slice().sort((a,b)=>a.date.localeCompare(b.date));
  $('#rdv-list').innerHTML = list.length ? list.map(r=>{ const b=dayBox(r.date);
    return `<div class="rdv rdv-clic" data-rdv="${r.id}"><div class="date"><b>${b.j}</b><span>${b.m}</span></div>
      <div><div class="t">${esc(r.titre)}</div><div class="d">${esc(r.usine)} · ${esc(r.tech)}</div></div>
      <div class="time">${esc(r.heure)}</div>
      ${tech ? '' : `<div class="act" style="margin-left:12px"><button class="ib" data-edit="rdv:${r.id}">✎</button>
        <button class="ib" data-del="rdv:${r.id}">🗑</button></div>`}</div>`;
  }).join('') : `<div class="empty" style="padding:30px">Aucun rendez-vous.</div>`;
}

function renderPlanning(){
  const byDay = {};
  db.rdv.slice().sort((a,b)=>a.date.localeCompare(b.date) || (a.heure||'').localeCompare(b.heure||''))
    .forEach(r=>{ (byDay[r.date]=byDay[r.date]||[]).push(r); });
  const days = Object.keys(byDay).sort();
  $('#plan-body').innerHTML = days.length ? days.map(d=>`
    <div class="day"><h4>${fmtDateLong(d)}</h4>
      ${byDay[d].map(r=>`<div class="slot"><span class="h">${esc(r.heure)}</span>
        <span>${esc(r.titre)}</span><span class="who">${esc(r.usine)} · ${esc(r.tech)}</span></div>`).join('')}
    </div>`).join('') : `<div class="empty" style="padding:30px">Aucun rendez-vous planifié.</div>`;
}

let tacheFilter = 'all';
function renderTaches(){
  const list = db.taches.filter(t=>tacheFilter==='all'||(tacheFilter==='todo'&&!t.done)||(tacheFilter==='done'&&t.done));
  $('#taches-list').innerHTML = list.length ? list.map(t=>{ const [c,l]=prioTache[t.prio]||['grey','—']; const [ec,el]=etatTache[etatDe(t)]||['grey','—'];
    return `<div class="task ${t.done?'done':''}"><input type="checkbox" data-task="${t.id}" ${t.done?'checked':''}>
      <span class="tk-body"><span class="tk-t">${esc(t.t)}</span>${t.usine?`<span class="tk-d">${esc(t.usine)}</span>`:''}</span>
      <span class="tag ${ec}">${el}</span>
      <span class="tag ${c}">${l}</span>
      <button class="ib" data-del="taches:${t.id}" style="margin-left:8px" title="Supprimer">🗑</button></div>`;
  }).join('') : `<div class="empty" style="padding:30px">Aucune tâche dans cette vue.</div>`;
  updateTaskBadge();
}
function updateTaskBadge(){ const n=db.taches.filter(t=>!t.done).length; const b=$('#task-badge'); if(b){ b.textContent=n; b.style.display=n?'':'none'; } }
const etatTache = { afaire:['grey','À faire'], encours:['warn','En cours'], terminee:['ok','Terminée'] };
function etatDe(t){ return t.etat || (t.done ? 'terminee' : 'afaire'); }

// change l'état d'une tâche via le serveur (autorité) ; « terminée » crée une intervention
async function setTacheEtat(id, etat){
  const t = db.taches.find(x=>x.id===id);
  const versTerminee = etat === 'terminee' && t && etatDe(t) !== 'terminee' && !t.converti;
  try{
    await API.tacheEtat(id, etat);
    db = await API.charger();
    COLLECTIONS.forEach(k => { if(!Array.isArray(db[k])) db[k] = []; });
  }catch(e){ alert((e.data && e.data.erreur) || "Action impossible — le serveur est-il démarré ?"); return; }
  rerenderCurrent(); updateTaskBadge();
  if($('#panel-profil') && !$('#panel-profil').hidden) renderProfil();
  if(versTerminee) toast('✓ Tâche terminée — une intervention a été enregistrée.');
}
function toast(msg){ let t=$('#toast'); if(!t){ t=document.createElement('div'); t.id='toast'; t.className='toast'; document.body.appendChild(t); }
  t.textContent=msg; t.classList.add('show'); clearTimeout(window._tt); window._tt=setTimeout(()=>t.classList.remove('show'),3200); }
function addTache(txt){ db.taches.unshift({id:uid(),t:txt,usine:'',prio:'moyenne',etat:'afaire',done:false}); saveDB(); renderTaches(); }

/* ---------- messages reçus depuis le site public ---------- */
const typeMsg = { devis:['blue','Devis'], intervention:['danger','Intervention'], info:['grey','Information'] };
function renderMessages(){
  const list = db.messages;
  $('#msg-list').innerHTML = list.length ? list.map(m=>{
    const [c,l] = typeMsg[m.type] || ['grey','Demande'];
    return `<div class="msg ${m.lu?'':'unread'}">
      <div class="msg-top">
        <span class="tag ${c}">${l}</span>
        <span class="msg-from">${esc(m.nom)}</span>
        <span class="msg-contact">${esc(m.contact)}</span>
        ${m.usine?`<span class="tag grey">🏭 ${esc(m.usine)}</span>`:'<span class="tag grey">Site public</span>'}
        ${m.priorite==='haute'?'<span class="tag danger">Priorité haute</span>':''}
        <span class="spacer"></span>
        <span class="stamp">${fmtDate(m.date)}</span>
      </div>
      <div class="msg-body">${esc(m.message)}</div>
      ${m.statut==='affecte' ? `<div class="msg-rep" style="background:var(--ok-bg);border-left-color:var(--ok)">
        <b>✓ Acceptée et affectée à ${esc(m.affecteA)}</b>
        <div>Une tâche à faire a été créée pour ce technicien.</div>
      </div>` : ''}
      <div class="msg-act">
        ${m.statut==='affecte'
          ? `<button class="btn" data-affecter="${m.id}">Réaffecter</button>`
          : `<button class="btn primary" data-affecter="${m.id}">✓ Accepter et affecter à un technicien</button>`}
        ${m.lu?'':`<button class="btn" data-msglu="${m.id}">✓ Marquer comme lu</button>`}
        <button class="btn" data-msgdevis="${m.id}">＋ Créer un devis</button>
        <button class="ib" data-del="messages:${m.id}" title="Supprimer">🗑</button>
      </div>
    </div>`;
  }).join('') : `<div class="empty" style="padding:30px">Aucune demande reçue pour le moment.<br>Les messages envoyés depuis la page Contact du site arrivent ici.</div>`;
  updateMsgBadge();
}
function updateMsgBadge(){ const n=db.messages.filter(m=>!m.lu).length; const b=$('#msg-badge'); if(b){ b.textContent=n; b.style.display=n?'':'none'; } }
function marquerLu(id){ const m=db.messages.find(x=>x.id===id); if(m){ m.lu=true; saveDB(); renderMessages(); renderMailPanel(); } }
function devisDepuisMessage(id){
  const m=db.messages.find(x=>x.id===id); if(!m) return;
  db.devis.unshift({ id:uid(), num:nextDevisNum(), date:m.date, client:m.nom, objet:m.message.slice(0,120), montant:0, statut:'nouveau' });
  m.lu = true; saveDB(); toastGo('devis');
}

/* ---------- devis ---------- */
const statutDevis = { nouveau:['blue','Nouveau'], envoye:['warn','Envoyé'], accepte:['ok','Accepté'], refuse:['danger','Refusé'] };
function nextDevisNum(){ let max=0; db.devis.forEach(d=>{ const n=parseInt((d.num||'').split('-').pop(),10); if(!isNaN(n)&&n>max)max=n; }); return 'D-2026-'+String(max+1).padStart(3,'0'); }
function renderDevis(){
  let total=0;
  $('#devis-body').innerHTML = db.devis.map(d=>{ const m=Number(d.montant||0); total+=m;
    const [c,l]=statutDevis[d.statut]||['grey',d.statut];
    return `<tr><td class="m">${esc(d.num)}</td><td>${esc(d.client)}</td><td class="s">${fmtDate(d.date)}</td>
      <td class="s">${esc(d.objet)}</td><td class="m">${m?eur(m):'—'}</td>
      <td><span class="tag ${c}">${l}</span></td>
      <td class="act">
        ${d.statut==='accepte'?`<button class="ib" data-tofac="${d.id}" title="Convertir en facture">🧾</button>`:''}
        <button class="ib" data-edit="devis:${d.id}" title="Modifier">✎</button>
        <button class="ib" data-del="devis:${d.id}" title="Supprimer">🗑</button></td></tr>`;
  }).join('') || emptyRow(7);
  $('#devis-total').textContent = eur(total);
  const nb = db.devis.filter(d=>d.statut==='nouveau').length;
  const b=$('#devis-badge'); if(b){ b.textContent=nb; b.style.display=nb?'':'none'; }
}
function devisVersFacture(id){
  const d=db.devis.find(x=>x.id===id); if(!d) return;
  db.factures.unshift({ id:uid(), num:nextFactureNum(), usine:d.usine||USINES[0], date:d.date, montant:Number(d.montant||0), statut:'attente' });
  saveDB(); toastGo('factures');
}
function toastGo(view){ saveDB(); go(view); }

// 6 derniers mois calculés à partir des vraies interventions
function moisRecents(){
  const court=['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Aoû','Sep','Oct','Nov','Déc'];
  const out=[], d=new Date();
  for(let i=5;i>=0;i--){
    const x=new Date(d.getFullYear(), d.getMonth()-i, 1);
    out.push({ key:`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}`, m:court[x.getMonth()] });
  }
  return out;
}
function renderBilan(){
  const mois = moisRecents().map(x => ({ m:x.m, v: db.interventions.filter(i=>(i.date||'').startsWith(x.key)).length }));
  const max = Math.max(1, ...mois.map(x=>x.v));
  $('#bilan-bars').innerHTML = db.interventions.length
    ? mois.map(x=>`<div class="bar"><span class="val">${x.v}</span>
        <div class="fill" style="height:${Math.round(x.v/max*100)}%"></div><span class="lab">${x.m}</span></div>`).join('')
    : `<div class="empty" style="width:100%;align-self:center">Aucune intervention enregistrée — le graphique se remplira automatiquement.</div>`;
  const types={}; db.interventions.forEach(i=>{ types[i.type]=(types[i.type]||0)+1; });
  const colors={'Préventive':'#16a34a','Curative':'#e11d26','Audit':'#2563eb'};
  const tot=db.interventions.length||1;
  const entries=Object.keys(types).length?Object.entries(types):[['—',0]];
  $('#bilan-type').innerHTML = db.interventions.length
    ? entries.map(([t,v])=>`<div class="lrow"><span class="sw" style="background:${colors[t]||'#e8a90c'}"></span>
        <span>${esc(t)}</span><span class="bar2"><i style="width:${Math.round(v/tot*100)}%;background:${colors[t]||'#e8a90c'}"></i></span>
        <b>${Math.round(v/tot*100)}%</b></div>`).join('')
    : `<div class="empty">Aucune donnée pour l'instant.</div>`;

  // indicateurs bas de page, calculés sur les vraies données
  const done = db.interventions.filter(i=>i.statut==='terminee').length;
  $('#b-int').textContent    = db.interventions.length;
  $('#b-res').textContent    = db.interventions.length ? Math.round(done/db.interventions.length*100)+'%' : '—';
  $('#b-usines').textContent = new Set(db.interventions.map(i=>i.usine).filter(Boolean)).size;
  $('#b-devis').textContent  = db.devis.filter(d=>d.statut==='accepte').length;
}

/* ---------- suivi de l'effectif : état + prochaine tâche ---------- */
let equipe = [];
const ORDRE_PRIO = { haute:0, moyenne:1, basse:2 };

// « en service » = au moins une intervention en cours
function enService(nom){ return db.interventions.some(i => i.tech===nom && i.statut==='en_cours'); }
// prochaine tâche à faire, la plus prioritaire d'abord
function prochaineTache(nom){
  return db.taches.filter(t => t.tech===nom && !t.done)
    .sort((a,b)=>(ORDRE_PRIO[a.prio]??3)-(ORDRE_PRIO[b.prio]??3))[0] || null;
}
const terrain = () => equipe.filter(p => p.role === 'technicien' || p.role === 'responsable');

// toutes les données d'un technicien (nom)
function donneesTech(nom){
  const ints = db.interventions.filter(i=>i.tech===nom);
  const tach = db.taches.filter(t=>t.tech===nom);
  const rdv  = db.rdv.filter(r=>r.tech===nom).sort((a,b)=>(a.date||'').localeCompare(b.date||''));
  return { ints, tach, rdv,
    encours:  ints.filter(i=>i.statut==='en_cours').length,
    planif:   ints.filter(i=>i.statut==='planifiee').length,
    fini:     ints.filter(i=>i.statut==='terminee').length,
    tachesAf: tach.filter(t=>!t.done).length,
    nextT:    tach.filter(t=>!t.done).sort((a,b)=>(ORDRE_PRIO[a.prio]??3)-(ORDRE_PRIO[b.prio]??3))[0] || null,
    actif:    ints.some(i=>i.statut==='en_cours'),
  };
}

// cartes profil (cliquables -> fiche du technicien)
function renderEffectifResume(){
  const el = $('#dash-eff'); if(!el) return;
  const list = terrain();
  el.innerHTML = list.length ? list.map(p=>{
    const actif = enService(p.nom), t = prochaineTache(p.nom);
    return `<div class="tech-card" data-tech="${esc(p.nom)}">
      <div class="tech-head">
        <span class="tech-av">${esc(initials(p.nom))}</span>
        <div><div class="tech-name">${esc(p.nom)}</div>
          <div class="tech-role">${roleLabel[p.role]||p.role}</div></div>
        <span class="tech-etat ${actif?'on':'off'}">${actif?'En service':'Disponible'}</span>
      </div>
      <div class="tech-next">
        <span class="lbl">Prochaine tâche</span>
        ${t ? `<b>${esc(t.t)}</b>` : '<i>Aucune tâche en attente</i>'}
      </div>
    </div>`;
  }).join('') : `<div class="empty" style="grid-column:1/-1">Aucun membre d'équipe enregistré.</div>`;
}

// carte « Mon profil » du technicien connecté (sur son propre tableau de bord)
function renderProfil(){
  const el = $('#profil-body'); if(!el || !session) return;
  const d = donneesTech(session.name);
  el.innerHTML = `<div class="profil">
    <div class="profil-id">
      <span class="tech-av" style="width:56px;height:56px;font-size:19px">${esc(initials(session.name))}</span>
      <div><div class="tech-name" style="font-size:18px">${esc(session.name)}</div>
        <div class="tech-role">${roleLabel[session.role]||session.role} · 🔑 ${esc(session.email||'')}</div></div>
      <span class="tech-etat ${d.actif?'on':'off'}" style="margin-left:auto">${d.actif?'En service':'Disponible'}</span>
    </div>
    <div class="tech-stats" style="max-width:560px">
      <div class="tstat a"><b>${d.encours}</b><span>En cours</span></div>
      <div class="tstat b"><b>${d.tachesAf}</b><span>Tâches à faire</span></div>
      <div class="tstat c"><b>${d.fini}</b><span>Terminées</span></div>
    </div>
    <div class="profil-taches">
      <span class="lbl">Mes tâches affectées${d.tachesAf?` — ${d.tachesAf} à faire`:''}</span>
      ${d.tach.length ? d.tach.map(t=>{ const [c,l]=prioTache[t.prio]||['grey','—'];
        return `<div class="task ${t.done?'done':''}"><input type="checkbox" data-task="${t.id}" ${t.done?'checked':''}>
          <span class="tk-body"><span class="tk-t">${esc(t.t)}</span>${t.usine?`<span class="tk-d">${esc(t.usine)}</span>`:''}</span>
          <span class="tag ${c}">${l}</span></div>`;
      }).join('') : '<div class="empty" style="padding:18px">Aucune tâche ne vous est affectée pour le moment.</div>'}
    </div>
  </div>`;
}

// fiche détaillée d'un technicien (ouverte par le responsable au clic)
let techSel = null;
function renderTechFiche(){
  if(!techSel){ go('dashboard'); return; }
  const d = donneesTech(techSel);
  const c = equipe.find(p=>p.nom===techSel) || {};
  $('#pt').textContent = techSel;
  $('#ps').textContent = c.email ? 'Identifiant : ' + c.email : 'Fiche technicien';
  $('#tf-stats').innerHTML = `
    <div class="kpi a"><div class="ic">🧰</div><b>${d.encours}</b><span>En cours</span></div>
    <div class="kpi b"><div class="ic">📅</div><b>${d.planif}</b><span>Planifiées</span></div>
    <div class="kpi c"><div class="ic">✅</div><b>${d.fini}</b><span>Terminées</span></div>
    <div class="kpi d"><div class="ic">✔️</div><b>${d.tachesAf}</b><span>Tâches à faire</span></div>`;
  $('#tf-int').innerHTML = d.ints.map(i=>{ const [k,l]=statutInt[i.statut]||['grey',i.statut];
    return `<tr><td class="s">${fmtDate(i.date)}</td><td class="m">${esc(i.machine)}</td>
      <td class="s">${esc(i.usine)}</td><td>${esc(i.type)}</td><td><span class="tag ${k}">${l}</span></td></tr>`;
  }).join('') || emptyRow(5);
  $('#tf-tach').innerHTML = d.tach.map(t=>{ const [k,l]=prioTache[t.prio]||['grey','—'];
    return `<tr><td>${t.done?'✓':'○'}</td><td class="${t.done?'s':'m'}">${esc(t.t)}</td>
      <td><span class="tag ${k}">${l}</span></td></tr>`;
  }).join('') || emptyRow(3);
  $('#tf-rdv').innerHTML = d.rdv.map(r=>{ const b=dayBox(r.date);
    return `<div class="rdv"><div class="date"><b>${b.j}</b><span>${b.m}</span></div>
      <div><div class="t">${esc(r.titre)}</div><div class="d">${esc(r.usine)}</div></div>
      <div class="time">${esc(r.heure)}</div></div>`;
  }).join('') || `<div class="empty" style="margin:10px">Aucun rendez-vous.</div>`;
}

/* ---------- fiches clients ---------- */
let clients = [];
let clientSel = null;

function donneesClient(usine){
  return {
    ints:  db.interventions.filter(i=>i.usine===usine),
    fact:  db.factures.filter(f=>f.usine===usine),
    devis: db.devis.filter(d=>d.usine===usine),
    rdv:   db.rdv.filter(r=>r.usine===usine).sort((a,b)=>(a.date||'').localeCompare(b.date||'')),
    msg:   db.messages.filter(m=>m.usine===usine),
  };
}

function renderClientsResume(){
  const el = $('#dash-clients'); if(!el) return;
  el.innerHTML = clients.length ? clients.map(c=>{
    const d = donneesClient(c.usine);
    const du = d.fact.filter(f=>f.statut!=='payee').reduce((s,f)=>s+Number(f.montant||0),0);
    const enAttente = d.msg.filter(m=>!m.lu).length;
    return `<div class="tech-card" data-client="${esc(c.usine)}">
      <div class="tech-head">
        <span class="tech-av">${esc(initials(c.usine))}</span>
        <div><div class="tech-name">${esc(c.usine)}</div>
          <div class="tech-role">${esc(c.email||'')}</div></div>
        ${enAttente?`<span class="tech-etat on">${enAttente} demande${enAttente>1?'s':''}</span>`:''}
      </div>
      <div class="tech-stats">
        <div class="tstat a"><b>${d.ints.length}</b><span>Interventions</span></div>
        <div class="tstat b"><b>${eur(du).replace(' DT','')}</b><span>À régler (DT)</span></div>
        <div class="tstat c"><b>${d.rdv.length}</b><span>RDV</span></div>
      </div>
    </div>`;
  }).join('') : `<div class="empty" style="grid-column:1/-1">Aucun client enregistré.</div>`;
}

function renderClientFiche(){
  if(!clientSel){ go('dashboard'); return; }
  const d = donneesClient(clientSel);
  const c = clients.find(x=>x.usine===clientSel) || {};
  $('#pt').textContent = clientSel;
  $('#ps').textContent = c.email ? 'Fiche client · ' + c.email : 'Fiche client';

  const total = d.fact.reduce((s,f)=>s+Number(f.montant||0),0);
  const du    = d.fact.filter(f=>f.statut!=='payee').reduce((s,f)=>s+Number(f.montant||0),0);
  $('#cf-stats').innerHTML = `
    <div class="kpi a"><div class="ic">🧰</div><b>${d.ints.length}</b><span>Interventions</span></div>
    <div class="kpi b"><div class="ic">💰</div><b>${eur(total)}</b><span>Total facturé</span></div>
    <div class="kpi d"><div class="ic">⏳</div><b>${eur(du)}</b><span>Reste à régler</span></div>
    <div class="kpi c"><div class="ic">📅</div><b>${d.rdv.length}</b><span>Rendez-vous</span></div>`;

  $('#cf-int').innerHTML = d.ints.map(i=>{ const [k,l]=statutInt[i.statut]||['grey',i.statut];
    return `<tr><td class="s">${fmtDate(i.date)}</td><td class="m">${esc(i.machine)}</td>
      <td>${esc(i.type)}</td><td>${esc(i.tech)}</td><td><span class="tag ${k}">${l}</span></td></tr>`;
  }).join('') || emptyRow(5);

  $('#cf-devis').innerHTML = d.devis.map(x=>{ const [k,l]=statutDevis[x.statut]||['grey',x.statut];
    return `<tr><td class="m">${esc(x.num)}</td><td class="s">${fmtDate(x.date)}</td>
      <td class="s">${esc(x.objet)}</td><td class="m">${Number(x.montant)?eur(x.montant):'—'}</td>
      <td><span class="tag ${k}">${l}</span></td></tr>`;
  }).join('') || emptyRow(5);

  $('#cf-fact').innerHTML = d.fact.map(f=>{ const [k,l]=statutFac[f.statut]||['grey',f.statut];
    return `<tr><td class="m">${esc(f.num)}</td><td class="s">${fmtDate(f.date)}</td>
      <td class="m">${eur(f.montant)}</td><td><span class="tag ${k}">${l}</span></td></tr>`;
  }).join('') || emptyRow(4);

  $('#cf-rdv').innerHTML = d.rdv.map(r=>{ const b=dayBox(r.date);
    return `<div class="rdv"><div class="date"><b>${b.j}</b><span>${b.m}</span></div>
      <div><div class="t">${esc(r.titre)}</div><div class="d">Technicien : ${esc(r.tech)}</div></div>
      <div class="time">${esc(r.heure)}</div></div>`;
  }).join('') || `<div class="empty" style="margin:10px">Aucun rendez-vous.</div>`;
}

/* ---------- routeur de vues ---------- */
const views = {
  dashboard:{ title:'Tableau de bord', sub:"Vue d'ensemble de l'activité", render:renderDashboard },
  interventions:{ title:'Historique des interventions', sub:'Toutes les interventions réalisées et en cours', render:renderInterventions },
  messages:{ title:'Demandes reçues', sub:'Messages envoyés depuis le site public', render:renderMessages },
  devis:{ title:'Devis', sub:'Suivi des devis et de leur statut', render:renderDevis },
  taches:{ title:'Tâches', sub:'Vos tâches et suivis à réaliser', render:renderTaches },
  clientfiche:{ title:'Fiche client', sub:'', render:renderClientFiche },
  techfiche:{ title:'Fiche technicien', sub:'', render:renderTechFiche },
  factures:{ title:'Factures', sub:'Suivi de la facturation par usine', render:renderFactures },
  rdv:{ title:'Rendez-vous', sub:'Prochains rendez-vous planifiés', render:renderRdv },
  planning:{ title:'Planning', sub:'Agenda des techniciens', render:renderPlanning },
  bilan:{ title:'Bilan', sub:'Statistiques et performance', render:renderBilan },
};
let currentView = 'dashboard';
let hiddenViews = [];
function go(name){
  if(hiddenViews.includes(name)) name='dashboard';
  const v=views[name]; if(!v) return;
  currentView=name;
  document.querySelectorAll('.view').forEach(el=>el.classList.toggle('on', el.id==='v-'+name));
  document.querySelectorAll('.side a.item').forEach(a=>a.classList.toggle('active', a.dataset.go===name));
  $('#pt').textContent=v.title; $('#ps').textContent=v.sub;
  const back=$('#back-dash'); if(back) back.hidden=(name==='dashboard');
  v.render();
  $('#side').classList.remove('open');
}
function rerenderCurrent(){ views[currentView].render(); updateTaskBadge(); updateMsgBadge(); refreshPanels(); }

/* ---------- CRUD via modale ---------- */
const SCHEMAS = {
  interventions:{ title:'intervention', fields:[
    {k:'date',label:'Date',type:'date',req:true},
    {k:'usine',label:'Usine',type:'select',opts:usinesList},
    {k:'machine',label:'Machine',type:'text',req:true},
    {k:'type',label:'Type',type:'select',opts:['Préventive','Curative','Audit']},
    {k:'tech',label:'Technicien',type:'select',opts:techsList},
    {k:'statut',label:'Statut',type:'select',opts:[['planifiee','Planifiée'],['en_cours','En cours'],['terminee','Terminée']]},
  ]},
  factures:{ title:'facture', fields:[
    {k:'num',label:'N° facture (auto si vide)',type:'text'},
    {k:'usine',label:'Usine',type:'select',opts:usinesList},
    {k:'date',label:'Date',type:'date',req:true},
    {k:'montant',label:'Montant total (DT)',type:'number',req:true},
    {k:'statut',label:'Statut du paiement',type:'select',opts:[['attente','En attente (rien réglé)'],['partielle','Partiellement payée'],['payee','Totalement payée'],['retard','En retard']]},
    {k:'paye',label:'Montant déjà réglé (DT) — si partiel',type:'number'},
    {k:'methode',label:'Méthode de paiement',type:'select',opts:[['','—'],['especes','Espèces'],['cheque','Chèque'],['virement','Virement'],['carte','Carte bancaire'],['traite','Traite']]},
  ]},
  rdv:{ title:'rendez-vous', fields:[
    {k:'titre',label:'Objet',type:'text',req:true},
    {k:'usine',label:'Usine',type:'select',opts:usinesList},
    {k:'date',label:'Date',type:'date',req:true},
    {k:'heure',label:'Heure',type:'time'},
    {k:'tech',label:'Technicien',type:'select',opts:techsList},
    {k:'detail',label:'Détails / consignes',type:'textarea'},
  ]},
  devis:{ title:'devis', fields:[
    {k:'num',label:'N° devis (auto si vide)',type:'text'},
    {k:'client',label:'Client',type:'text',req:true},
    {k:'usine',label:'Usine (si client existant)',type:'select',opts:()=>['',...usinesList()]},
    {k:'date',label:'Date',type:'date',req:true},
    {k:'objet',label:'Objet',type:'text'},
    {k:'montant',label:'Montant (DT)',type:'number'},
    {k:'statut',label:'Statut',type:'select',opts:[['nouveau','Nouveau'],['envoye','Envoyé'],['accepte','Accepté'],['refuse','Refusé']]},
  ]},
  taches:{ title:'tâche', fields:[
    {k:'t',label:'Tâche',type:'text',req:true},
    {k:'tech',label:'Affectée à',type:'select',opts:()=>['',...techsList()]},
    {k:'usine',label:'Usine (optionnel)',type:'select',opts:()=>['',...usinesList()]},
    {k:'prio',label:'Priorité',type:'select',opts:[['haute','Haute'],['moyenne','Moyenne'],['basse','Basse']]},
    {k:'detail',label:'Détails / consignes',type:'textarea'},
  ]},
};
let editing = { entity:null, id:null };

// listes dynamiques : elles suivent les comptes réellement créés
function usinesList(){ return clients.length ? clients.map(c=>c.usine) : USINES; }
function techsList(){
  const t = equipe.filter(p=>p.role==='technicien'||p.role==='responsable').map(p=>p.nom);
  return t.length ? t : TECHS;
}

function fieldHTML(f, val){
  val = val==null ? '' : val;
  if(f.type==='select'){
    const source = typeof f.opts === 'function' ? f.opts() : f.opts;
    const opts=source.map(o=>{ const [v,l]=Array.isArray(o)?o:[o,o||'—'];
      return `<option value="${esc(v)}" ${String(v)===String(val)?'selected':''}>${esc(l)}</option>`; }).join('');
    return `<label>${f.label}</label><select name="${f.k}">${opts}</select>`;
  }
  if(f.type==='textarea'){
    return `<label>${f.label}</label><textarea name="${f.k}" rows="3" ${f.req?'required':''}>${esc(val)}</textarea>`;
  }
  const type = f.type==='number'?'number':f.type==='date'?'date':f.type==='time'?'time':'text';
  return `<label>${f.label}</label><input name="${f.k}" type="${type}" value="${esc(val)}" ${f.req?'required':''}>`;
}
function openForm(entity, id){
  const schema=SCHEMAS[entity]; if(!schema) return;
  editing={entity,id:id||null};
  const item = id ? db[entity].find(x=>x.id===id)||{} : {};
  // un technicien ne peut créer une intervention qu'à son propre nom
  if(session && session.role === 'technicien' && entity === 'interventions') item.tech = session.name;
  $('#modal-title').textContent = (id?'Modifier — ':'Nouvelle ')+schema.title;
  $('#modal-fields').innerHTML = schema.fields.map(f=>fieldHTML(f,item[f.k])).join('');
  if(session && session.role === 'technicien' && entity === 'interventions'){
    const sel = $('#modal-fields select[name="tech"]');
    if(sel){ sel.disabled = true; sel.title = "Affectée automatiquement à vous"; }
  }
  $('#modal-del').hidden = !id;
  $('#modal-action').hidden = true;
  $('#modal-save').hidden = false;
  $('#modal').hidden = false;
}
function closeForm(){ $('#modal').hidden=true; editing={entity:null,id:null}; $('#modal-action').hidden=true; $('#modal-save').hidden=false; }

/* accepter une demande et l'affecter -> crée une tâche pour le technicien */
function openAffecterDemande(id){
  const m = db.messages.find(x=>x.id===id); if(!m) return;
  editing = { entity:'__affecte', id };
  $('#modal-title').textContent = 'Affecter la demande à un technicien';
  $('#modal-fields').innerHTML =
    `<label>Demande</label><div class="ro-val">${esc(m.sujet)} — ${esc(m.nom)}${m.usine?' ('+esc(m.usine)+')':''}</div>` +
    fieldHTML({k:'tech', label:'Technicien', type:'select', opts:techsList}, m.affecteA||'') +
    fieldHTML({k:'prio', label:'Priorité', type:'select', opts:[['haute','Haute'],['moyenne','Moyenne'],['basse','Basse']]}, m.priorite||'moyenne') +
    `<p class="aide" style="margin-top:12px">La demande devient une <b>tâche à faire</b> pour ce technicien. Il pourra la passer « en cours » puis « terminée ».</p>`;
  $('#modal-del').hidden = true;
  $('#modal-action').hidden = true;
  $('#modal-save').hidden = false;
  $('#modal-save').textContent = 'Affecter';
  $('#modal').hidden = false;
}

/* affecter une tâche à un technicien précis (depuis sa fiche) */
function openTacheAffect(nom){
  openForm('taches');
  const sel = $('#modal-fields select[name="tech"]');
  if(sel) sel.value = nom;                 // pré-affecté (laissé modifiable)
  $('#modal-title').textContent = 'Affecter une tâche à ' + nom;
}

/* détail d'un rendez-vous (lecture seule) */
function openRdvDetail(id){
  const r = db.rdv.find(x=>x.id===id); if(!r) return;
  editing = { entity:'__rdvview', id };
  const ro = (lab,val) => `<label>${lab}</label><div class="ro-val">${val}</div>`;
  $('#modal-title').textContent = 'Détail du rendez-vous';
  $('#modal-fields').innerHTML =
    ro('Objet', esc(r.titre)) +
    ro('Date', fmtDate(r.date) + (r.heure ? ' à ' + esc(r.heure) : '')) +
    ro('Usine', r.usine ? esc(r.usine) : '—') +
    ro('Technicien', r.tech ? esc(r.tech) : '—') +
    ro('Détails / consignes', r.detail ? esc(r.detail).replace(/\n/g,'<br>') : '<i style="color:var(--faint)">Aucune consigne</i>');
  $('#modal-del').hidden = true;
  $('#modal-action').hidden = true;
  $('#modal-save').hidden = true;                 // lecture seule
  $('#modal').hidden = false;
}

/* détail d'une tâche (lecture seule) */
function openTacheDetail(id){
  const t = db.taches.find(x=>x.id===id); if(!t) return;
  editing = { entity:'__tacheview', id };
  const [c,l] = prioTache[t.prio] || ['grey','—'];
  const ro = (lab,val) => `<label>${lab}</label><div class="ro-val">${val}</div>`;
  $('#modal-title').textContent = 'Détail de la tâche';
  $('#modal-fields').innerHTML =
    ro('Tâche', esc(t.t)) +
    ro('Priorité', `<span class="tag ${c}">${l}</span>`) +
    ro('Usine concernée', t.usine ? esc(t.usine) : '—') +
    ro('Affectée à', t.tech ? esc(t.tech) : 'Non affectée') +
    ro('Consignes', t.detail ? esc(t.detail).replace(/\n/g,'<br>') : '<i style="color:var(--faint)">Aucune consigne</i>');
  const cur = etatDe(t);
  // le technicien affecté (ou le responsable) choisit l'état
  const peut = session && (session.role !== 'technicien' || t.tech === session.name);
  if(peut){
    $('#modal-fields').innerHTML += `<label>État de la tâche</label>
      <div class="etat-btns">
        <button type="button" class="etat-b ${cur==='afaire'?'on':''}" data-etat="afaire">À faire</button>
        <button type="button" class="etat-b warn ${cur==='encours'?'on':''}" data-etat="encours">En cours</button>
        <button type="button" class="etat-b ok ${cur==='terminee'?'on':''}" data-etat="terminee">Terminée</button>
      </div>
      ${t.converti?'<p class="aide" style="margin-top:10px">✅ Une intervention a déjà été enregistrée pour cette tâche.</p>'
        :'<p class="aide" style="margin-top:10px">⚠️ Passer à <b>Terminée</b> enregistre automatiquement une intervention à votre nom.</p>'}`;
  } else {
    const [c,l]=etatTache[cur]||['grey','—'];
    $('#modal-fields').innerHTML += `<label>État</label><div class="ro-val"><span class="tag ${c}">${l}</span></div>`;
  }
  $('#modal-del').hidden = true;
  $('#modal-action').hidden = true;
  $('#modal-save').hidden = true;
  $('#modal').hidden = false;
}

/* créer un compte client ou technicien */
function openUtilisateur(role){
  editing = { entity:'__utilisateur', id:role };
  const client = role === 'client';
  $('#modal-title').textContent = client ? 'Nouveau client' : 'Nouveau technicien';
  $('#modal-fields').innerHTML =
    fieldHTML({k:'nom', label: client ? "Nom de l'usine (identifie le client partout)" : 'Nom complet', type:'text', req:true}) +
    fieldHTML({k:'email', label:'Email de connexion', type:'text', req:true}) +
    fieldHTML({k:'motdepasse', label:'Mot de passe (4 caractères minimum)', type:'text', req:true}) +
    `<p class="aide" style="margin-top:16px">${client
      ? "Ce nom servira de référence dans les interventions, devis et factures. Le client ne verra que les données de son usine."
      : "Le technicien ne verra que les interventions, tâches et rendez-vous qui lui sont affectés."}</p>`;
  $('#modal-del').hidden = true;
  $('#modal').hidden = false;
}

/* répondre à une demande client en proposant une disponibilité */
function openReponse(id){
  const m = db.messages.find(x=>x.id===id); if(!m) return;
  editing = { entity:'__reponse', id };
  const r = m.reponse || {};
  $('#modal-title').textContent = 'Répondre à ' + m.nom;
  $('#modal-fields').innerHTML =
    fieldHTML({k:'date',  label:'Date proposée', type:'date', req:true}, r.date) +
    fieldHTML({k:'heure', label:'Heure',         type:'time'}, r.heure || '09:00') +
    fieldHTML({k:'tech',  label:'Technicien',    type:'select', opts:techsList}, r.tech) +
    fieldHTML({k:'texte', label:'Message au client', type:'text'},
              r.texte || 'Nous vous proposons ce créneau pour intervenir.');
  $('#modal-del').hidden = true;
  $('#modal').hidden = false;
}
function nextFactureNum(){ let max=53; db.factures.forEach(f=>{ const n=parseInt((f.num||'').split('-').pop(),10); if(!isNaN(n)&&n>max)max=n; }); return 'F-2026-'+String(max+1).padStart(3,'0'); }
async function saveForm(e){
  e.preventDefault();
  const {entity,id}=editing; const data={};
  new FormData($('#modal-form')).forEach((v,k)=> data[k]=v);

  // le technicien n'écrit pas la base entière : il passe par une action dédiée
  if(session && session.role === 'technicien' && entity === 'interventions'){
    try{
      await API.intervention(Object.assign({ id: id || undefined }, data));
      db = await API.charger();
      COLLECTIONS.forEach(k => { if(!Array.isArray(db[k])) db[k] = []; });
    }catch(err){ alert((err.data && err.data.erreur) || "Enregistrement impossible."); }
    closeForm(); rerenderCurrent(); return;
  }

  // accepter + affecter une demande -> tâche
  if(entity === '__affecte'){
    try{
      await API.demandeAffecter(id, data.tech, data.prio);
      db = await API.charger();
      COLLECTIONS.forEach(k => { if(!Array.isArray(db[k])) db[k] = []; });
      $('#modal-save').textContent = 'Enregistrer';
      closeForm(); rerenderCurrent();
      toast('Demande affectée — une tâche a été créée pour ' + data.tech);
    }catch(err){ alert((err.data && err.data.erreur) || "Affectation impossible."); }
    return;
  }

  // création d'un compte utilisateur
  if(entity === '__utilisateur'){
    try{
      await API.creerUtilisateur({ nom:data.nom, email:data.email, motdepasse:data.motdepasse, role:id });
      equipe  = await API.equipe();
      clients = await API.clients();
      closeForm(); rerenderCurrent();
      alert((id === 'client' ? 'Client' : 'Technicien') + ' « ' + data.nom + ' » créé.\nIl peut se connecter avec : ' + data.email);
    }catch(err){ alert((err.data && err.data.erreur) || "Création impossible."); }
    return;
  }

  // réponse à une demande client (pas une collection classique)
  if(entity === '__reponse'){
    const m = db.messages.find(x=>x.id===id);
    if(m){
      m.reponse = { date:data.date, heure:data.heure, tech:data.tech, texte:data.texte, par:session.name };
      m.lu = true;
      if(m.statut !== 'planifie') m.statut = 'repondu';
    }
    saveDB(); closeForm(); rerenderCurrent(); return;
  }

  if(id){ Object.assign(db[entity].find(x=>x.id===id), data); }
  else {
    data.id=uid();
    if(entity==='factures' && !data.num) data.num=nextFactureNum();
    if(entity==='taches') data.done=false;
    db[entity].unshift(data);
    // facture rédigée depuis une intervention -> on marque l'intervention comme facturée
    if(entity==='factures' && factureDepuisInt){
      const it = db.interventions.find(x=>x.id===factureDepuisInt);
      if(it){ it.facturee = true; it.factureNum = data.num; }
      factureDepuisInt = null;
    }
  }
  saveDB(); closeForm(); rerenderCurrent();
}
function deleteItem(entity,id){
  if(!confirm('Supprimer cet élément ?')) return;
  db[entity]=db[entity].filter(x=>x.id!==id); saveDB(); rerenderCurrent();
}

/* ---------- panneaux notifications / messagerie (données réelles) ---------- */
let pops=[];
function closePops(){ pops.forEach(p=>p.panel.hidden=true); }

function renderMailPanel(){
  const list = db.messages.slice(0,6);
  const nb = db.messages.filter(m=>!m.lu).length;
  const c=$('#mail-count'); if(c){ c.textContent = nb ? nb+' non lu'+(nb>1?'s':'') : 'À jour'; c.classList.toggle('none', !nb); }
  const mailBtn=$('#mail'); if(mailBtn) mailBtn.classList.toggle('read', !nb);
  const el=$('#mail-list'); if(!el) return;
  el.innerHTML = list.length ? list.map(m=>`
    <a class="np-item ${m.lu?'':'unread'}" data-go="messages">
      <span class="np-av" style="background:${m.type==='intervention'?'var(--red)':m.type==='devis'?'#2563eb':'#16a34a'}">${esc(initials(m.nom))}</span>
      <div><div class="np-t">${esc(m.nom)} — ${esc(m.sujet)}</div><div class="np-d">${esc(m.message.slice(0,60))}…</div></div>
      <span class="np-time">${fmtDate(m.date)}</span></a>`).join('')
    : `<div class="empty" style="margin:14px">Aucune demande reçue.</div>`;
}

function renderNotifPanel(){
  const n = [];
  db.messages.filter(m=>!m.lu).slice(0,3).forEach(m=>n.push({ic:'red',emo:'📩',t:'Nouvelle demande',d:`${m.nom} — ${m.sujet}`,go:'messages'}));
  db.devis.filter(d=>d.statut==='nouveau').slice(0,2).forEach(d=>n.push({ic:'blue',emo:'📄',t:'Devis à traiter',d:`${d.num} — ${d.client}`,go:'devis'}));
  aFacturer().slice(0,3).forEach(i=>n.push({ic:'red',emo:'🧾',t:'Intervention à facturer',d:`${i.machine} — ${i.usine}`,go:'factures'}));
  db.factures.filter(f=>f.statut==='retard').slice(0,2).forEach(f=>n.push({ic:'warn',emo:'🧾',t:'Facture en retard',d:`${f.num} — ${f.usine}`,go:'factures'}));
  const next = db.rdv.slice().sort((a,b)=>a.date.localeCompare(b.date))[0];
  if(next) n.push({ic:'blue',emo:'📅',t:'Prochain rendez-vous',d:`${fmtDate(next.date)} ${next.heure} — ${next.titre}`,go:'rdv'});

  const c=$('#np-count'); if(c){ c.textContent = n.length ? n.length+' à voir' : 'À jour'; c.classList.toggle('none', !n.length); }
  const bell=$('#bell'); if(bell) bell.classList.toggle('read', !n.length);
  const el=$('#notif-list'); if(!el) return;
  el.innerHTML = n.length ? n.map(x=>`
    <a class="np-item" data-go="${x.go}"><span class="np-ic ${x.ic}">${x.emo}</span>
      <div><div class="np-t">${x.t}</div><div class="np-d">${esc(x.d)}</div></div></a>`).join('')
    : `<div class="empty" style="margin:14px">Rien à signaler.</div>`;
}
function refreshPanels(){ renderMailPanel(); renderNotifPanel(); }

/* ---------- initialisation (après contrôle de session) ---------- */
let session=null;

function initApp(){
  // utilisateur + rôle
  $('#u-name').textContent = session.name;
  $('#u-role').textContent = roleLabel[session.role]||session.role;
  $('#u-av').textContent   = initials(session.name);
  hiddenViews = HIDDEN[session.role]||[];
  hiddenViews.forEach(v=>{ const a=document.querySelector(`.side a.item[data-go="${v}"]`); if(a) a.style.display='none'; });
  // le technicien ne voit aucune information financière, y compris sur le tableau de bord
  if(session.role === 'technicien'){
    document.querySelectorAll('.kpi[data-go="factures"]').forEach(k=>k.style.display='none');
    // il peut créer une intervention, mais ni devis ni facture
    document.querySelectorAll('[data-new="devis"],[data-new="factures"],[data-new="rdv"]')
      .forEach(b=>b.style.display='none');
    // ni voir l'effectif ni les fiches clients sur le tableau de bord
    ['#panel-eff','#panel-clients'].forEach(s=>{ const p=$(s); if(p) p.style.display='none'; });
    // en revanche il voit SON profil
    const pr=$('#panel-profil'); if(pr) pr.hidden=false;
    const aide=$('#int-aide'); if(aide) aide.hidden=false;
    // plus de rendez-vous pour le technicien : il travaille par tâches
    const prd=$('#panel-dashrdv'); if(prd) prd.style.display='none';
  }
  if(session.role === 'responsable'){
    // il consulte les interventions via les comptes techniciens : pas de liste globale
    const pi=$('#panel-dashint'); if(pi) pi.style.display='none';
  }
  $('#logout').addEventListener('click', async e=>{ e.preventDefault(); await API.logout(); location.replace('connexion.html'); });

  // panneaux déroulants
  pops = [ {btn:$('#bell'),panel:$('#notif-panel')}, {btn:$('#mail'),panel:$('#mail-panel')} ].filter(p=>p.btn&&p.panel);
  pops.forEach(p=> p.btn.addEventListener('click', e=>{ e.stopPropagation(); const open=p.panel.hidden; closePops(); p.panel.hidden=!open; }));
  const npRead=$('#np-read'); if(npRead) npRead.addEventListener('click', e=>{ e.stopPropagation();
    db.messages.forEach(m=>m.lu=true); saveDB(); refreshPanels();
    if(currentView==='messages') renderMessages(); updateMsgBadge(); });

  // délégation des clics
  document.addEventListener('click', e=>{
    const nw=e.target.closest('[data-new]'); if(nw){ openForm(nw.dataset.new); return; }
    const ed=e.target.closest('[data-edit]'); if(ed){ const [a,b]=ed.dataset.edit.split(':'); openForm(a,b); return; }
    const dl=e.target.closest('[data-del]'); if(dl){ const [a,b]=dl.dataset.del.split(':'); deleteItem(a,b); return; }
    const ff=e.target.closest('[data-facfichier]'); if(ff){ importerFactureFichier(ff.dataset.facfichier); return; }
    const fi=e.target.closest('[data-facturer]'); if(fi){ ouvrirFactureDepuisIntervention(fi.dataset.facturer); return; }
    const af=e.target.closest('[data-affecter]'); if(af){ openAffecterDemande(af.dataset.affecter); return; }
    if(e.target.id==='tf-affecter'){ if(techSel) openTacheAffect(techSel); return; }
    const et=e.target.closest('[data-etat]'); if(et){ const id=editing.id; closeForm(); if(id) setTacheEtat(id, et.dataset.etat); return; }
    const nu=e.target.closest('[data-newuser]'); if(nu){ openUtilisateur(nu.dataset.newuser); return; }
    const tk=e.target.closest('[data-tech]'); if(tk){ techSel=tk.dataset.tech; go('techfiche'); return; }
    // clic sur le corps d'une tâche (pas la case à cocher) -> détail
    const tache=e.target.closest('.task');
    if(tache && !e.target.closest('input[data-task]') && !e.target.closest('[data-del]')){
      const cb=tache.querySelector('input[data-task]'); if(cb){ openTacheDetail(cb.dataset.task); return; }
    }
    // clic sur un rendez-vous (hors boutons éditer/supprimer) -> détail
    const rd=e.target.closest('[data-rdv]');
    if(rd && !e.target.closest('[data-edit]') && !e.target.closest('[data-del]')){ openRdvDetail(rd.dataset.rdv); return; }
    const cl=e.target.closest('[data-client]'); if(cl){ clientSel=cl.dataset.client; go('clientfiche'); return; }
    const ra=e.target.closest('[data-rapport]'); if(ra){ importerRapport(ra.dataset.rapport); return; }
    const rp=e.target.closest('[data-rep]'); if(rp){ openReponse(rp.dataset.rep); return; }
    const ml=e.target.closest('[data-msglu]'); if(ml){ marquerLu(ml.dataset.msglu); return; }
    const md=e.target.closest('[data-msgdevis]'); if(md){ devisDepuisMessage(md.dataset.msgdevis); return; }
    const tf2=e.target.closest('[data-tofac]'); if(tf2){ devisVersFacture(tf2.dataset.tofac); return; }
    const tf=e.target.closest('[data-tfilter]'); if(tf){ tacheFilter=tf.dataset.tfilter;
      document.querySelectorAll('[data-tfilter]').forEach(c=>c.classList.toggle('on',c===tf)); renderTaches(); return; }
    if(e.target.id==='task-add'){ const i=$('#task-input'); const v=i.value.trim(); if(v){ addTache(v); i.value=''; } return; }
    const it=e.target.closest('[data-go]'); if(it){ go(it.dataset.go); closePops(); return; }
    if(!e.target.closest('.notif-wrap')) closePops();
  });
  document.addEventListener('change', e=>{ const cb=e.target.closest('input[data-task]'); if(cb) setTacheEtat(cb.dataset.task, cb.checked?'terminee':'afaire'); });
  document.addEventListener('keydown', e=>{
    if(e.key==='Enter' && e.target.id==='task-input'){ const v=e.target.value.trim(); if(v){ addTache(v); e.target.value=''; } }
    if(e.key==='Escape') closeForm();
  });
  $('#burger').addEventListener('click', ()=> $('#side').classList.toggle('open'));

  // modale
  $('#modal-form').addEventListener('submit', saveForm);
  $('#modal-cancel').addEventListener('click', closeForm);
  $('#modal-close').addEventListener('click', closeForm);
  $('#modal-del').addEventListener('click', ()=>{ if(editing.id){ deleteItem(editing.entity, editing.id); closeForm(); } });
  $('#modal').addEventListener('click', e=>{ if(e.target.id==='modal') closeForm(); });

  updateTaskBadge(); updateMsgBadge(); renderDevis(); refreshPanels();
  go('dashboard');
}

/* démarrage : on demande la session au serveur, puis les données réelles */
(async function demarrer(){
  session = await API.session();
  if(!session) return location.replace('connexion.html');
  session.name = session.name || session.nom;                       // le serveur renvoie « nom »
  if(session.role === 'client') return location.replace('client.html');
  try { db = await API.charger(); } catch(e){ return location.replace('connexion.html'); }
  COLLECTIONS.forEach(k => { if(!Array.isArray(db[k])) db[k] = []; });
  equipe = await API.equipe();
  if(!equipe.length) equipe = TECHS.map(n => ({ nom:n, role:'technicien' }));   // repli hors ligne
  clients = await API.clients();
  if(!clients.length) clients = USINES.map(u => ({ usine:u, nom:u }));
  initApp();
})();
