/* =========================================================
   Couche d'accès aux données.
   - Si le serveur local tourne  -> vraies données partagées (API)
   - Sinon (fichier ouvert seul) -> repli sur le navigateur (localStorage)
   Ainsi le site marche dans les deux cas.
   ========================================================= */
'use strict';

window.API = (function(){
  const DB_KEY = 'maintlink-db-v1';
  const SESSION_KEY = 'maintlink-session';
  const COLLECTIONS = ['interventions','factures','rdv','taches','messages','devis'];

  // le serveur est présent seulement si la page vient de http(s)
  let enLigne = location.protocol.startsWith('http');

  async function req(route, method, body){
    const r = await fetch('/api/' + route, {
      method: method || 'GET',
      headers: { 'Content-Type':'application/json' },
      credentials: 'same-origin',
      body: body ? JSON.stringify(body) : undefined,
    });
    if(!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { statut:r.status, data: await r.json().catch(()=>({})) });
    return r.json();
  }

  /* ---------- repli local ---------- */
  function localLoad(){
    let d={}; try{ d = JSON.parse(localStorage.getItem(DB_KEY)) || {}; }catch(e){}
    COLLECTIONS.forEach(k => { if(!Array.isArray(d[k])) d[k] = []; });
    return d;
  }
  function localSave(db){ try{ localStorage.setItem(DB_KEY, JSON.stringify(db)); }catch(e){} }

  return {
    get enLigne(){ return enLigne; },

    /* ----- session ----- */
    async session(){
      if(enLigne){
        try { return await req('session'); }
        catch(e){ if(e.statut === 401) return null; enLigne = false; }
      }
      try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch(e){ return null; }
    },
    async login(email, motdepasse){
      if(enLigne){
        const s = await req('login','POST',{ email, motdepasse });
        localStorage.setItem(SESSION_KEY, JSON.stringify(s));   // confort d'affichage
        return s;
      }
      throw new Error("Le serveur n'est pas démarré.");
    },
    async logout(){
      if(enLigne){ try{ await req('logout','POST'); }catch(e){} }
      localStorage.removeItem(SESSION_KEY);
    },

    /* ----- données ----- */
    async charger(){
      if(enLigne){
        try { const d = await req('db'); COLLECTIONS.forEach(k=>{ if(!Array.isArray(d[k])) d[k]=[]; }); return d; }
        catch(e){ if(e.statut === 401) throw e; enLigne = false; }
      }
      return localLoad();
    },
    async enregistrer(db){
      localSave(db);                                   // cache local, toujours
      if(enLigne){ try{ await req('db','PUT', db); }catch(e){} }
    },

    /* ----- actions ----- */
    async inscription(payload){
      if(enLigne) return req('inscription','POST', payload);
      throw new Error("Le serveur n'est pas démarré.");
    },
    async demandePublique(d){
      if(enLigne){ try{ return await req('demande-publique','POST', d); }catch(e){} }
      const db = localLoad();
      db.messages.unshift(Object.assign({ id:'x'+Date.now(), date:new Date().toISOString().slice(0,10), lu:false }, d));
      localSave(db); return { ok:true };
    },
    async demandeClient(d){
      if(enLigne) return req('demande','POST', d);
      throw new Error("Le serveur n'est pas démarré.");
    },
    async accepterCreneau(id){
      if(enLigne) return req('accepter','POST', { id });
      throw new Error("Le serveur n'est pas démarré.");
    },
    async demandeAffecter(id, tech, prio){
      if(enLigne) return req('demande-affecter','POST', { id, tech, prio });
      throw new Error("Le serveur n'est pas démarré.");
    },
    async equipe(){
      if(enLigne){ try{ return await req('equipe'); }catch(e){} }
      return [];
    },
    async creerUtilisateur(payload){
      if(enLigne) return req('utilisateur','POST', payload);
      throw new Error("Le serveur n'est pas démarré.");
    },
    async clients(){
      if(enLigne){ try{ return await req('clients'); }catch(e){} }
      return [];
    },
    async intervention(payload){
      if(enLigne) return req('intervention','POST', payload);
      throw new Error("Le serveur n'est pas démarré.");
    },
    async tacheEtat(id, etat){
      if(enLigne) return req('tache','POST', { id, etat });
      throw new Error("Le serveur n'est pas démarré.");
    },
    async envoyerRapport(id, nom, dataBase64){
      if(enLigne) return req('rapport','POST', { id, nom, data:dataBase64 });
      throw new Error("Le serveur n'est pas démarré.");
    },
    async envoyerFactureFichier(id, nom, dataBase64){
      if(enLigne) return req('facture-fichier','POST', { id, nom, data:dataBase64 });
      throw new Error("Le serveur n'est pas démarré.");
    },
  };
})();
