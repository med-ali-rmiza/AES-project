/* =========================================================
   Usine Control — carrousel hero, menu mobile, header collant
   ========================================================= */
'use strict';

/* ----- carrousel hero ----- */
(function(){
  const slides = Array.from(document.querySelectorAll('.slide'));
  const dots   = Array.from(document.querySelectorAll('.hero-dots button'));
  if (!slides.length) return;
  let i = 0, timer = null;

  function show(n){
    i = (n + slides.length) % slides.length;
    slides.forEach((s, k) => s.classList.toggle('on', k === i));
    dots.forEach((d, k) => d.classList.toggle('on', k === i));
  }
  function next(){ show(i + 1); }
  function prev(){ show(i - 1); }
  function play(){ stop(); timer = setInterval(next, 5500); }
  function stop(){ if (timer) clearInterval(timer); }

  document.querySelector('.hero-arrow.next').addEventListener('click', () => { next(); play(); });
  document.querySelector('.hero-arrow.prev').addEventListener('click', () => { prev(); play(); });
  dots.forEach((d, k) => d.addEventListener('click', () => { show(k); play(); }));

  const hero = document.querySelector('.hero');
  hero.addEventListener('mouseenter', stop);
  hero.addEventListener('mouseleave', play);

  show(0); play();
})();

/* ----- menu mobile ----- */
(function(){
  const burger = document.querySelector('.burger');
  const nav = document.querySelector('.nav');
  if (!burger || !nav) return;
  burger.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    burger.textContent = open ? '✕' : '☰';
  });
  nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
    nav.classList.remove('open'); burger.textContent = '☰';
  }));
})();

/* ----- header collant + lien actif au scroll ----- */
(function(){
  const header = document.querySelector('.header');
  const links = Array.from(document.querySelectorAll('.nav a[data-sec]'));
  const sections = links.map(a => document.getElementById(a.dataset.sec)).filter(Boolean);

  function onScroll(){
    if (header) header.classList.toggle('stuck', window.scrollY > 8);
    const y = window.scrollY + 120;
    let current = sections[0] ? sections[0].id : null;
    for (const s of sections){ if (s.offsetTop <= y) current = s.id; }
    links.forEach(a => a.classList.toggle('active', a.dataset.sec === current));
  }
  window.addEventListener('scroll', onScroll, { passive:true });
  onScroll();
})();
