/* =========================================================
   OBD Maintenance — serveur local (Node.js, sans dépendance)
   - sert le site (fichiers statiques)
   - expose une API + une vraie base de données (fichier JSON)
   - authentification réelle : mots de passe chiffrés + sessions
   Démarrage :  node server/server.js     (ou double-clic sur DEMARRER.bat)
   ========================================================= */
'use strict';

const http = require('http');
const fs   = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT     = process.env.PORT || 8080;
const ROOT     = path.join(__dirname, '..', 'public'); // dossier du site (pages + assets)
const DATA_DIR = path.join(__dirname, 'donnees');      // base JSON + rapports importés
const DB_FILE  = path.join(DATA_DIR, 'db.json');
const USR_FILE = path.join(DATA_DIR, 'users.json');

const USINES = ['Usine Nord — Bizerte','Sud Textile — Sfax','Agro Delta — Tunis','Métal Plus — Gabès'];

/* ---------------- utilitaires fichiers ---------------- */
function ensureDir(){ if(!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive:true }); }
function readJSON(file, fallback){
  try { return JSON.parse(fs.readFileSync(file,'utf8')); } catch(e){ return fallback; }
}
function writeJSON(file, obj){
  ensureDir();
  fs.writeFileSync(file, JSON.stringify(obj, null, 2), 'utf8');
}

/* ---------------- mots de passe ---------------- */
function hash(pwd, salt){
  return crypto.scryptSync(pwd, salt, 32).toString('hex');
}
function makeUser(email, pwd, nom, role, usine){
  const salt = crypto.randomBytes(16).toString('hex');
  return { email, salt, hash: hash(pwd, salt), nom, role, usine: usine || null };
}

/* ---------------- données initiales ---------------- */
function seedUsers(){
  return [
    makeUser('admin@obdtunisia.com', 'admin123',  'Admin OBD', 'admin'),
    makeUser('sami@obdtunisia.com',  'sami123',   'Sami K.',   'responsable'),
    makeUser('rania@obdtunisia.com', 'rania123',  'Rania H.',  'technicien'),
    makeUser('mehdi@obdtunisia.com', 'mehdi123',  'Mehdi T.',  'technicien'),
    makeUser('nord@client.com',  'client123', 'Usine Nord',  'client', USINES[0]),
    makeUser('sfax@client.com',  'client123', 'Sud Textile', 'client', USINES[1]),
    makeUser('tunis@client.com', 'client123', 'Agro Delta',  'client', USINES[2]),
    makeUser('gabes@client.com', 'client123', 'Métal Plus',  'client', USINES[3]),
  ];
}
const uid = () => 'x' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
// Base VIDE : la plateforme démarre à blanc et se remplit avec les vraies demandes.
function seedDB(){
  return { interventions:[], factures:[], rdv:[], taches:[], messages:[], devis:[] };
}

/* ---------------- état ---------------- */
ensureDir();
let users = readJSON(USR_FILE, null); if(!users){ users = seedUsers(); writeJSON(USR_FILE, users); }
let db    = readJSON(DB_FILE, null);  if(!db){    db    = seedDB();    writeJSON(DB_FILE, db); }
const COLLECTIONS = ['interventions','factures','rdv','taches','messages','devis'];
COLLECTIONS.forEach(k => { if(!Array.isArray(db[k])) db[k] = []; });

const sessions = new Map();   // sid -> {email, nom, role, usine}

/* ---------------- helpers HTTP ---------------- */
function send(res, code, body, headers={}){
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(code, Object.assign({
    'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store',
  }, headers));
  res.end(data);
}
function readBody(req){
  return new Promise(resolve => {
    let b=''; req.on('data', c => { b += c; if(b.length > 5e6) req.destroy(); });
    req.on('end', () => { try{ resolve(JSON.parse(b||'{}')); }catch(e){ resolve({}); } });
  });
}
function getSession(req){
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/(?:^|;\s*)sid=([^;]+)/);
  return m ? sessions.get(m[1]) : null;
}
// un client ne reçoit que les données de son usine
function dbPourClient(usine){
  return {
    interventions: db.interventions.filter(x=>x.usine===usine),
    factures:      db.factures.filter(x=>x.usine===usine),
    rdv:           db.rdv.filter(x=>x.usine===usine),
    devis:         db.devis.filter(x=>x.usine===usine),
    messages:      db.messages.filter(x=>x.usine===usine),
    taches:        [],
  };
}
// un technicien ne reçoit QUE ce qui lui est affecté — aucune donnée financière
function dbPourTechnicien(nom){
  return {
    interventions: db.interventions.filter(x=>x.tech===nom),
    rdv:           db.rdv.filter(x=>x.tech===nom),
    taches:        db.taches.filter(x=>x.tech===nom),
    factures:[], devis:[], messages:[],          // volontairement vides
  };
}

/* ---------------- API ---------------- */
async function api(req, res, url){
  const route = url.pathname.replace(/^\/api\//,'');
  const sess = getSession(req);

  if(route === 'login' && req.method === 'POST'){
    const { email, motdepasse } = await readBody(req);
    const u = users.find(x => x.email.toLowerCase() === String(email||'').toLowerCase());
    if(!u || hash(String(motdepasse||''), u.salt) !== u.hash)
      return send(res, 401, { erreur:'Identifiant ou mot de passe incorrect.' });
    const sid = crypto.randomBytes(24).toString('hex');
    const s = { email:u.email, nom:u.nom, role:u.role, usine:u.usine };
    sessions.set(sid, s);
    return send(res, 200, s, { 'Set-Cookie': `sid=${sid}; Path=/; HttpOnly; SameSite=Lax` });
  }

  if(route === 'logout'){
    const cookie = req.headers.cookie || '';
    const m = cookie.match(/(?:^|;\s*)sid=([^;]+)/);
    if(m) sessions.delete(m[1]);
    return send(res, 200, { ok:true }, { 'Set-Cookie':'sid=; Path=/; Max-Age=0' });
  }

  if(route === 'session') return sess ? send(res,200,sess) : send(res,401,{erreur:'Non connecté'});

  // demande envoyée depuis le site public (sans compte)
  if(route === 'demande-publique' && req.method === 'POST'){
    const b = await readBody(req);
    const today = new Date().toISOString().slice(0,10);
    db.messages.unshift({ id:uid(), date:today, type:b.type||'info', nom:b.nom, contact:b.contact,
      sujet:b.sujet||'Demande', message:b.message, lu:false });
    if(b.type === 'devis'){
      let max=0; db.devis.forEach(d=>{ const n=parseInt((d.num||'').split('-').pop(),10); if(!isNaN(n)&&n>max)max=n; });
      db.devis.unshift({ id:uid(), num:'D-2026-'+String(max+1).padStart(3,'0'), date:today,
        client:b.nom, objet:String(b.message||'').slice(0,120), montant:0, statut:'nouveau' });
    }
    writeJSON(DB_FILE, db);
    return send(res,200,{ ok:true });
  }

  // inscription d'un client depuis le site public : il choisit son email et son mot de passe.
  // Le responsable garde l'accès à toutes les données de ce compte (dashboard + fiche client).
  if(route === 'inscription' && req.method === 'POST'){
    const b = await readBody(req);
    const email = String(b.email||'').trim().toLowerCase();
    const nom   = String(b.nom||'').trim();
    const mdp   = String(b.motdepasse||'');
    if(!email || !nom || mdp.length < 4)
      return send(res,400,{erreur:"Nom de l'usine, email et mot de passe (4 caractères min.) requis."});
    if(users.some(u => u.email.toLowerCase() === email))
      return send(res,409,{erreur:'Un compte utilise déjà cet email.'});
    if(users.filter(u=>u.role==='client').some(u => (u.nom||'').toLowerCase() === nom.toLowerCase()))
      return send(res,409,{erreur:'Ce nom d\'usine est déjà enregistré.'});
    const u = makeUser(email, mdp, nom, 'client', nom);
    users.push(u);
    writeJSON(USR_FILE, users);
    return send(res,200,{ ok:true });
  }

  if(!sess) return send(res, 401, { erreur:'Non connecté' });

  if(route === 'db' && req.method === 'GET'){
    if(sess.role === 'client')     return send(res, 200, dbPourClient(sess.usine));
    if(sess.role === 'technicien') return send(res, 200, dbPourTechnicien(sess.nom));
    return send(res, 200, db);
  }

  // enregistrement complet : réservé au responsable / administrateur
  if(route === 'db' && req.method === 'PUT'){
    if(sess.role === 'client' || sess.role === 'technicien')
      return send(res,403,{erreur:'Action non autorisée'});
    const body = await readBody(req);
    COLLECTIONS.forEach(k => { if(Array.isArray(body[k])) db[k] = body[k]; });
    writeJSON(DB_FILE, db);
    return send(res,200,{ ok:true });
  }

  // liste du personnel interne (pour le suivi de l'effectif)
  if(route === 'equipe' && req.method === 'GET'){
    if(sess.role === 'client' || sess.role === 'technicien')
      return send(res,403,{erreur:'Action non autorisée'});
    return send(res,200, users.filter(u => u.role !== 'client')
      .map(u => ({ nom:u.nom, role:u.role, email:u.email })));
  }

  // création d'un compte (client ou technicien) — responsable / admin uniquement
  if(route === 'utilisateur' && req.method === 'POST'){
    if(sess.role !== 'admin' && sess.role !== 'responsable')
      return send(res,403,{erreur:'Action non autorisée'});
    const b = await readBody(req);
    const email = String(b.email||'').trim().toLowerCase();
    const nom   = String(b.nom||'').trim();
    const mdp   = String(b.motdepasse||'');
    const role  = b.role === 'client' ? 'client' : 'technicien';
    if(!email || !nom || mdp.length < 4)
      return send(res,400,{erreur:'Nom, email et mot de passe (4 caractères min.) sont obligatoires.'});
    if(users.some(u => u.email.toLowerCase() === email))
      return send(res,409,{erreur:'Un compte utilise déjà cet email.'});
    // le nom sert d'identifiant dans les données : il doit être unique par catégorie
    const memeCat = role === 'client'
      ? users.filter(u => u.role === 'client')
      : users.filter(u => u.role !== 'client');
    if(memeCat.some(u => (u.nom||'').toLowerCase() === nom.toLowerCase()))
      return send(res,409,{erreur:'Ce nom est déjà utilisé. Choisissez un nom distinct (ex. ajoutez l\'initiale).'});
    const u = makeUser(email, mdp, nom, role, role === 'client' ? nom : null);
    users.push(u);
    writeJSON(USR_FILE, users);
    return send(res,200,{ ok:true, utilisateur:{ nom:u.nom, role:u.role, usine:u.usine, email:u.email } });
  }

  // liste des clients (une fiche par usine, côté responsable)
  if(route === 'clients' && req.method === 'GET'){
    if(sess.role === 'client' || sess.role === 'technicien')
      return send(res,403,{erreur:'Action non autorisée'});
    return send(res,200, users.filter(u => u.role === 'client')
      .map(u => ({ nom:u.nom, usine:u.usine, email:u.email })));
  }

  // créer / modifier une intervention (le technicien : uniquement les siennes)
  if(route === 'intervention' && req.method === 'POST'){
    if(sess.role === 'client') return send(res,403,{erreur:'Action non autorisée'});
    const b = await readBody(req);
    const tech = sess.role === 'technicien' ? sess.nom : (b.tech || sess.nom);
    if(b.id){
      const it = db.interventions.find(x => x.id === b.id);
      if(!it) return send(res,404,{erreur:'Intervention introuvable'});
      if(sess.role === 'technicien' && it.tech !== sess.nom)
        return send(res,403,{erreur:"Cette intervention ne vous est pas affectée"});
      ['date','machine','usine','type','statut'].forEach(k => { if(b[k] != null) it[k] = b[k]; });
      it.tech = tech;
      writeJSON(DB_FILE, db);
      return send(res,200,{ ok:true, intervention:it });
    }
    const it = { id:uid(), date:b.date, machine:b.machine, usine:b.usine,
                 type:b.type || 'Curative', tech, statut:b.statut || 'planifiee' };
    db.interventions.unshift(it);
    writeJSON(DB_FILE, db);
    return send(res,200,{ ok:true, intervention:it });
  }

  // le responsable accepte une demande et l'affecte -> elle devient une tâche pour le technicien
  if(route === 'demande-affecter' && req.method === 'POST'){
    if(sess.role !== 'responsable' && sess.role !== 'admin')
      return send(res,403,{erreur:'Action non autorisée'});
    const { id, tech, prio } = await readBody(req);
    const m = db.messages.find(x => x.id === id);
    if(!m) return send(res,404,{erreur:'Demande introuvable'});
    if(!tech) return send(res,400,{erreur:'Choisissez un technicien.'});
    const lignes = String(m.message||'').split('\n');
    const ligneMachine = lignes.find(l => l.startsWith('Machine :'));
    const titre = ligneMachine ? ligneMachine.replace('Machine :','').trim() + ' — ' + m.sujet : m.sujet;
    db.taches.unshift({ id:uid(), t:titre, tech, usine:m.usine||'',
      prio: prio || m.priorite || 'moyenne', etat:'afaire', done:false,
      detail: m.message || '', origine:'demande' });
    m.statut = 'affecte'; m.lu = true; m.affecteA = tech;
    writeJSON(DB_FILE, db);
    return send(res,200,{ ok:true });
  }

  // joindre le fichier PDF/scan d'une facture (responsable / admin)
  if(route === 'facture-fichier' && req.method === 'POST'){
    if(sess.role !== 'responsable' && sess.role !== 'admin')
      return send(res,403,{erreur:'Action non autorisée'});
    const { id, nom, data } = await readBody(req);
    const f = db.factures.find(x => x.id === id);
    if(!f) return send(res,404,{erreur:'Facture introuvable'});
    const dir = path.join(DATA_DIR, 'factures');
    if(!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive:true });
    const safe = String(nom||'facture').replace(/[^\w.\-]/g,'_').slice(-80);
    const fichier = id + '-' + safe;
    try { fs.writeFileSync(path.join(dir, fichier), Buffer.from(String(data||''), 'base64')); }
    catch(e){ return send(res,500,{erreur:'Enregistrement du fichier impossible'}); }
    f.fichier = { nom:safe, fichier };
    writeJSON(DB_FILE, db);
    return send(res,200,{ ok:true, fichier:f.fichier });
  }

  // état d'une tâche. Terminée -> devient automatiquement une intervention.
  if(route === 'tache' && req.method === 'POST'){
    const b = await readBody(req);
    const t = db.taches.find(x => x.id === b.id);
    if(!t) return send(res,404,{erreur:'Tâche introuvable'});
    if(sess.role === 'technicien' && t.tech !== sess.nom)
      return send(res,403,{erreur:'Cette tâche ne vous est pas affectée'});
    const etat = b.etat || (b.done ? 'terminee' : 'afaire');   // rétro-compatible
    t.etat = etat;
    t.done = (etat === 'terminee');
    let intervention = null;
    if(etat === 'terminee' && !t.converti){
      intervention = { id:uid(), date:new Date().toISOString().slice(0,10),
        machine: t.t, usine: t.usine || '', type:'Curative',
        tech: t.tech || sess.nom, statut:'terminee', origine:'tache', detail: t.detail || '' };
      db.interventions.unshift(intervention);
      t.converti = true;                                       // évite les doublons
    }
    writeJSON(DB_FILE, db);
    return send(res,200,{ ok:true, intervention });
  }

  // import d'un rapport de travail : réservé au technicien qui a fait l'intervention.
  // Le responsable, lui, consulte et télécharge seulement.
  if(route === 'rapport' && req.method === 'POST'){
    if(sess.role !== 'technicien')
      return send(res,403,{erreur:'Seul le technicien affecté peut déposer un rapport.'});
    const { id, nom, data } = await readBody(req);
    const it = db.interventions.find(x => x.id === id);
    if(!it) return send(res,404,{erreur:'Intervention introuvable'});
    if(sess.role === 'technicien' && it.tech !== sess.nom)
      return send(res,403,{erreur:"Cette intervention ne vous est pas affectée"});
    const dir = path.join(DATA_DIR, 'rapports');
    if(!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive:true });
    const safe = String(nom||'rapport').replace(/[^\w.\-]/g,'_').slice(-80);
    const fichier = id + '-' + safe;
    try { fs.writeFileSync(path.join(dir, fichier), Buffer.from(String(data||''), 'base64')); }
    catch(e){ return send(res,500,{erreur:"Enregistrement du fichier impossible"}); }
    it.rapport = { nom: safe, fichier, date: new Date().toISOString().slice(0,10), par: sess.nom };
    writeJSON(DB_FILE, db);
    return send(res,200,{ ok:true, rapport: it.rapport });
  }

  // le client envoie une demande depuis son compte
  if(route === 'demande' && req.method === 'POST'){
    if(sess.role !== 'client') return send(res,403,{erreur:'Réservé aux clients'});
    const b = await readBody(req);
    const today = new Date().toISOString().slice(0,10);
    db.messages.unshift({ id:uid(), date:today, type:b.type||'intervention', nom:sess.nom,
      contact:sess.usine, usine:sess.usine, sujet:b.sujet||'Demande', message:b.message,
      priorite:b.priorite||'moyenne', lu:false });
    if(b.type === 'devis'){
      let max=0; db.devis.forEach(d=>{ const n=parseInt((d.num||'').split('-').pop(),10); if(!isNaN(n)&&n>max)max=n; });
      db.devis.unshift({ id:uid(), num:'D-2026-'+String(max+1).padStart(3,'0'), date:today,
        client:sess.usine, usine:sess.usine, objet:String(b.message||'').slice(0,120), montant:0, statut:'nouveau' });
    }
    writeJSON(DB_FILE, db);
    return send(res,200,{ ok:true });
  }

  // le client accepte le créneau proposé -> création du rendez-vous
  if(route === 'accepter' && req.method === 'POST'){
    if(sess.role !== 'client') return send(res,403,{erreur:'Réservé aux clients'});
    const { id } = await readBody(req);
    const m = db.messages.find(x => x.id === id && x.usine === sess.usine);
    if(!m || !m.reponse) return send(res,400,{erreur:'Demande introuvable'});
    db.rdv.unshift({ id:uid(), date:m.reponse.date, heure:m.reponse.heure, titre:m.sujet,
      usine:sess.usine, tech:m.reponse.tech || 'À confirmer' });
    m.statut = 'planifie';
    writeJSON(DB_FILE, db);
    return send(res,200,{ ok:true });
  }

  return send(res, 404, { erreur:'Route inconnue' });
}

/* ---------------- fichiers statiques ---------------- */
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8', '.json':'application/json', '.svg':'image/svg+xml',
  '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png', '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8' };

function statique(req, res, url){
  let p = decodeURIComponent(url.pathname);
  if(p === '/') p = '/index.html';
  // les rapports et factures importés sont servis depuis le dossier de données
  if(p.startsWith('/rapports/') || p.startsWith('/factures/')){
    const sous = p.startsWith('/rapports/') ? 'rapports' : 'factures';
    const f = path.join(DATA_DIR, sous, path.basename(p));
    return fs.readFile(f, (err,data) => {
      if(err) return send(res,404,'Fichier introuvable',{ 'Content-Type':'text/plain; charset=utf-8' });
      res.writeHead(200,{ 'Content-Type':'application/octet-stream',
        'Content-Disposition':'attachment; filename="'+path.basename(p)+'"' });
      res.end(data);
    });
  }
  const file = path.join(ROOT, p);
  if(!file.startsWith(ROOT)) return send(res,403,'Interdit');           // anti remontée de dossier
  fs.readFile(file, (err, data) => {
    if(err) return send(res, 404, 'Page introuvable', { 'Content-Type':'text/plain; charset=utf-8' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
                         'Cache-Control':'no-cache' });
    res.end(data);
  });
}

/* ---------------- serveur ---------------- */
http.createServer((req,res) => {
  const url = new URL(req.url, 'http://localhost');
  if(url.pathname.startsWith('/api/')) return api(req,res,url).catch(e => send(res,500,{erreur:String(e)}));
  statique(req,res,url);
}).listen(PORT, () => {
  console.log('');
  console.log('  ✅ Plateforme OBD Maintenance démarrée');
  console.log('  ➜  Ouvrez : http://localhost:' + PORT);
  console.log('  ➜  Base de données : server/data/db.json');
  console.log('');
  console.log('  Comptes de test :');
  console.log('   • sami@obdtunisia.com  / sami123    (responsable)');
  console.log('   • admin@obdtunisia.com / admin123   (administrateur)');
  console.log('   • mehdi@obdtunisia.com / mehdi123   (technicien)');
  console.log('   • nord@client.com      / client123  (client — Usine Nord)');
  console.log('   • sfax@client.com      / client123  (client — Sud Textile)');
  console.log('');
  console.log('  (Ctrl+C pour arrêter)');
});
