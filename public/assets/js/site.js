/* =========================================================
   Vitrine multi-pages — en-tête + pied de page partagés
   Modifiez le menu / les coordonnées ICI : c'est répercuté
   automatiquement sur toutes les pages.
   ========================================================= */
'use strict';

const SITE = {
  nom: 'OBD',
  nomAccent: 'Maintenance',
  logo: '🛠️',
  tel: '+216 00 000 000',
  email: 'info@obdtunisia.com',
  adresse: 'Zone Industrielle, Tunis — Tunisie',
  horaires: 'Lun–Sam · 8h–18h',
  nav: [
    { href:'index.html',        label:'Accueil',      page:'accueil' },
    { href:'services.html',     label:'Services',     page:'services' },
    { href:'apropos.html',      label:'À propos',     page:'apropos' },
    { href:'contact.html',      label:'Contact',      page:'contact' },
  ],
};

function headerHTML(active){
  const links = SITE.nav.map(n =>
    `<a href="${n.href}" class="${n.page === active ? 'active' : ''}">${n.label}</a>`
  ).join('');
  return `
  <div class="topbar">
    <div class="container topbar-inner">
      <span class="ti"><span class="i">🕒</span> <b>${SITE.horaires}</b></span>
      <a class="ti hide-sm" href="tel:${SITE.tel.replace(/\s/g,'')}"><span class="i">📞</span> ${SITE.tel}</a>
      <a class="ti hide-sm" href="mailto:${SITE.email}"><span class="i">✉️</span> ${SITE.email}</a>
      <span class="spacer"></span>
      <div class="socials"><a href="#" aria-label="Facebook">f</a><a href="#" aria-label="LinkedIn">in</a></div>
    </div>
  </div>
  <header class="header">
    <div class="container header-inner">
      <a class="brand" href="index.html"><span class="logo">${SITE.logo}</span> ${SITE.nom} <span style="color:var(--red)">${SITE.nomAccent}</span></a>
      <button class="burger" aria-label="Menu">☰</button>
      <nav class="nav">
        ${links}
        <a href="espaces.html" class="btn-alert ${active === 'espaces' ? 'active' : ''}">
          <svg class="ic-log" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
          </svg>
          Espace privé</a>
        <a href="connexion.html" class="ic-connexion" title="Se connecter" aria-label="Se connecter">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>
          </svg>
        </a>
      </nav>
    </div>
  </header>`;
}

function footerHTML(){
  return `
  <footer class="footer">
    <div class="container">
      <div class="foot-grid">
        <div>
          <a class="brand foot-brand" href="index.html" style="display:inline-flex;align-items:center;gap:10px;font-size:20px;font-weight:800;color:#fff">
            <span style="width:38px;height:38px;border-radius:10px;background:var(--dark-3);display:grid;place-items:center">${SITE.logo}</span>
            ${SITE.nom} ${SITE.nomAccent}
          </a>
          <p>Votre partenaire en maintenance industrielle : entretien préventif, dépannage curatif et contrats de maintenance pour des usines toujours en marche.</p>
        </div>
        <div><h4>Société</h4><ul>
          <li><a href="services.html">Services</a></li><li><a href="apropos.html">À propos</a></li>
          <li><a href="contact.html">Contact</a></li>
        </ul></div>
        <div><h4>Espace privé</h4><ul>
          <li><a href="connexion.html">Se connecter</a></li>
          <li><a href="client.html">Espace client</a></li>
          <li><a href="espace.html">Espace entreprise</a></li>
        </ul></div>
        <div><h4>Contact</h4><ul>
          <li>📞 ${SITE.tel}</li><li>✉️ ${SITE.email}</li><li>📍 ${SITE.adresse}</li>
        </ul></div>
      </div>
      <div class="copy">
        <span>© 2026 ${SITE.nom} ${SITE.nomAccent} — Prototype de démonstration</span>
        <span>Maintenance industrielle · Tunisie</span>
      </div>
    </div>
  </footer>`;
}

/* =========================================================
   Carrousel du hero d'accueil.
   Chaque diapo = 1 image de fond + son texte + son bouton.
   Pour en ajouter une, copiez un bloc ci-dessous (et ajoutez
   la couche image correspondante dans index.html + site.css).
   ========================================================= */
const HERO_SLIDES = [
  {
    bg2: false,                                   // fond = hero.jpg
    kick: 'Maintenance industrielle',
    title: 'Votre partenaire pour des usines <span class="r">toujours en marche</span>',
    text: 'Entretien préventif, dépannage curatif et contrats de maintenance. Nous intervenons vite pour réduire vos arrêts et prolonger la vie de vos équipements.',
    btn: { label: 'Nos services', href: 'services.html' },
  },
  {
    bg2: true,                                    // fond = hero2.jpg
    kick: 'Intervention rapide',
    title: 'Une panne ? <span class="r">Nous intervenons vite</span>',
    text: "Dépannage curatif, entretien préventif et fourniture de pièces : nos techniciens remettent vos lignes en production au plus vite.",
    btn: { label: 'Demander une intervention', href: 'contact.html' },
  },
];
const HERO_DELAI = 5000; // durée d'affichage de chaque diapo (ms)

(function heroCarousel(){
  const inner = document.getElementById('hero-inner');
  const bg2   = document.querySelector('.vhero .hero-bg2');
  if (!inner || HERO_SLIDES.length < 2) return;

  const kick = document.getElementById('h-kick');
  const title = document.getElementById('h-title');
  const text = document.getElementById('h-text');
  const btn = document.getElementById('h-btn');
  let i = 0;

  function show(n){
    const s = HERO_SLIDES[n];
    kick.textContent = s.kick;
    title.innerHTML  = s.title;
    text.textContent = s.text;
    btn.textContent  = s.btn.label;
    btn.href         = s.btn.href;
    if (bg2) bg2.classList.toggle('show', !!s.bg2);
  }

  setInterval(() => {
    i = (i + 1) % HERO_SLIDES.length;
    inner.classList.add('fading');            // fondu sortant du texte
    setTimeout(() => {                        // on change pendant qu'il est invisible
      show(i);
      inner.classList.remove('fading');       // fondu entrant
    }, 400);
  }, HERO_DELAI);

  show(0);
})();

/* =========================================================
   Formulaire public -> enregistre une VRAIE demande en local.
   Elle arrive ensuite dans l'espace entreprise (Messages),
   et si c'est un devis, dans la liste des Devis.
   ========================================================= */
(function contactForm(){
  const form = document.getElementById('contact-form');
  if (!form) return;
  const DB_KEY = 'maintlink-db-v1';
  const COLLECTIONS = ['interventions','factures','rdv','taches','messages','devis'];
  const uid = () => 'x' + Math.floor(performance.now()).toString(36) + Math.floor(Math.random()*1e5).toString(36);

  function load(){
    let d={}; try{ d = JSON.parse(localStorage.getItem(DB_KEY)) || {}; }catch(e){}
    COLLECTIONS.forEach(k => { if(!Array.isArray(d[k])) d[k] = []; });
    return d;
  }
  function nextDevisNum(db){
    let max = 0;
    db.devis.forEach(x => { const n = parseInt((x.num||'').split('-').pop(),10); if(!isNaN(n) && n > max) max = n; });
    return 'D-2026-' + String(max + 1).padStart(3,'0');
  }
  const LABELS = { devis:'Demande de devis', intervention:"Demande d'intervention", info:"Demande d'information" };

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const payload = { type:f.type, nom:f.nom, contact:f.contact, message:f.message, sujet: LABELS[f.type] || 'Demande' };

    // si le serveur tourne, la demande part vraiment vers la base partagée
    if (window.API && API.enLigne){
      try { await API.demandePublique(payload); } catch(err){}
    } else {
      const db = load();
      const today = new Date().toISOString().slice(0,10);
      db.messages.unshift(Object.assign({ id: uid(), date: today, lu:false }, payload));
      if (f.type === 'devis'){
        db.devis.unshift({ id: uid(), num: nextDevisNum(db), date: today,
          client: f.nom, objet: f.message.slice(0,120), montant: 0, statut: 'nouveau' });
      }
      try{ localStorage.setItem(DB_KEY, JSON.stringify(db)); }catch(err){}
    }

    form.reset();
    const ok = document.getElementById('form-ok');
    if (ok){ ok.hidden = false; setTimeout(()=>{ ok.hidden = true; }, 8000); }
  });
})();

/* ---------- injection + interactions ---------- */
(function(){
  const active = document.body.dataset.page || '';
  const h = document.getElementById('site-header');
  const f = document.getElementById('site-footer');
  if (h) h.innerHTML = headerHTML(active);
  if (f) f.innerHTML = footerHTML();

  // menu mobile
  const burger = document.querySelector('.burger');
  const nav = document.querySelector('.nav');
  if (burger && nav){
    burger.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      burger.textContent = open ? '✕' : '☰';
    });
    nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
      nav.classList.remove('open'); burger.textContent = '☰';
    }));
  }
  // ombre du header au défilement
  const header = document.querySelector('.header');
  if (header){
    const onScroll = () => header.classList.toggle('stuck', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive:true });
    onScroll();
  }
})();
