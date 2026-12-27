/*
 * VRS Soluções e Pintura: interações da página.
 * Tudo aqui é acréscimo. Sem JavaScript, sem WebGL ou com movimento reduzido,
 * o conteúdo inteiro continua visível e os botões continuam funcionando.
 */
(function () {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const raiz = document.documentElement;
  const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
  const trecho = (v, a, b) => limitar((v - a) / (b - a), 0, 1);
  const entre = (a, b, t) => a + (b - a) * t;

  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches || !window.gsap || !window.ScrollTrigger;
  raiz.classList.toggle('calmo', calmo);

  let lenis = null, freio = null; // freio: a seção das etapas segura a roda enquanto a animação acontece
  if (!calmo) {
    gsap.registerPlugin(ScrollTrigger);
    ScrollTrigger.config({ ignoreMobileResize: true });
    if (window.Lenis) {
      lenis = new Lenis({ lerp: 0.11, virtualScroll: (d) => { if (freio && d.event.type === 'wheel') freio(d); return true; } });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }
  }

  /* ---------- cores ---------- */

  const estilo = getComputedStyle(raiz);
  const corDe = (nome) => {
    const n = parseInt(estilo.getPropertyValue('--' + nome).trim().slice(1), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  };
  const aoTrocarCor = [];

  function aplicarCor(nome) {
    raiz.dataset.tinta = nome;
    $('meta[name="theme-color"]').content = estilo.getPropertyValue('--' + nome).trim();
    const campo = $(`.tintas input[value="${nome}"]`);
    campo.checked = true;
    $('.tintas-nome').textContent = campo.nextElementSibling.textContent;
    aoTrocarCor.forEach((f) => f(nome));
  }

  /* Recorte que imita o rolo: colunas que sobem e descem, uma depois da outra. */
  function passadasDeRolo(colunas) {
    const quadros = [], total = 26;
    for (let q = 0; q <= total; q++) {
      const pts = [];
      for (let i = 0; i < colunas; i++) {
        const x0 = (i / colunas) * 100, x1 = ((i + 1) / colunas) * 100;
        const p = trecho(q / total, i * 0.13, i * 0.13 + 1 - (colunas - 1) * 0.13) * 100;
        const [de, ate] = i % 2 ? [0, p] : [100, 100 - p];
        pts.push([x0, 0], [x0, de], [x1, de], [x1, ate], [x0, ate], [x0, 0], [x1, 0]);
      }
      quadros.push('polygon(nonzero, ' + pts.map(([x, y]) => x.toFixed(2) + '% ' + y.toFixed(2) + '%').join(',') + ')');
    }
    return quadros;
  }

  function trocarCor(nome) {
    if (nome === raiz.dataset.tinta) return;
    if (calmo || !document.startViewTransition) { aplicarCor(nome); return; }
    const troca = document.startViewTransition(() => aplicarCor(nome));
    troca.ready.then(() => raiz.animate(
      { clipPath: passadasDeRolo(innerWidth < 760 ? 4 : 5) },
      { duration: 1000, easing: 'cubic-bezier(.45,.1,.4,1)', pseudoElement: '::view-transition-new(root)' }
    )).catch(() => {});
  }

  $$('.tintas input').forEach((i) => i.addEventListener('change', () => trocarCor(i.value)));

  /* ---------- abertura: um scroll dá a partida e a parede se pinta no tempo dela ---------- */

  function abertura() {
    const cena = $('.hero-cena'), canvas = $('.hero-parede'), caixa = $('.hero-letras');
    const rolo = $('.rolo'), pelo = $('#p-la'), convite = $('.role');
    const mural = window.Parede && Parede.mural(canvas);
    if (!mural) { raiz.classList.add('semwebgl'); return; }
    raiz.classList.add('webgl');

    const MARGEM = 70, TROCA = 0.16, EIXO = 46 / 300;
    const e = mural.estado;
    const fim = calmo ? 1 : 0;
    const q = { entrada: fim, tinta: fim, saida: fim, fita: fim }; // cada parte vai de 0 a 1
    const auto = { x: 0, y: 0 }, pos = { x: 0, y: 0, esc: 1, alfa: 1 };
    const mao = { ativa: false, volta: false, toque: false, livre: true, x: 0, y: 0, k: 0 };
    let fase = calmo ? 'pronta' : 'espera'; // espera, pintando, pronta
    let N = 5, larg = 0, alt = 0, fw = 0, inicio = 0, giro = 0, rodando = false;

    e.cor = corDe(raiz.dataset.tinta);
    e.fita = corDe('fita');

    function medir() {
      const c = canvas.getBoundingClientRect(), k = caixa.getBoundingClientRect();
      if (!c.width) return;
      larg = c.width; alt = c.height;
      N = Math.round(100 / parseFloat(getComputedStyle(raiz).getPropertyValue('--faixa'))); fw = larg / N;
      e.faixas = N;
      mural.medir({ x: k.left - c.left, y: k.top - c.top, l: k.width, a: k.height });
      const alvo = Math.max(k.top - c.top + fw * EIXO, fw * EIXO + 10);
      inicio = (alt + MARGEM - alvo) / (alt + 2 * MARGEM) / (N + (N - 1) * TROCA);
      rolo.style.width = fw + 'px';
      desenhar();
    }

    /* Caminho do rolo: a primeira faixa sobe, a segunda desce, e assim por diante. */
    function percorrer(t) {
      const H = alt + 2 * MARGEM;
      let resto = t * (N + (N - 1) * TROCA), caminho = 0;
      e.passo.fill(0);
      for (let i = 0; i < N; i++) {
        const l = limitar(resto, 0, 1);
        e.passo[i] = l; caminho += l * H;
        auto.x = (i + 0.5) * fw;
        auto.y = i % 2 ? l * H - MARGEM : alt + MARGEM - l * H;
        resto -= 1;
        if (resto <= 0 || i === N - 1) break;
        const s = limitar(resto / TROCA, 0, 1);
        auto.x += fw * s * s * (3 - 2 * s);
        resto -= TROCA;
        if (resto <= 0) break;
      }
      return caminho;
    }

    function porRolo() {
      const dy = pos.y - (porRolo.y || 0); porRolo.y = pos.y;
      giro = (giro + dy * 0.8) % 9;
      pelo.setAttribute('patternTransform', `translate(0 ${giro.toFixed(1)})`);
      rolo.style.transform = `translate3d(${(pos.x - fw / 2).toFixed(1)}px,${(pos.y - fw * EIXO).toFixed(1)}px,0) scale(${pos.esc.toFixed(3)})`;
      rolo.style.opacity = pos.alfa.toFixed(2);
    }

    function desenhar() {
      e.caminho = percorrer(entre(inicio * q.entrada, 1, q.tinta)) + q.fita * alt * 3;
      for (let k = 0; k < 12; k++) e.soltas[k] = limitar(q.fita * 5 - k * 0.36, 0, 1);
      e.plano = trecho(q.fita, 0.6, 1);
      e.sol = 0.6 * q.tinta + 0.4 * q.fita;
      auto.y += (N % 2 ? -1 : 1) * q.saida * alt;
      if (!mao.ativa && !mao.volta) {
        pos.x = auto.x; pos.y = auto.y; pos.esc = 1; pos.alfa = 1;
        porRolo();
      }
      mural.desenhar();
    }

    /* Se o aparelho engasga, a parede perde nitidez em vez de perder quadros. */
    const ritmo = { antes: 0, soma: 0, n: 0, cortes: 0 };
    function vigiar() {
      const agora = performance.now(), d = agora - ritmo.antes;
      ritmo.antes = agora;
      if (d > 120 || ritmo.cortes > 1) return;
      ritmo.soma += d;
      if (++ritmo.n < 24) return;
      if (ritmo.soma / ritmo.n > 27) { ritmo.cortes++; mural.aliviar(); medir(); }
      ritmo.soma = ritmo.n = 0;
    }

    /* Quem usa mouse segura o rolo de verdade enquanto a página está no topo. */
    function quadro() {
      const alvo = mao.ativa ? { x: mao.x, y: mao.y, esc: 0.5 } : { x: auto.x, y: auto.y, esc: 1 };
      /* na volta o rolo alcança a pintura, que já está andando */
      if (!mao.ativa) mao.k = Math.min(1, mao.k + 0.03);
      const x0 = pos.x, y0 = pos.y, k = mao.ativa ? 0.30 : mao.k;
      pos.x += (alvo.x - pos.x) * k; pos.y += (alvo.y - pos.y) * k; pos.esc += (alvo.esc - pos.esc) * 0.2;
      pos.alfa += ((mao.ativa && !mao.livre ? 0 : 1) - pos.alfa) * 0.25;
      const falta = Math.hypot(alvo.x - pos.x, alvo.y - pos.y);
      if (mao.ativa) {
        if (falta < 26) mao.toque = true;
        if (mao.toque && mao.livre) {
          mural.pintar(x0, y0, pos.x, pos.y, fw * pos.esc * 0.92, fw * pos.esc * 0.27);
          e.rolo[0] = pos.x; e.rolo[1] = pos.y;
        }
      }
      porRolo();
      mural.desenhar();
      if (falta < 0.4 && Math.abs(alvo.esc - pos.esc) < 0.004) {
        mao.volta = false; rodando = false;
        gsap.ticker.remove(quadro);
      }
    }
    function acordar() { if (!rodando) { rodando = true; gsap.ticker.add(quadro); } }
    function soltarRolo() {
      if (!mao.ativa) return;
      mao.ativa = false; mao.toque = false; mao.livre = true; mao.volta = true; mao.k = 0.15;
      acordar();
    }

    /*
     * O primeiro scroll pinta a parede inteira. A página espera a pintura terminar, para dar tempo
     * de ver; quem continua rolando acelera o rolo. Depois, o próximo scroll desce para a seção seguinte.
     */
    function partida() {
      const LIVRE = 3.45; // segundos: daqui em diante a página já pode descer, com as últimas fitas saindo
      const gesto = { t: 0, forca: 0 };
      let comeco = 0, descendo = 0, dedo = null;
      const filme = gsap.timeline({ id: 'abertura', paused: true, onUpdate() { vigiar(); desenhar(); }, onComplete: concluir })
        .to(q, { tinta: 1, duration: 2.3, ease: 'power1.inOut' })
        .to(q, { saida: 1, duration: 0.5, ease: 'power1.in' }, 2.05)
        .to(q, { fita: 1, duration: 1.6, ease: 'power1.inOut' }, 2.3);

      const noTopo = () => window.scrollY < 4;
      const segurando = () => fase !== 'pronta' && noTopo() && filme.time() < LIVRE;
      const engolir = (ev) => { if (ev.cancelable) ev.preventDefault(); ev.stopImmediatePropagation(); };
      const ouvir = (liga) => [['touchstart', toque], ['touchmove', arrasto], ['keydown', tecla], ['scroll', rolou]]
        .forEach(([nome, f]) => window[liga ? 'addEventListener' : 'removeEventListener'](nome, f, { passive: false, capture: true }));

      function pintar() {
        fase = cena.dataset.fase = 'pintando';
        comeco = performance.now();
        soltarRolo();
        filme.play();
      }
      function concluir() {
        if (fase === 'pronta') return;
        fase = cena.dataset.fase = 'pronta';
        ouvir(false);
        filme.progress(1);
        convite.lastChild.data = 'Role para descer';
      }
      function pedir(forca = 0) {
        const agora = performance.now(), novo = agora - gesto.t > 120 || forca > gesto.forca * 1.8 + 12;
        gesto.t = agora; gesto.forca = forca;
        if (fase === 'espera') pintar();
        else if (agora - comeco > 6000) concluir(); // nunca prender a página se algo atrasar
        else {
          /* sobra de embalo do trackpad não é insistência */
          const insiste = agora - comeco > 1200 && (forca === 0 || forca >= 40);
          if (novo || insiste) filme.timeScale(Math.min(2, filme.timeScale() + (novo ? 0.25 : 0.03)));
        }
      }
      function descer() {
        descendo = performance.now() + 1150;
        lenis.scrollTo('.inteira', { duration: 1.1, easing: gsap.parseEase('power1.inOut') });
      }

      function roda(ev) {
        if (ev.ctrlKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;
        if (ev.deltaY <= 0) { descendo = 0; return; }
        if (segurando()) { pedir(ev.deltaY); engolir(ev); return; }
        /* o embalo que sobra do trackpad não empurra a página além da seção */
        const agora = performance.now(), embalo = agora - gesto.t < 90 && ev.deltaY < 40 && ev.deltaY <= gesto.forca + 2;
        if (agora > descendo && !(embalo && agora < descendo + 900)) {
          if (!lenis || !noTopo() || cena.offsetHeight > innerHeight + 8) return;
          descer();
        }
        gesto.t = agora; gesto.forca = ev.deltaY;
        engolir(ev);
      }
      function toque(ev) {
        const t = ev.touches[0];
        dedo = ev.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
      }
      function arrasto(ev) {
        if (!dedo || !segurando()) return;
        const dx = ev.touches[0].clientX - dedo.x, dy = dedo.y - ev.touches[0].clientY;
        if (dy <= 0 || Math.abs(dx) > dy) return;
        if (dy > 10) pedir();
        engolir(ev);
      }
      function tecla(ev) {
        if (!['ArrowDown', 'PageDown', ' '].includes(ev.key) || ev.shiftKey || ev.ctrlKey || ev.altKey || ev.metaKey) return;
        if (!segurando() || ev.target.closest('a, button, input, textarea, select, summary')) return;
        pedir(); ev.preventDefault();
      }
      /* Barra de rolagem, link do menu ou página recarregada no meio: pinta sem segurar ninguém. */
      function rolou() {
        if (noTopo()) return;
        if (window.scrollY > alt * 0.9) concluir(); else if (fase === 'espera') pintar();
      }

      cena.dataset.fase = fase;
      window.addEventListener('wheel', roda, { passive: false, capture: true });
      ouvir(true);
      rolou();
    }

    if (!calmo) {
      if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
        cena.addEventListener('pointermove', (ev) => {
          if (fase !== 'espera' || q.entrada < 1) return;
          const c = canvas.getBoundingClientRect();
          mao.x = ev.clientX - c.left; mao.y = ev.clientY - c.top;
          mao.livre = !ev.target.closest('a, label, .hero-base');
          mao.ativa = true; mao.volta = false;
          acordar();
        });
        cena.addEventListener('pointerleave', soltarRolo);
      }
      partida();
      ScrollTrigger.addEventListener('refresh', medir);
      gsap.to(q, { entrada: 1, duration: 1.5, delay: 0.1, ease: 'power2.inOut', onUpdate: desenhar });
    }
    new ResizeObserver(medir).observe(cena);
    canvas.addEventListener('parede:refazer', medir);
    aoTrocarCor.push((nome) => { e.cor = corDe(nome); e.fita = corDe('fita'); mural.limparMao(); desenhar(); });
    medir();
  }

  /* ---------- texto que ganha tinta palavra por palavra ---------- */

  function textoPintado() {
    const palavras = [];
    $$('.pinta-texto').forEach((el) => {
      const partes = el.textContent.split(' ');
      el.textContent = '';
      partes.forEach((p, i) => {
        const w = document.createElement('span');
        w.className = 'w'; w.textContent = p;
        el.append(w, i < partes.length - 1 ? ' ' : '');
        palavras.push(w);
      });
    });
    ScrollTrigger.create({
      trigger: '.inteira', start: 'top 70%', end: 'top 90px', // completo quando a seção encosta no topo
      onUpdate: (s) => {
        const n = Math.round(s.progress * palavras.length);
        palavras.forEach((w, i) => w.classList.toggle('ok', i < n));
      },
    });
  }

  /* ---------- etapas: duas paredes, uma aba para cada ---------- */

  /* O scroll escolhe a etapa e o tempo mostra a ferramenta trabalhando. */
  function etapas() {
    const TOTAL = 6;
    const secao = $('.etapas'), cena = $('.etapas-cena'), abas = $$('.aba');
    const paineis = abas.map((a) => $('#' + a.getAttribute('aria-controls')));
    const montagens = [paredeDrywall, paredeAlvenaria], filmes = [];
    const cabeca = { t: 0 };
    let atual = 0, alvo = 0, inicio = 0, porEtapa = 1, anda = null, pressa = 1;

    function mostrar() {
      const n = Math.max(0, Math.ceil(cabeca.t - 0.01) - 1);
      filmes[atual].time(cabeca.t);
      $$('.passo', paineis[atual]).forEach((p, i) => { p.classList.toggle('ativo', i === n); p.classList.toggle('feito', i < n); });
    }
    function tocar(direto) {
      const falta = alvo - cabeca.t;
      if (anda) { anda.kill(); anda = null; }
      if (direto) { cabeca.t = alvo; mostrar(); return; }
      anda = gsap.to(cabeca, { t: alvo, duration: falta > 0 ? 0.35 + 0.65 * falta : 0.2 - 0.25 * falta, ease: 'none', onUpdate: mostrar }).timeScale(pressa);
    }
    function medir() {
      inicio = secao.getBoundingClientRect().top + window.scrollY;
      porEtapa = Math.max(1, (secao.offsetHeight - cena.offsetHeight) / TOTAL);
    }
    function ler() {
      const y = window.scrollY - inicio, alt = window.innerHeight;
      const n = y < -0.45 * alt ? 0 : limitar(Math.floor(y / porEtapa), 0, TOTAL - 1) + 1;
      if (n === alvo) return;
      alvo = n;
      tocar(y < -alt || y > secao.offsetHeight);
    }
    function escolher(n) {
      if (n === atual) return;
      atual = n;
      abas.forEach((a, i) => { a.setAttribute('aria-selected', i === n); a.tabIndex = i === n ? 0 : -1; });
      paineis.forEach((p, i) => p.classList.toggle('aberto', i === n));
      if (calmo) return;
      if (!filmes[n]) filmes[n] = montagens[n](paineis[n]);
      cabeca.t = 0;
      mostrar(); tocar();
      gsap.fromTo($('.pilha', paineis[n]), { opacity: 0, x: 36 }, { opacity: 1, x: 0, duration: 0.45, ease: 'power2.out' });
    }

    abas.forEach((a, i) => {
      a.addEventListener('click', () => escolher(i));
      a.addEventListener('keydown', (ev) => {
        const n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: abas.length - 1 }[ev.key];
        if (n === undefined) return;
        ev.preventDefault();
        const vai = (n + abas.length) % abas.length;
        escolher(vai); abas[vai].focus();
      });
    });
    if (calmo) return;

    filmes[0] = montagens[0](paineis[0]);
    mostrar();
    medir();
    ScrollTrigger.create({ trigger: secao, start: 'top bottom', end: 'bottom top', onRefresh: () => { medir(); ler(); }, onUpdate: ler, onToggle: ler });

    /*
     * A roda não passa na frente da animação: cada etapa aparece antes da próxima.
     * O embalo de um impulso não apressa nada; outro impulso, ou insistir por mais de um segundo, sim.
     */
    const gesto = { t: 0, forca: 0, comeco: 0, preso: 0, etapa: -1 };
    freio = (d) => {
      const agora = performance.now(), forca = d.deltaY, pausa = agora - gesto.t;
      const novo = pausa > 120 || forca > gesto.forca * 1.8 + 12;
      gesto.t = agora; gesto.forca = forca;
      if (pausa > 700 || forca <= 0) { pressa = 1; gesto.comeco = agora; }
      if (forca <= 0) return;
      const prontas = Math.floor(cabeca.t + 0.4), y = lenis.targetScroll;
      const limite = inicio + porEtapa * (prontas + 0.98);
      if (prontas >= TOTAL || y > inicio + porEtapa * TOTAL || y + forca <= limite) return;
      if (gesto.etapa !== prontas) { gesto.etapa = prontas; gesto.preso = agora; }
      if (agora - gesto.preso > 2500) return; // nunca prender a página se algo atrasar
      const insiste = agora - gesto.comeco > 1200 && forca >= 40;
      pressa = Math.min(2.2, Math.max(1.25, pressa) + (novo ? 0.3 : insiste ? 0.03 : 0));
      if (anda) anda.timeScale(pressa);
      d.deltaY = Math.max(0.01, limite - y);
    };
  }

  /* Peças comuns às duas paredes. Cada etapa dura 1 no filme; posições em % da parede. */
  function obra(painel) {
    const giro = $('.pilha-giro', painel), tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
    const camada = (nome) => $('.camada.' + nome, painel);
    const zDe = (el) => parseFloat(getComputedStyle(el).getPropertyValue('--z')) || 0;
    const corte = limitar(giro.offsetHeight / giro.offsetWidth * 0.88, 0.4, 1); // parte do desenho que cabe na altura
    const xDe = (el) => parseFloat(getComputedStyle(el).getPropertyValue('--l')) || 0;

    function ferramenta(nome, medida, estilo = '') {
      const [largura, altura, desenho] = {
        espatula: [120, 280, 't-espatula'], desempenadeira: [260, 104, 't-desempenadeira'], lixa: [260, 104, 't-desempenadeira'], rolo: [300, 430, 't-rolo'],
      }[nome];
      giro.insertAdjacentHTML('beforeend', `<div class="ferramenta f-${nome}" style="${medida ? '--w:' + medida + '%;' : ''}${estilo}"><svg viewBox="0 0 ${largura} ${altura}"><use href="#${desenho}"/></svg></div>`);
      return giro.lastElementChild;
    }
    /* pontos: [x, y, giro, tempo até chegar] */
    function passar(f, quando, z, pontos) {
      let t = quando;
      tl.fromTo(f, { opacity: 0 }, { opacity: 1, duration: 0.05 }, Math.max(0, quando - 0.05));
      for (let i = 1; i < pontos.length; i++) {
        const [x0, y0, r0] = pontos[i - 1], [x1, y1, r1, dur] = pontos[i];
        tl.fromTo(f, { xPercent: x0, yPercent: y0, rotation: r0, '--z': z }, { xPercent: x1, yPercent: y1, rotation: r1, '--z': z, duration: dur, immediateRender: i === 1 }, t);
        t += dur;
      }
      tl.fromTo(f, { opacity: 1 }, { opacity: 0, duration: 0.07, immediateRender: false }, t);
      return t;
    }
    /* aparece de cima para baixo, junto com a espátula */
    function descer(el, quando, dur) {
      tl.fromTo(el, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: `inset(0% 0% ${100 - corte * 100}% 0%)`, duration: dur }, quando)
        .set(el, { clipPath: 'inset(0% 0% 0% 0%)' }, quando + dur + 0.01);
    }
    /* rolo: desce na primeira coluna, sobe na segunda */
    function rolar(el, f, quando) {
      const x = xDe(el), larg = 100 - x, z = zDe(el) + 6, m = 0.38;
      $('svg', el).classList.add('em-colunas');
      tl.fromTo(el, { '--a': '0%' }, { '--a': '100%', duration: m }, quando)
        .fromTo(el, { '--b': '0%' }, { '--b': '100%', duration: m }, quando + m + 0.04);
      passar(f, quando, z, [[x + larg * 0.25, 0, 0], [x + larg * 0.25, 100, 0, m], [x + larg * 0.75, 100, 0, 0.04], [x + larg * 0.75, 0, 0, m]]);
    }
    /* massa: duas passadas largas de desempenadeira, depois a lixa apaga as marcas */
    function emassar(el, f, lixa, quando) {
      const x = xDe(el), larg = 100 - x, z = zDe(el) + 5;
      $('svg', el).classList.add('em-faixas');
      tl.fromTo(el, { '--a': '0%' }, { '--a': '100%', duration: 0.24 }, quando)
        .fromTo(el, { '--b': '0%' }, { '--b': '100%', duration: 0.24 }, quando + 0.28)
        .fromTo(el, { '--marcas': 0.95 }, { '--marcas': 0.16, duration: 0.3 }, quando + 0.58);
      passar(f, quando, z, [[100, 25, 86], [x, 25, 94, 0.24], [x, 75, 86, 0.04], [100, 75, 94, 0.24]]);
      passar(lixa, quando + 0.6, z, [[x + larg * 0.3, 14, -14], [x + larg * 0.74, 34, 12, 0.08], [x + larg * 0.3, 54, -12, 0.08], [x + larg * 0.74, 74, 12, 0.08], [x + larg * 0.4, 92, -8, 0.06]]);
    }
    /* textura: a desempenadeira desce uma vez */
    function texturizar(el, f, quando) {
      const x = xDe(el);
      tl.fromTo($('svg', el), { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.7 }, quando);
      passar(f, quando, zDe(el) + 5, [[x + 10, 0, -7], [x + 10, 100, 7, 0.7]]);
    }
    function selos() {
      $$('.selo', painel).forEach((s, i) => tl.fromTo(s, { '--s': 0 }, { '--s': 1, duration: 0.16, ease: 'back.out(2)' }, i + 0.8));
    }
    tl.fromTo(giro, { rotationX: -12, rotationY: 38 }, { rotationX: -7, rotationY: 24, duration: 6 }, 0);
    return { tl, corte, camada, ferramenta, passar, descer, rolar, emassar, texturizar, selos };
  }

  function paredeDrywall(painel) {
    const o = obra(painel), { tl, camada } = o;
    const espatula = o.ferramenta('espatula'), desempenadeira = o.ferramenta('desempenadeira'), lixa = o.ferramenta('lixa');
    const pequena = o.ferramenta('desempenadeira', 26), fundo = o.ferramenta('rolo', 27, '--tinta:var(--branco)'), rolo = o.ferramenta('rolo', 19.6);
    /* 1: montantes, placa e parafusos */
    tl.fromTo($$('.montante', painel), { y: -520 }, { y: 0, duration: 0.3, stagger: 0.08, ease: 'power2.out' }, 0)
      .fromTo(camada('c-placa'), { '--z': 230, opacity: 0 }, { '--z': 12, opacity: 1, duration: 0.36, ease: 'power2.out' }, 0.3)
      .fromTo($$('.parafusos circle', painel), { attr: { r: 0 } }, { attr: { r: 4 }, duration: 0.05, stagger: 0.015 }, 0.64);
    /* 2: fita na junta, massa por cima da fita e dos parafusos */
    o.descer($('.fita', painel), 1.06, 0.34);
    o.descer($('.emassada', painel), 1.46, 0.36);
    tl.fromTo($$('.tampas circle', painel), { attr: { r: 0 } }, { attr: { r: 11 }, duration: 0.06, stagger: 0.02 }, 1.62);
    o.passar(espatula, 1.06, 18, [[34.1, 0, 7], [34.1, 98, 11, 0.34], [34.1, 98, 7, 0.02], [34.1, 0, 7, 0.04], [34.1, 98, 11, 0.36]]);
    o.emassar(camada('c-massa'), desempenadeira, lixa, 2.05);
    o.rolar(camada('c-fundo'), fundo, 3.08);
    o.rolar(camada('c-tinta'), rolo, 4.08);
    o.texturizar(camada('c-textura'), pequena, 5.08);
    o.selos();
    return tl;
  }

  function paredeAlvenaria(painel) {
    const o = obra(painel), { tl, camada } = o;
    const espatula = o.ferramenta('espatula'), desempenadeira = o.ferramenta('desempenadeira'), lixa = o.ferramenta('lixa');
    const pequena = o.ferramenta('desempenadeira', 26), fundo = o.ferramenta('rolo', 34, '--tinta:var(--branco)'), rolo = o.ferramenta('rolo', 19.6);
    /* 1: a espátula raspa em três descidas, a tinta velha cai e o mofo sai */
    tl.set([camada('a-velha'), $('.mofo', painel)], { visibility: 'visible' }, 0)
      .fromTo($('.falhas', painel), { opacity: 1 }, { opacity: 0, duration: 0.2 }, 0.1);
    $$('.a-velha path[data-c]', painel).forEach((l) => {
      const [x, y] = l.dataset.c.split(' ').map(Number), descida = Math.min(2, Math.floor(x / 120));
      tl.fromTo(l, { x: 0, y: 0, rotation: 0, opacity: 1 }, {
        x: (y * 3) % 50 - 25, y: 120 + (x * 7) % 90, rotation: (x + y) % 100 - 50, opacity: 0, svgOrigin: x + ' ' + y, duration: 0.26, ease: 'power1.in',
      }, 0.06 + descida * 0.23 + Math.min(1, y / 500 / o.corte) * 0.18);
    });
    o.passar(espatula, 0.06, 18, [[32, 2, 10], [32, 96, 14, 0.18], [59, 2, 10, 0.05], [59, 96, 14, 0.18], [86, 2, 10, 0.05], [86, 96, 14, 0.18]]);
    tl.fromTo($('.mofo', painel), { opacity: 1 }, { opacity: 0, duration: 0.3 }, 0.6);
    /* 2: a trinca abre, recebe massa e o buraco é refeito */
    tl.fromTo($('.fenda', painel), { attr: { 'stroke-width': 2.4 } }, { attr: { 'stroke-width': 8 }, duration: 0.18 }, 1.02);
    $$('.veda path', painel).forEach((v, i) => {
      const [quando, dur, resta] = i % 2 ? [1.44, 0.22, 0] : [1.24, 0.42, 1 - o.corte];
      tl.fromTo(v, { strokeDasharray: '1 1', strokeDashoffset: 1.02 }, { strokeDashoffset: resta, duration: dur }, quando).set(v, { strokeDashoffset: 0 }, quando + dur + 0.01);
    });
    tl.fromTo($('.remendo', painel), { scale: 0, svgOrigin: '252 330' }, { scale: 1, duration: 0.16, ease: 'power2.out' }, 1.72);
    o.passar(espatula, 1.24, 18, [[34, 0, 8], [28, 98, 12, 0.42], [75, 58 / o.corte, 10, 0.06], [77, 70 / o.corte, 14, 0.14]]);
    o.rolar(camada('a-fundo'), fundo, 2.08);
    o.emassar(camada('a-massa'), desempenadeira, lixa, 3.05);
    o.rolar(camada('a-tinta'), rolo, 4.08);
    o.texturizar(camada('a-textura'), pequena, 5.08);
    o.selos();
    return tl;
  }

  /* ---------- luz rasante ---------- */

  /* Só liga quando a seção se aproxima, para não pesar no carregamento. */
  function luzRasante() {
    const espera = new IntersectionObserver(([i]) => {
      if (i.isIntersecting) { espera.disconnect(); ligarLuz(); }
    }, { rootMargin: '300% 0px' });
    espera.observe($('.luz-parede'));
  }

  function ligarLuz() {
    const area = $('.luz-parede'), canvas = $('canvas', area), controle = $('#luz-posicao');
    const avisos = $$('.luz-avisos li').map((el) => ({ el, x: +el.dataset.x, y: +el.dataset.y }));
    const luz = window.Parede && Parede.luz(canvas);
    if (!luz) return;
    const alvo = { x: 0.14, y: 0.5 }, atual = { x: 0.02, y: 0.5 };
    let naMao = false, visivel = false, rodando = false;

    function quadro() {
      const k = calmo ? 1 : 0.16, dx = alvo.x - atual.x, dy = alvo.y - atual.y;
      atual.x += dx * k; atual.y += dy * k;
      const { l, a } = luz.tamanho();
      luz.estado.lampada = [atual.x * l, atual.y * a];
      luz.desenhar();
      avisos.forEach((v) => {
        const d = Math.hypot((v.x - atual.x) * l, (v.y - atual.y) * a * 0.8);
        v.el.style.setProperty('--o', (1 - trecho(d, l * 0.09 + 10, l * 0.17 + 20)).toFixed(2));
      });
      rodando = visivel && Math.abs(dx) + Math.abs(dy) > 0.0006;
      if (rodando) requestAnimationFrame(quadro);
    }
    const acordar = () => { if (!rodando && visivel) { rodando = true; requestAnimationFrame(quadro); } };
    const medir = () => { luz.medir(); acordar(); };

    area.addEventListener('pointermove', (ev) => {
      const c = area.getBoundingClientRect();
      naMao = true;
      alvo.x = limitar((ev.clientX - c.left) / c.width, 0.01, 0.99);
      alvo.y = limitar((ev.clientY - c.top) / c.height, 0.08, 0.92);
      controle.value = Math.round(alvo.x * 100);
      acordar();
    });
    controle.addEventListener('input', () => { naMao = true; alvo.x = limitar(controle.value / 100, 0.01, 0.99); alvo.y = 0.5; acordar(); });

    if (!calmo) {
      ScrollTrigger.create({
        trigger: area, start: 'top 80%', end: 'bottom 30%',
        onUpdate: (s) => {
          if (naMao) return;
          alvo.x = entre(0.05, 0.9, s.progress); alvo.y = 0.46 + 0.14 * Math.sin(s.progress * 7);
          controle.value = Math.round(alvo.x * 100);
          acordar();
        },
      });
    }
    new IntersectionObserver(([i]) => { visivel = i.isIntersecting; if (visivel) medir(); }, { rootMargin: '120px' }).observe(area);
    new ResizeObserver(medir).observe(area);
    canvas.addEventListener('parede:refazer', medir);
  }

  /* ---------- leque de serviços ---------- */

  function leque() {
    const area = $('.leque'), servicos = $$('.servico'), pedir = $('#pedir-servico');
    raiz.classList.add('com-leque');
    area.setAttribute('role', 'tablist');
    area.setAttribute('aria-label', 'Serviços');
    let atual = 3;

    const chapas = servicos.map((s, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chapa'; b.id = 'aba-' + s.id;
      b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', s.id);
      b.style.setProperty('--c', `var(--${s.dataset.cor})`);
      const nome = document.createElement('b'); nome.textContent = s.dataset.nome;
      b.append(nome, ...['100%', '72%', '46%', '24%'].map((k) => { const t = document.createElement('i'); t.style.setProperty('--k', k); return t; }));
      s.style.setProperty('--c', `var(--${s.dataset.cor})`);
      s.setAttribute('role', 'tabpanel'); s.setAttribute('aria-labelledby', b.id);
      b.addEventListener('click', () => escolher(i));
      area.append(b);
      return b;
    });

    /* As chapas longe da escolhida ficam mais juntas, como em um leque de verdade. */
    const angulo = (d) => Math.sign(d) * (Math.min(Math.abs(d), 3) + Math.max(Math.abs(d) - 3, 0) * 0.32);

    function escolher(n) {
      atual = n;
      chapas.forEach((b, i) => {
        const sim = i === n;
        b.style.setProperty('--i', angulo(i - n));
        b.style.zIndex = 20 - Math.abs(i - n);
        b.dataset.lado = i > n ? 'd' : 'e';
        b.setAttribute('aria-selected', sim);
        b.tabIndex = sim ? 0 : -1;
        servicos[i].classList.toggle('ativo', sim);
      });
    }
    area.addEventListener('keydown', (ev) => {
      const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
      const n = ev.key === 'Home' ? 0 : ev.key === 'End' ? chapas.length - 1 : passo ? (atual + passo + chapas.length) % chapas.length : null;
      if (n === null) return;
      ev.preventDefault(); escolher(n); chapas[n].focus({ preventScroll: true });
    });
    /* No celular, arrastar para o lado gira o leque. */
    let toque = null;
    area.addEventListener('pointerdown', (ev) => { toque = ev.pointerType === 'touch' ? ev.clientX : null; });
    area.addEventListener('pointerup', (ev) => {
      const dx = toque === null ? 0 : ev.clientX - toque;
      if (Math.abs(dx) > 36) escolher(limitar(atual - Math.sign(dx), 0, chapas.length - 1));
    });
    pedir.addEventListener('click', () => {
      const campo = $(`#pedido input[value="${servicos[atual].dataset.nome}"]`);
      if (campo && !campo.checked) { campo.checked = true; campo.dispatchEvent(new Event('input', { bubbles: true })); }
    });
    escolher(atual);

    if (calmo) return;
    area.classList.add('abrindo');
    ScrollTrigger.create({
      trigger: area, start: 'top 85%', end: 'top 22%',
      onUpdate: (s) => {
        area.classList.toggle('abrindo', s.progress < 1);
        area.style.setProperty('--abre', (0.03 + 0.97 * (1 - Math.pow(1 - s.progress, 2))).toFixed(3));
      },
    });
    area.style.setProperty('--abre', 0.03);
  }

  /* ---------- mapa: cada cidade recebe a sua cor ---------- */

  function mapa() {
    const formas = Object.fromEntries($$('.forma').map((f) => [f.dataset.cidade, f]));
    const cores = { picarras: 'verde', penha: 'azul', navegantes: 'amarelo', itajai: 'vermelho', bc: 'rosa' };
    Object.entries(formas).forEach(([id, f]) => f.addEventListener('click', () => trocarCor(cores[id])));
    if (calmo) return;
    const estreito = matchMedia('(max-width: 900px) and (min-height: 501px)').matches;
    $$('.cidade').forEach((li) => {
      const f = $('#m-' + li.dataset.cidade + ' .demao');
      f.style.setProperty('--falta', 1);
      ScrollTrigger.create({
        trigger: li, start: estreito ? 'top 96%' : 'top 86%', end: estreito ? 'top 66%' : 'top 42%',
        onUpdate: (s) => f.style.setProperty('--falta', (1 - s.progress).toFixed(3)),
      });
    });
  }

  /* ---------- mensagem do WhatsApp ---------- */

  function pedido() {
    const form = $('#pedido'), recado = $('#recado'), enviar = $('#enviar');
    const destino = enviar.getAttribute('href').split('?')[0];
    function escrever() {
      const d = new FormData(form), linhas = ['Olá, VRS! Vi o site e quero um orçamento.'];
      const qual = (d.get('qual') || '').trim(), nome = (d.get('nome') || '').trim();
      const servicos = d.getAll('servico').map((s) => (s === 'Outro' && qual) || s);
      $('.campo-outro').hidden = !$('#p-outro').checked;
      const itens = [];
      if (servicos.length) itens.push('Serviço: ' + servicos.join(', '));
      if (d.get('cidade')) itens.push('Cidade: ' + d.get('cidade'));
      if (d.get('estado')) itens.push('Parede hoje: ' + d.get('estado'));
      if (itens.length) linhas.push('', ...itens);
      if (nome) linhas.push('', 'Meu nome é ' + nome + '.');
      const texto = linhas.join('\n');
      recado.textContent = texto;
      enviar.href = destino + '?text=' + encodeURIComponent(texto);
    }
    form.addEventListener('input', escrever);
    form.addEventListener('submit', (ev) => { ev.preventDefault(); enviar.click(); });
    escrever();
  }

  /* ---------- avisos, links internos, topo e botão fixo ---------- */

  let relogio;
  function avisar(texto) {
    const a = $('.aviso');
    a.textContent = texto; a.hidden = false;
    clearTimeout(relogio); relogio = setTimeout(() => { a.hidden = true; }, 4200);
  }

  document.addEventListener('click', (ev) => {
    const link = ev.target.closest('a');
    if (!link) return;
    const href = link.getAttribute('href');
    const menu = link.closest('[popover]');
    if (menu) menu.hidePopover();
    if (href.includes('SEU-INSTAGRAM')) {
      ev.preventDefault();
      avisar('Falta colocar o Instagram da VRS no site.');
      return;
    }
    if (lenis && href.startsWith('#') && href.length > 1) {
      const alvo = $(href);
      if (!alvo) return;
      ev.preventDefault();
      lenis.scrollTo(alvo, { duration: 1.3, lock: true, onComplete: () => { alvo.tabIndex = -1; alvo.focus({ preventScroll: true }); } });
    }
  });

  function topoEBarra() {
    const topo = $('.topo'), barra = $('.barra'), visiveis = new Set();
    /* O topo ganha fundo assim que a abertura começa a sair, antes de o título passar por baixo dele. */
    new IntersectionObserver(([i]) => topo.classList.toggle('solido', !i.isIntersecting), { rootMargin: '-97% 0px 0px 0px' }).observe($('.hero'));
    const olho = new IntersectionObserver((itens) => {
      itens.forEach((i) => visiveis[i.isIntersecting ? 'add' : 'delete'](i.target));
      barra.hidden = visiveis.size > 0;
    });
    [$('.hero'), $('.contato'), $('.rodape')].forEach((el) => olho.observe(el));
  }

  /* Uma parte com erro não pode derrubar as outras. */
  [abertura, calmo ? null : textoPintado, etapas, luzRasante, leque, mapa, pedido, topoEBarra].forEach((f) => {
    if (!f) return;
    try { f(); } catch (erro) { console.error('Falha em ' + f.name + ':', erro); }
  });

  if (!calmo && document.fonts) document.fonts.ready.then(() => ScrollTrigger.refresh());
})();
