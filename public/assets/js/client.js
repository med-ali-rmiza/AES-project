/* =========================================================
   Espace client — lecture seule, limité à l'usine du compte
   Lit la même base que l'espace entreprise (maintlink-db-v1)
   mais ne montre QUE les données de l'usine connectée.
   ========================================================= */
'use strict';

const DB_KEY = 'maintlink-db-v1';
const SESSION_KEY = 'maintlink-session';

const statutInt = { en_cours:['warn','En cours'], terminee:['ok','Terminée'], planifiee:['blue','Planifiée'] };
const statutFac = { payee:['ok','Payée'], partielle:['blue','Partielle'], attente:['warn','En attente'], retard:['danger','En retard'] };
const methodePay = { '':'—', especes:'Espèces', cheque:'Chèque', virement:'Virement', carte:'Carte bancaire', traite:'Traite' };
function resteFacture(f){ return f.statut==='payee' ? 0 : Math.max(0, Number(f.montant||0) - Number(f.paye||0)); }
const MOIS = ['JAN','FÉV','MAR','AVR','MAI','JUIN','JUIL','AOÛ','SEP','OCT','NOV','DÉC'];

const $ = s => document.querySelector(s);
const esc = s => (s==null?'':String(s)).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const eur = n => Number(n||0).toLocaleString('fr-FR') + ' DT';
const initials = n => (n||'').split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase();
function fmtDate(d){ if(!d) return ''; if(d.includes('/')) return d; const [y,m,dd]=d.split('-'); return `${dd}/${m}/${y}`; }
function dayBox(iso){ const p=(iso||'').split('-'); return { j:p[2]||'--', m:MOIS[(+p[1]||1)-1]||'' }; }
function emptyRow(cols,msg){ return `<tr><td colspan="${cols}" style="text-align:center;padding:26px;color:var(--muted)">${msg}</td></tr>`; }

/* ---------- session ---------- */
let session=null;

/* ---------- données filtrées sur l'usine du client ---------- */
const COLLECTIONS = ['interventions','factures','rdv','taches','messages','devis'];
const uid = () => 'x' + Math.floor(performance.now()).toString(36) + Math.floor(Math.random()*1e5).toString(36);
function loadAll(){
  let d={}; try{ d = JSON.parse(localStorage.getItem(DB_KEY)) || {}; }catch(e){}
  COLLECTIONS.forEach(k=>{ if(!Array.isArray(d[k])) d[k]=[]; });
  return d;
}
function saveAll(d){ try{ localStorage.setItem(DB_KEY, JSON.stringify(d)); }catch(e){} }

let db = { interventions:[], factures:[], rdv:[], devis:[], messages:[] };
let distant = false;                       // true quand les données viennent du serveur (déjà filtrées)
async function rafraichir(){
  if(distant){ db = await API.charger(); COLLECTIONS.forEach(k=>{ if(!Array.isArray(db[k])) db[k]=[]; }); }
  else loadMine();
}
function loadMine(){
  const all = loadAll();
  const u = session.usine;
  db = {
    interventions: (all.interventions||[]).filter(x=>x.usine===u),
    factures:      (all.factures||[]).filter(x=>x.usine===u),
    rdv:           (all.rdv||[]).filter(x=>x.usine===u),
    devis:         (all.devis||[]).filter(x=>x.usine===u),
    messages:      (all.messages||[]).filter(x=>x.usine===u),
  };
}

/* ---------- envoyer une demande depuis le compte client ---------- */
const LABELS = { intervention:"Demande d'intervention", devis:'Demande de devis', facture:'Demande de facture' };
const typeMsg = { intervention:['danger','Intervention'], devis:['blue','Devis'], facture:['warn','Facture'] };

async function envoyerDemande(e){
  e.preventDefault();
  const f = Object.fromEntries(new FormData($('#dem-form')));
  const detail = (f.machine ? `Machine : ${f.machine}\n` : '') + f.message;
  const sujet = LABELS[f.type] || 'Demande';

  if(distant){
    await API.demandeClient({ type:f.type, sujet, message:detail, priorite:f.priorite });
  } else {
    const all = loadAll(); const today = new Date().toISOString().slice(0,10);
    all.messages.unshift({ id:uid(), date:today, type:f.type, nom:session.name, contact:session.usine,
      usine:session.usine, sujet, message:detail, priorite:f.priorite, lu:false });
    if (f.type === 'devis'){
      let max=0; all.devis.forEach(d=>{ const n=parseInt((d.num||'').split('-').pop(),10); if(!isNaN(n)&&n>max)max=n; });
      all.devis.unshift({ id:uid(), num:'D-2026-'+String(max+1).padStart(3,'0'), date:today,
        client:session.usine, usine:session.usine, objet:detail.slice(0,120), montant:0, statut:'nouveau' });
    }
    saveAll(all);
  }
  $('#dem-form').reset();
  const ok=$('#dem-ok'); if(ok){ ok.hidden=false; setTimeout(()=>{ ok.hidden=true; }, 8000); }
  await rafraichir(); renderDemandes(); renderResume();
}

function etatDemande(m){
  if(m.statut==='planifie') return ['ok','Rendez-vous confirmé'];
  if(m.reponse)             return ['blue','Créneau proposé'];
  if(m.lu)                  return ['warn','Prise en compte'];
  return ['grey','En attente'];
}
function renderDemandes(){
  $('#dem-list').innerHTML = db.messages.length ? db.messages.map(m=>{
    const [c,l] = typeMsg[m.type] || ['grey','Demande'];
    const [ec,el] = etatDemande(m);
    return `<div class="msg ${m.reponse&&m.statut!=='planifie'?'unread':''}">
      <div class="msg-top"><span class="tag ${c}">${l}</span>
        <span class="spacer"></span>
        <span class="tag ${ec}">${el}</span>
        <span class="stamp">${fmtDate(m.date)}</span></div>
      <div class="msg-body">${esc(m.message)}</div>
      ${m.reponse ? `<div class="msg-rep">
        <b>📅 Créneau proposé : ${fmtDate(m.reponse.date)} à ${esc(m.reponse.heure)}</b>
        <div>${esc(m.reponse.texte)}</div>
        ${m.reponse.tech?`<div class="stamp">Technicien prévu : ${esc(m.reponse.tech)}</div>`:''}
        ${m.statut==='planifie'
          ? '<span class="tag ok" style="margin-top:10px;display:inline-block">✓ Vous avez accepté ce créneau</span>'
          : `<div class="msg-act" style="margin-top:12px">
               <button class="btn primary" data-accept="${m.id}">✓ Accepter ce créneau</button>
               <button class="btn" data-autre="${m.id}">Proposer un autre moment</button>
             </div>`}
      </div>` : ''}
    </div>`;
  }).join('') : `<div class="empty" style="padding:26px">Vous n'avez pas encore envoyé de demande.</div>`;
}

/* le client accepte le créneau -> le rendez-vous est créé */
async function accepterCreneau(id){
  if(distant){
    await API.accepterCreneau(id);
  } else {
    const all = loadAll();
    const m = all.messages.find(x=>x.id===id); if(!m || !m.reponse) return;
    all.rdv.unshift({ id:uid(), date:m.reponse.date, heure:m.reponse.heure, titre:m.sujet,
      usine:session.usine, tech:m.reponse.tech || 'À confirmer' });
    m.statut = 'planifie';
    saveAll(all);
  }
  await rafraichir(); renderDemandes(); renderRdv(); renderResume();
}

const statutDevis = { nouveau:['blue','En préparation'], envoye:['warn','Reçu — à valider'], accepte:['ok','Accepté'], refuse:['danger','Refusé'] };
function renderDevis(){
  $('#devis-body').innerHTML = db.devis.map(d=>{ const [c,l]=statutDevis[d.statut]||['grey',d.statut];
    return `<tr><td class="m">${esc(d.num)}</td><td class="s">${fmtDate(d.date)}</td>
      <td class="s">${esc(d.objet)}</td><td class="m">${Number(d.montant)?eur(d.montant):'—'}</td>
      <td><span class="tag ${c}">${l}</span></td></tr>`;
  }).join('') || emptyRow(5,"Aucun devis pour le moment.");
}

/* ---------- rendus ---------- */
function renderResume(){
  const ints = db.interventions;
  $('#kpi-int').textContent = ints.length;
  const done = ints.filter(i=>i.statut==='terminee').length;
  $('#kpi-done').textContent = done;
  const du = db.factures.filter(f=>f.statut!=='payee').reduce((s,f)=>s+Number(f.montant||0),0);
  $('#kpi-du').textContent = eur(du);
  const next = db.rdv.slice().sort((a,b)=>a.date.localeCompare(b.date))[0];
  $('#kpi-rdv').textContent = next ? fmtDate(next.date) : '—';

  $('#res-int').innerHTML = ints.slice(0,5).map(i=>{ const [c,l]=statutInt[i.statut]||['grey',i.statut];
    return `<tr><td class="s">${fmtDate(i.date)}</td><td class="m">${esc(i.machine)}</td>
      <td>${esc(i.type)}</td><td><span class="tag ${c}">${l}</span></td></tr>`;
  }).join('') || emptyRow(4,"Aucune intervention enregistrée pour le moment.");

  const rdvs = db.rdv.slice().sort((a,b)=>a.date.localeCompare(b.date)).slice(0,4);
  $('#res-rdv').innerHTML = rdvs.map(r=>{ const b=dayBox(r.date);
    return `<div class="rdv"><div class="date"><b>${b.j}</b><span>${b.m}</span></div>
      <div><div class="t">${esc(r.titre)}</div><div class="d">Technicien : ${esc(r.tech)}</div></div>
      <div class="time">${esc(r.heure)}</div></div>`;
  }).join('') || `<div class="empty" style="margin:10px">Aucun rendez-vous planifié.</div>`;
}

function renderInterventions(){
  $('#int-body').innerHTML = db.interventions.map(i=>{ const [c,l]=statutInt[i.statut]||['grey',i.statut];
    return `<tr><td class="s">${fmtDate(i.date)}</td><td class="m">${esc(i.machine)}</td>
      <td>${esc(i.type)}</td><td>${esc(i.tech)}</td><td><span class="tag ${c}">${l}</span></td></tr>`;
  }).join('') || emptyRow(5,"Aucune intervention dans votre historique.");
}

function renderFactures(){
  let total=0, du=0;
  $('#fac-body').innerHTML = db.factures.map(f=>{ const m=Number(f.montant||0); total+=m;
    const reste=resteFacture(f); du+=reste; const [c,l]=statutFac[f.statut]||['grey',f.statut];
    const meth = f.methode ? `<div class="s">${methodePay[f.methode]||esc(f.methode)}</div>` : '';
    return `<tr><td class="m">${esc(f.num)}</td><td class="s">${fmtDate(f.date)}</td>
      <td class="m">${eur(m)}</td>
      <td>${reste>0?`<span class="m" style="color:var(--red)">${eur(reste)}</span>`:'<span class="tag ok">Soldée</span>'}${meth}</td>
      <td><span class="tag ${c}">${l}</span></td></tr>`;
  }).join('') || emptyRow(5,"Aucune facture pour le moment.");
  $('#fac-total').textContent = eur(total);
  $('#fac-du').textContent = eur(du);
}

function renderRdv(){
  const list = db.rdv.slice().sort((a,b)=>a.date.localeCompare(b.date));
  $('#rdv-list').innerHTML = list.length ? list.map(r=>{ const b=dayBox(r.date);
    return `<div class="rdv"><div class="date"><b>${b.j}</b><span>${b.m}</span></div>
      <div><div class="t">${esc(r.titre)}</div><div class="d">Technicien : ${esc(r.tech)}</div></div>
      <div class="time">${esc(r.heure)}</div></div>`;
  }).join('') : `<div class="empty" style="padding:30px">Aucun rendez-vous planifié.</div>`;
}

/* ---------- routeur ---------- */
const views = {
  resume:{ title:'Mon espace', sub:"Vue d'ensemble de vos interventions", render:renderResume },
  demandes:{ title:'Faire une demande', sub:'Intervention, devis ou question sur une facture', render:renderDemandes },
  interventions:{ title:'Historique des interventions', sub:'Toutes les interventions réalisées sur votre site', render:renderInterventions },
  devis:{ title:'Mes devis', sub:'Devis établis pour votre site', render:renderDevis },
  factures:{ title:'Mes factures', sub:'Suivi de votre facturation', render:renderFactures },
  rdv:{ title:'Mes rendez-vous', sub:'Interventions planifiées à venir', render:renderRdv },
};
let currentView='resume';
function go(name){
  const v=views[name]; if(!v) return;
  currentView=name;
  document.querySelectorAll('.view').forEach(el=>el.classList.toggle('on', el.id==='v-'+name));
  document.querySelectorAll('.side a.item').forEach(a=>a.classList.toggle('active', a.dataset.go===name));
  $('#pt').textContent=v.title; $('#ps').textContent=v.sub;
  const back=$('#back-home'); if(back) back.hidden=(name==='resume');
  v.render();
  $('#side').classList.remove('open');
}

/* ---------- init ---------- */
function initApp(){
  $('#u-name').textContent = session.name;
  $('#u-role').textContent = 'Client';
  $('#u-av').textContent   = initials(session.name);
  $('#usine-nom').textContent = session.usine;

  $('#logout').addEventListener('click', async e=>{ e.preventDefault(); await API.logout(); location.replace('connexion.html'); });
  // les 3 boutons de demande rapide : ouvrent le formulaire déjà pré-rempli
  document.addEventListener('click', e=>{
    const ac = e.target.closest('[data-accept]');
    if(ac){ accepterCreneau(ac.dataset.accept); return; }
    const au = e.target.closest('[data-autre]');
    if(au){
      const sel=document.querySelector('#dem-form select[name="type"]');
      const txt=document.querySelector('#dem-form textarea[name="message"]');
      if(sel) sel.value='intervention';
      if(txt){ txt.value = "Le créneau proposé ne nous convient pas. Nos disponibilités : "; txt.focus(); }
      return;
    }
    const q = e.target.closest('[data-demande]');
    if(q){
      go('demandes');
      const sel = document.querySelector('#dem-form select[name="type"]');
      if(sel) sel.value = q.dataset.demande;
      const txt = document.querySelector('#dem-form textarea[name="message"]');
      if(txt) txt.focus();
      return;
    }
    const it = e.target.closest('[data-go]'); if(it) go(it.dataset.go);
  });
  $('#burger').addEventListener('click', ()=> $('#side').classList.toggle('open'));
  $('#dem-form').addEventListener('submit', envoyerDemande);

  go('resume');
}

(async function demarrer(){
  session = await API.session();
  if(!session) return location.replace('connexion.html');
  session.name = session.name || session.nom;
  if(session.role !== 'client') return location.replace('espace.html');
  distant = API.enLigne;
  await rafraichir();
  initApp();
})();
