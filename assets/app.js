/* Nova FM 87,5 — app do site */
(() => {
  'use strict';

  /* ================= Configuração ================= */
  // Áudio pelo endereço medido da plataforma (mesmo som, com audiência por região/aparelho); se falhar, volta ao direto.
  const STREAM_DIRETO = 'https://radio.novafmsbs.com.br/stream';
  let STREAM = 'https://painel.novafmsbs.com.br/ouvir/novafm';
  const NOWPLAYING = '/api/nowplaying';
  const NOTICIAS = '/api/noticias';
  // Plataforma (servidor central das rádios): promoções, ganhadores e grade da Nova vêm daqui.
  const PLATAFORMA = 'https://plataforma-radio.novafmsbs.workers.dev';
  const API_APP = PLATAFORMA + '/api/r/novafm/app';
  const SITE = 'https://novafmsbs.com.br/';
  const NOME = 'Nova FM 87,5';
  const TITULO_ORIGINAL = document.title; // o título de SEO fica no HTML; o JS só troca enquanto toca
  const CORES = { laranja: '#FF8A1D', rosa: '#FF4D9D', vermelho: '#FF4D4D', verde: '#22C58B', azul: '#2EA6FF', roxo: '#7A5FFF', amarelo: '#FFC23D' };
  const PALETA = Object.values(CORES);
  const DIAS = ['semana', 'sabado', 'domingo'];

  /* ================= Utilitários ================= */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* modo privado */ } },
  };
  const reduzMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const iOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /android/i.test(navigator.userAgent);

  function getJSON(url, ms = 8000, opts = {}) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    return fetch(url, Object.assign({ cache: 'no-store' }, opts, { signal: ctrl.signal }))
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .finally(() => clearTimeout(t));
  }

  function urlSegura(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (/^(wa\.me|api\.whatsapp|www\.|instagram\.com)/i.test(u)) u = 'https://' + u;
    if (u.startsWith('/') && !u.startsWith('//')) return u;
    return /^https?:\/\//i.test(u) ? u : '';
  }

  let toastTimer = 0;
  function toast(msg, ms = 2600) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), ms);
  }

  function iniciais(nome, max = 2) {
    const ignora = ['de', 'da', 'do', 'das', 'dos', 'e'];
    const p = String(nome || '').split(/\s+/).filter((w) => w && !ignora.includes(w.toLowerCase()));
    if (p.length === 1) return p[0].length <= 3 && p[0] === p[0].toUpperCase() ? p[0] : p[0].slice(0, 2).toUpperCase();
    return p.slice(0, max).map((w) => w[0]).join('').toUpperCase();
  }
  function corPorNome(nome) {
    let h = 0;
    for (const c of norm(nome)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return PALETA[h % PALETA.length];
  }
  function wa(numero, texto) { return 'https://wa.me/' + numero + (texto ? '?text=' + encodeURIComponent(texto) : ''); }

  /* ================= Horário de São Bento do Sul ================= */
  const fmtSP = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function agoraSP() {
    const p = {};
    fmtSP.formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
    const dia = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday];
    return { dia, min: (+p.hour % 24) * 60 + +p.minute };
  }
  const chaveDia = (d) => (d === 0 ? 'domingo' : d === 6 ? 'sabado' : 'semana');
  const paraMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':'); return (+h || 0) * 60 + (+m || 0); };
  const hora = (hhmm) => { const [h, m] = String(hhmm).split(':'); const hh = String(+h % 24).padStart(2, '0'); return +m ? hh + 'h' + m : hh + 'h'; };
  const faixa = (s) => hora(s.inicio) + '–' + hora(s.fim);
  const horaAgora = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

  /* ================= Estado / dados ================= */
  const dados = {
    site: { whatsapp: '554736335401', portal_noticias: 'https://portalnovafmsbs.com.br', redes: [{ rede: 'instagram', usuario: 'novafm_sbs', link: 'https://instagram.com/novafm_sbs' }] },
    grade: { semana: [], sabado: [], domingo: [] },
    locutores: [],
  };
  const porNome = new Map();

  function locutor(nome) { return porNome.get(norm(nome)) || null; }
  function corDe(l) { return (l && CORES[l.cor]) || (l ? corPorNome(l.nome) : CORES.laranja); }
  function corPrograma(s) { const l = s && (s.apresentadores || []).map(locutor).find(Boolean); return l ? corDe(l) : CORES.laranja; }
  function nomesJuntos(lista) {
    const n = (lista || []).filter(Boolean);
    return n.length <= 1 ? (n[0] || '') : n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1];
  }
  function avatar(nome, extraClasse = '') {
    const l = locutor(nome);
    const cor = l ? corDe(l) : corPorNome(nome);
    // locutor cadastrado sem foto: usa a logo da Nova até a foto ser enviada pelo painel
    const foto = l && (urlSegura(l.foto) || '/img/locutores/sem-foto.webp');
    const dentro = foto ? '<img src="' + esc(foto) + '" alt="" loading="lazy" width="112" height="112">' : esc(iniciais(nome));
    return '<span class="avatar ' + extraClasse + '" style="--ac:' + cor + '" title="' + esc(nome) + '">' + dentro + '</span>';
  }
  // Capa do programa: a "Arte do programa" do painel; a do site só vale se a grade da plataforma não carregar.
  const ARTE_PROGRAMA = { 'a voz do brasil': '/img/programas/voz-do-brasil-capa.webp' };
  const capaDoPrograma = (s) => (s && (s.imagem || ARTE_PROGRAMA[norm(s.programa)])) || null;
  const LOGO = '/img/logo-mark.webp';

  function avatarLogo() { return '<span class="avatar logo"><img src="' + LOGO + '" alt="" width="64" height="64"></span>'; }

  function programaAgora() {
    const { dia, min } = agoraSP();
    const lista = dados.grade[chaveDia(dia)] || [];
    const atual = lista.find((s) => min >= paraMin(s.inicio) && min < paraMin(s.fim)) || null;
    let proximo = null;
    if (atual) {
      const i = lista.indexOf(atual);
      proximo = lista[i + 1] || (dados.grade[chaveDia((dia + 1) % 7)] || [])[0] || null;
    }
    return { atual, proximo, dia, min };
  }

  /* ================= Player =================
     Estados reais: parado → conectando → tocando ⇄ carregando; "erro" quando não conecta depois das tentativas.
     A interface só mostra "tocando" no evento 'playing' do áudio — nunca no clique. Um único <audio> no site inteiro. */
  let audio = $('#stream');
  let estado = 'parado';
  let tocando = false;          // o ouvinte quer ouvir (conectando, tocando ou carregando)
  let tentativas = 0;           // reconexões seguidas sem voltar a tocar
  let timerConexao = 0;
  const MAX_TENTATIVAS = 3;
  let errosSeguidos = 0;
  // Web Audio deixa o equalizador seguir a música de verdade. No iOS fica de fora: lá ele corta o som com a tela bloqueada.
  let actx = null, analisador = null, freq = null, usaAnalise = !iOS && !!(window.AudioContext || window.webkitAudioContext);

  const TEXTOS = {
    parado: { rotulo: 'Ouvir ao vivo', dica: 'Toque para ouvir', status: 'Pronta para tocar', aria: 'Ouvir ao vivo' },
    conectando: { rotulo: 'Conectando…', dica: 'Conectando ao estúdio…', status: 'Conectando…', aria: 'Parar a conexão' },
    tocando: { rotulo: 'Pausar', dica: 'Você está ouvindo ao vivo', status: 'Tocando ao vivo', aria: 'Pausar a rádio' },
    carregando: { rotulo: 'Carregando…', dica: 'Sinal oscilando, recuperando…', status: 'Carregando…', aria: 'Pausar a rádio' },
    erro: { rotulo: 'Tentar de novo', dica: 'Sem conexão com a rádio', status: 'Sem conexão', aria: 'Tentar conectar de novo' },
  };
  function setEstado(novo, detalhe) {
    estado = novo;
    tocando = novo === 'conectando' || novo === 'tocando' || novo === 'carregando';
    const t = TEXTOS[novo];
    const b = document.body.classList;
    Object.keys(TEXTOS).forEach((k) => b.toggle('estado-' + k, k === novo));
    b.toggle('tocando-on', tocando);
    $$('[data-play-label]').forEach((e) => { e.textContent = t.rotulo; });
    $$('[data-play]').forEach((el) => { if (!el.closest('#pcErro')) el.setAttribute('aria-label', t.aria); });
    $('#pcDica').textContent = t.dica;
    const st = $('#pcEstado');
    if (st.textContent !== t.status) st.textContent = t.status; // aria-live: só anuncia quando muda
    $('#pcErro').hidden = novo !== 'erro';
    if (detalhe) $('#pcErroTxt').textContent = detalhe;
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = tocando ? 'playing' : 'paused';
    atualizarTitulo();
    if (tocando) talvezAnimar();
  }

  function montarAnalise() {
    if (actx || !usaAnalise) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC();
      const fonte = actx.createMediaElementSource(audio);
      analisador = actx.createAnalyser();
      analisador.fftSize = 128;
      analisador.smoothingTimeConstant = 0.8;
      freq = new Uint8Array(analisador.frequencyBinCount);
      fonte.connect(analisador);
      analisador.connect(actx.destination);
    } catch (e) { usaAnalise = false; actx = null; analisador = null; }
  }

  function tocar(eTentativa) {
    if (!eTentativa) tentativas = 0;
    travado = 0;
    setEstado('conectando');
    if (usaAnalise) { audio.crossOrigin = 'anonymous'; montarAnalise(); if (actx && actx.state === 'suspended') actx.resume(); }
    audio.src = STREAM + '?t=' + Date.now(); // sempre pega o ao vivo, não o trecho antigo do buffer
    const p = audio.play();
    if (p && p.catch) p.catch((err) => {
      if (err && err.name === 'NotAllowedError') { pararAudio(); setEstado('parado'); toast('Toque no play para ouvir a Nova'); }
      // AbortError acontece ao trocar a fonte; os eventos 'error' e o tempo-limite tratam as falhas reais
    });
    clearTimeout(timerConexao);
    timerConexao = setTimeout(() => { if (estado === 'conectando') falhou(); }, 15000);
  }

  // Falhou ao conectar ou reconectar: tenta de novo algumas vezes; depois mostra o erro com "Tentar de novo".
  function falhou() {
    if (!tocando) return;
    if (++tentativas < MAX_TENTATIVAS) {
      setTimeout(() => { if (tocando) tocar(true); }, 1500 * tentativas);
      return;
    }
    pararAudio();
    setEstado('erro', navigator.onLine === false
      ? 'Você parece estar sem internet. Confira a conexão e tente de novo.'
      : 'Não foi possível conectar ao vivo agora. Tente de novo em instantes.');
  }

  function pararAudio() {
    clearTimeout(timerConexao);
    audio.pause();
    audio.removeAttribute('src'); // encerra a conexão: não gasta dados com a rádio pausada
    audio.load();
  }
  function pausar() { pararAudio(); setEstado('parado'); }

  const alternar = () => (tocando ? pausar() : tocar());
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-play]'); if (b) { e.preventDefault(); alternar(); } });

  function ligarEventos(el) {
    el.addEventListener('playing', () => {
      if (!tocando) return;
      clearTimeout(timerConexao); tentativas = 0; errosSeguidos = 0;
      setEstado('tocando');
    });
    el.addEventListener('waiting', () => { if (estado === 'tocando') setEstado('carregando'); });
    el.addEventListener('ended', () => { if (tocando) reconectar(); });
    el.addEventListener('error', () => {
      if (!tocando || !el.getAttribute('src')) return;
      // Duas falhas seguidas com o equalizador real: passa para um player simples (sem CORS) e segue tocando
      if (STREAM !== STREAM_DIRETO) { STREAM = STREAM_DIRETO; tocar(true); return; }   // endereço medido falhou: segue pelo direto
      if (++errosSeguidos >= 2 && usaAnalise) { usaAnalise = false; trocarElemento(); tocar(true); return; }
      falhou();
    });
  }
  function trocarElemento() {
    const novo = new Audio();
    novo.preload = 'none';
    novo.volume = audio.volume; novo.muted = audio.muted;
    try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) { /* ignora */ }
    actx = null; analisador = null;
    audio = novo;
    ligarEventos(audio);
  }
  ligarEventos(audio);

  /* Reconexão: só age se o áudio realmente travar por ~8s */
  let ultimoTempo = -1, travado = 0, reconectando = false, quedas = [];
  function reconectar() {
    if (!tocando || reconectando) return;
    reconectando = true; travado = 0;
    // Endereço medido caindo seguido (2 vezes em 1 min): segue pelo direto, que não passa pela plataforma
    quedas = quedas.filter((t) => Date.now() - t < 60000).concat(Date.now());
    if (quedas.length >= 2 && STREAM !== STREAM_DIRETO) STREAM = STREAM_DIRETO;
    if (estado === 'tocando') setEstado('carregando');
    audio.src = STREAM + '?r=' + Date.now();
    audio.play().catch(() => {});
    setTimeout(() => { reconectando = false; }, 5000);
    clearTimeout(timerConexao); // se não voltar a tocar, conta como tentativa
    timerConexao = setTimeout(() => { if (tocando && estado !== 'tocando') falhou(); }, 15000);
  }
  setInterval(() => {
    if (estado !== 'tocando' && estado !== 'carregando') { travado = 0; return; }
    if (reconectando) return;
    if (audio.readyState < 2 || audio.currentTime === ultimoTempo) { if (++travado >= 4) reconectar(); }
    else travado = 0;
    ultimoTempo = audio.currentTime;
  }, 2000);

  /* Volume e mudo (o iOS não permite volume pelo site) */
  (() => {
    const vol = $('#volume'), mudo = $('#mudo');
    if (iOS) vol.hidden = true;
    const salvo = store.get('nova_volume', 0.8);
    audio.volume = Math.min(1, Math.max(0, salvo));
    vol.value = Math.round(audio.volume * 100);
    const pinta = () => mudo.classList.toggle('mudo', audio.muted || audio.volume === 0);
    vol.addEventListener('input', () => { audio.volume = vol.value / 100; audio.muted = false; store.set('nova_volume', audio.volume); pinta(); });
    mudo.addEventListener('click', () => {
      audio.muted = !audio.muted;
      if (!audio.muted && audio.volume === 0) { audio.volume = 0.8; vol.value = 80; }
      mudo.setAttribute('aria-label', audio.muted ? 'Ativar som' : 'Silenciar');
      pinta();
    });
    pinta();
  })();

  /* Controles na tela de bloqueio */
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', () => { if (!tocando) tocar(); });
      navigator.mediaSession.setActionHandler('pause', () => { if (tocando) pausar(); });
      navigator.mediaSession.setActionHandler('stop', () => { if (tocando) pausar(); });
    } catch (e) { /* navegador sem suporte */ }
  }
  function metaSessao(titulo, artista) {
    if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: titulo || NOME, artist: artista || 'Você ouve, você gosta!', album: NOME,
        artwork: musicaAtual && musicaAtual.capa && musicaAtual.t === titulo ? [{ src: musicaAtual.capa, sizes: '600x600' }]
          : capaDoPrograma(programaAgora().atual) ? [{ src: capaDoPrograma(programaAgora().atual) }]
          : [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    } catch (e) { /* ignora */ }
  }

  /* Equalizador: usa o áudio real quando possível; anima só com a rádio tocando e a aba visível */
  const eq = $('#eq');
  const NBARRAS = 32;
  eq.innerHTML = '<i></i>'.repeat(NBARRAS);
  const barras = $$('i', eq);
  const suave = new Array(NBARRAS).fill(0);
  let quadro = 0, rodando = false;
  function repouso() { barras.forEach((b, i) => { b.style.height = (10 + 8 * Math.abs(Math.sin(i * 0.7))) + '%'; }); }
  function animar() {
    if (!tocando || document.hidden || reduzMovimento) { rodando = false; repouso(); return; }
    rodando = true; quadro++;
    let real = false;
    if (analisador && !audio.paused) {
      analisador.getByteFrequencyData(freq);
      let soma = 0; for (let k = 0; k < freq.length; k++) soma += freq[k];
      if (soma > 0) {
        real = true;
        for (let i = 0; i < NBARRAS; i++) {
          const idx = Math.min(freq.length - 1, Math.floor(Math.pow(i / NBARRAS, 1.4) * freq.length * 0.7) + 1);
          suave[i] = suave[i] * 0.5 + (freq[idx] / 255) * 0.5;
          barras[i].style.height = (8 + suave[i] * 92).toFixed(1) + '%';
        }
      }
    }
    if (!real && quadro % 3 === 0) {
      barras.forEach((b, i) => { b.style.height = (14 + (Math.sin((quadro + i * 9) / 9) * 0.5 + 0.5) * 55 + Math.random() * 18).toFixed(1) + '%'; });
    }
    requestAnimationFrame(animar);
  }
  repouso();
  function talvezAnimar() { if (tocando && !rodando && !document.hidden) requestAnimationFrame(animar); }
  document.addEventListener('visibilitychange', () => { talvezAnimar(); if (!document.hidden) buscarTocando(); });

  /* ================= Tocando agora ================= */
  let musicaAtual = null; // {t, a, h}
  let historico = store.get('nova_historico', []).filter((x) => x && x.t && Date.now() - (x.ts || 0) < 3 * 3600e3);

  function renderHistorico() {
    const ol = $('#historico');
    const vazio = !historico.length;
    ol.closest('.historico').hidden = vazio; // só aparece quando já tocou alguma música
    $('.hero-baixo').classList.toggle('so-no-ar', vazio);
    if (vazio) return;
    ol.innerHTML = historico.slice(0, 4).map((m) =>
      '<li><span class="hora">' + esc(m.h) + '</span><span class="musica"><b>' + esc(m.t) + '</b>' + (m.a ? '<span>' + esc(m.a) + '</span>' : '') + '</span></li>').join('');
  }

  function mostrar(tag, titulo, artista) {
    $$('[data-np-tag]').forEach((e) => { e.textContent = tag; });
    $$('[data-np-titulo]').forEach((e) => { e.textContent = titulo; });
    $$('[data-np-artista]').forEach((e) => { e.textContent = artista; });
    metaSessao(titulo, artista);
    atualizarTitulo();
  }
  function atualizarTitulo() {
    document.title = estado === 'tocando' && musicaAtual ? '▶ ' + musicaAtual.t + ' — ' + NOME : TITULO_ORIGINAL;
  }

  function modoPrograma() {
    const { atual } = programaAgora();
    const quem = atual && nomesJuntos(atual.apresentadores);
    mostrar('Você está ouvindo', atual ? atual.programa : NOME, quem ? 'com ' + quem : (atual && atual.descricao) || 'Você ouve, você gosta!');
  }

  function aplicarTocando(artista, titulo, extra) {
    titulo = (titulo || '').trim(); artista = (artista || '').trim();
    extra = extra || {};
    if (!titulo) {
      if (musicaAtual) { arquivar(musicaAtual); musicaAtual = null; }
      mostrarCapa(null);
      modoPrograma();
      return;
    }
    if (!musicaAtual || musicaAtual.t !== titulo || musicaAtual.a !== artista) {
      if (musicaAtual) arquivar(musicaAtual);
      musicaAtual = { t: titulo, a: artista, h: horaAgora(), ts: Date.now() };
    }
    musicaAtual.id = extra.id || null;
    // capa_programa: a plataforma mandou a arte do programa porque a música não tem capa; o site põe a do programa sozinho
    musicaAtual.capa = (!extra.capa_programa && urlSegura(extra.capa)) || null;
    musicaAtual.link = urlSegura(extra.link) || null;
    musicaAtual.fonte = extra.fonte || null;
    mostrarCapa(musicaAtual);
    mostrar('Tocando agora', titulo, artista || NOME);
  }

  /* Capa: a da música (Apple Music/Deezer, achada pela plataforma); sem ela, a do programa no ar; sem nenhuma, logo da Nova. */
  const LOGO_CAPA = '/img/logo-mark.webp';
  const capaImg = $('#pcCapa');
  capaImg.addEventListener('error', () => { if (!capaImg.src.endsWith(LOGO_CAPA)) { capaImg.src = LOGO_CAPA; capaImg.closest('.pc-capa').classList.remove('com-capa'); } });
  let capaMostrada = null;
  function mostrarCapa(m) {
    const programa = programaAgora().atual;
    const daMusica = (m && m.capa) || null;
    const capa = daMusica || capaDoPrograma(programa);
    const link = $('#npLink');
    if (m && m.link) {
      link.href = m.link;
      link.textContent = m.fonte === 'deezer' ? 'Ouvir no Deezer' : 'Ouvir no Apple Music';
      link.hidden = false;
    } else link.hidden = true;
    if (capa !== capaMostrada) {
      capaMostrada = capa;
      capaImg.src = capa || LOGO_CAPA;
      capaImg.alt = daMusica ? (m.id ? 'Capa de ' : '') + m.t : capa ? 'Arte do programa ' + programa.programa : '';
      capaImg.closest('.pc-capa').classList.toggle('com-capa', !!capa);
      const disco = $('.mini-disco');
      if (disco) { disco.classList.toggle('com-capa', !!capa); disco.style.backgroundImage = capa ? 'url("' + capa.replace(/"/g, '') + '")' : ''; }
    }
    renderNota(m);
  }

  /* ================= Pesquisa musical: "O quanto você gosta dessa música?" =================
     Um voto por música (dá para mudar). Quem vota pelo site entra com um id aleatório guardado só no navegador. */
  let notaDesligada = false;
  const votos = store.get('nova_votos', {});
  function idWeb() {
    let w = store.get('nova_wid', '');
    if (!/^[0-9a-f-]{36}$/.test(w)) {
      w = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
      store.set('nova_wid', w);
    }
    return w;
  }
  function textoResumo(r, minha) {
    if (!r || !r.total) return minha ? 'Obrigado! Você foi o primeiro a avaliar.' : '';
    const ouv = r.total === 1 ? '1 ouvinte avaliou' : r.total + ' ouvintes avaliaram';
    return (minha ? 'Obrigado! ' : '') + r.gostaram + '% gostaram · ' + ouv;
  }
  function marcarNota(nota) {
    $$('#pcNota [data-nota]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.nota === nota)));
  }
  let notaMusica = null;
  function renderNota(m) {
    const box = $('#pcNota');
    if (notaDesligada || !m || !m.id) { box.hidden = true; notaMusica = null; return; }
    box.hidden = false;
    if (notaMusica === m.id) return;
    notaMusica = m.id;
    const minha = votos[m.id] || null;
    marcarNota(minha);
    $('#pcNotaRes').textContent = '';
    getJSON(API_APP + '/avaliacao?musica_id=' + m.id + '&w=' + idWeb(), 8000).then((d) => {
      if (notaMusica !== m.id) return;
      $('#pcNotaRes').textContent = textoResumo(d.resumo, d.minha);
      if (d.minha) { marcarNota(d.minha); votos[m.id] = d.minha; }
    }).catch((e) => { if (/HTTP 403/.test(String(e && e.message))) { notaDesligada = true; box.hidden = true; } });
  }
  $('#pcNota').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nota]');
    if (!b || !notaMusica) return;
    const nota = +b.dataset.nota, id = notaMusica;
    marcarNota(nota);
    fetch(API_APP + '/avaliar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ w: idWeb(), musica_id: id, nota }) })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok) throw new Error(j.erro || 'erro');
        votos[id] = nota;
        const chaves = Object.keys(votos);
        if (chaves.length > 300) chaves.slice(0, chaves.length - 300).forEach((k) => delete votos[k]);
        store.set('nova_votos', votos);
        if (notaMusica === id) $('#pcNotaRes').textContent = textoResumo(j.resumo, nota);
      })
      .catch((err) => { marcarNota(votos[id] || null); toast(String(err.message || '').includes('não está tocando') ? 'Essa música já acabou. Avalie a próxima!' : 'Não deu para registrar agora. Tente de novo.'); });
  });
  function arquivar(m) {
    if (historico[0] && historico[0].t === m.t && historico[0].a === m.a) return;
    historico.unshift(m);
    historico = historico.slice(0, 6);
    store.set('nova_historico', historico);
    renderHistorico();
  }

  let buscando = false;
  function buscarTocando() {
    if (buscando || (document.hidden && !tocando)) return;
    buscando = true;
    getJSON(API_APP + '/tocando', 10000)
      .then((d) => { const m = (d && d.musica) || {}; aplicarTocando(m.artist, m.title, m); })
      .catch(() => getJSON(NOWPLAYING, 10000).then((d) => { const s = (d && d.now_playing && d.now_playing.song) || {}; aplicarTocando(s.artist, s.title); }))
      .catch(() => { if (!musicaAtual) modoPrograma(); })
      .finally(() => { buscando = false; });
  }

  /* ================= Programação ================= */
  let abaAtiva = null, chaveAtual = '';

  function renderGrade(dia) {
    abaAtiva = dia;
    $$('.abas button').forEach((b) => { const on = b.dataset.dia === dia; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    const lista = dados.grade[dia] || [];
    const ag = agoraSP();
    const hoje = chaveDia(ag.dia) === dia;
    if (!lista.length) { $('#grade').innerHTML = '<li><span class="p"><span>Programação indisponível no momento.</span></span></li>'; return; }
    // Hoje: mostra o programa no ar e os 3 seguintes; o resto fica atrás de "Ver a programação do dia".
    const iAgora = hoje ? lista.findIndex((s) => ag.min >= paraMin(s.inicio) && ag.min < paraMin(s.fim)) : -1;
    const recolher = hoje && !gradeAberta && iAgora >= 0 && lista.length > 4;
    $('#grade').innerHTML = lista.map((s, i) => {
      const ini = paraMin(s.inicio), fim = paraMin(s.fim);
      const agora = hoje && ag.min >= ini && ag.min < fim;
      const passou = hoje && ag.min >= fim;
      const oculto = recolher && (i < iAgora || i > iAgora + 3);
      const quem = nomesJuntos(s.apresentadores);
      const capa = capaDoPrograma(s);
      return '<li class="' + (agora ? 'agora' : passou ? 'passou' : '') + '"' + (oculto ? ' hidden' : '') + ' style="--ac:' + corPrograma(s) + '">' +
        '<span class="h">' + faixa(s) + '</span>' +
        '<div class="p"><b>' + esc(s.programa) + (agora ? ' <span class="tag-agora">No ar</span>' : '') + '</b>' +
        '<span>' + (quem ? '<span class="quem">' + esc(quem) + '</span> · ' : '') + esc(s.descricao || '') + '</span></div>' +
        '<img class="prog-capa' + (capa ? '' : ' logo') + '" src="' + esc(capa || LOGO) + '" alt="" width="64" height="64" loading="lazy">' + '</li>';
    }).join('');
    // capa que não carrega vira a logo, para a coluna continuar igual
    $$('#grade .prog-capa').forEach((img) => img.addEventListener('error', () => { img.src = LOGO; img.classList.add('logo'); }, { once: true }));
    $('#gradeTudo').hidden = !recolher;
  }
  let gradeAberta = false;
  $('#gradeTudo').addEventListener('click', () => { gradeAberta = true; renderGrade(abaAtiva); });

  $$('.abas button').forEach((b, i, todos) => {
    b.addEventListener('click', () => renderGrade(b.dataset.dia));
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const prox = todos[(i + (e.key === 'ArrowRight' ? 1 : todos.length - 1)) % todos.length];
      prox.focus(); prox.click();
    });
  });

  function renderNoAr() {
    const { atual, proximo, min } = programaAgora();
    if (!atual) { linksEstudio(null); return; }
    const cor = corPrograma(atual);
    const quem = atual.apresentadores || [];
    $('#noAr').style.setProperty('--ac', cor);
    const primeiro = quem.find((n) => locutor(n)) || quem[0];
    // com locutor, a foto dele; sem locutor, a capa do programa; sem capa, a logo
    const capa = capaDoPrograma(atual);
    $('#noArAvatar').innerHTML = primeiro ? avatar(primeiro)
      : capa ? '<span class="avatar arte"><img src="' + esc(capa) + '" alt="" width="64" height="64"></span>' : avatarLogo();
    $('#noArPrograma').textContent = atual.programa;
    $('#noArApresentador').textContent = quem.length ? 'com ' + nomesJuntos(quem) : (atual.descricao || 'Programação musical');
    $('#noArHorario').textContent = faixa(atual);
    const ini = paraMin(atual.inicio), fim = paraMin(atual.fim);
    $('#noArBarra').style.width = Math.max(2, Math.min(100, ((min - ini) / (fim - ini)) * 100)) + '%';
    $('#aSeguir').textContent = proximo ? 'A seguir: ' + proximo.programa + ' · ' + hora(proximo.inicio) : '';
    linksEstudio(atual.programa);
  }
  // Links de WhatsApp do estúdio: já levam o nome do programa no ar na mensagem
  function linksEstudio(programa) {
    const numero = dados.site.whatsapp;
    const no = programa ? ' no ' + programa : '';
    $$('[data-pedir]').forEach((a) => { a.href = wa(numero, 'Olá, Nova FM! Quero pedir uma música' + no + ': '); });
    $$('[data-recado]').forEach((a) => { a.href = wa(numero, 'Olá, estúdio da Nova FM! Estou ouvindo' + (programa ? ' o ' + programa : '') + ' pelo site e quero mandar um recado: '); });
  }

  /* ================= Locutores ================= */
  function rotuloDias(dias) {
    const k = dias.join(',');
    return { 'semana,sabado,domingo': 'Todos os dias', 'semana,sabado': 'Seg a Sáb', semana: 'Seg a Sex', sabado: 'Sáb', domingo: 'Dom', 'sabado,domingo': 'Sáb e Dom', 'semana,domingo': 'Seg a Sex e Dom' }[k] || '';
  }
  function programasDe(nome) {
    const k = norm(nome), mapa = new Map();
    DIAS.forEach((dia) => (dados.grade[dia] || []).forEach((s) => {
      if (!(s.apresentadores || []).some((n) => norm(n) === k)) return;
      const chave = s.programa + '|' + s.inicio + '|' + s.fim;
      if (!mapa.has(chave)) mapa.set(chave, { s, dias: [] });
      mapa.get(chave).dias.push(dia);
    }));
    return Array.from(mapa.values()).map(({ s, dias }) => ({ programa: s.programa, quando: rotuloDias(dias) + ' · ' + faixa(s) }));
  }
  function instagramURL(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (/^https?:\/\//i.test(v)) return v;
    return 'https://instagram.com/' + v.replace(/^@/, '').replace(/^.*instagram\.com\//i, '').replace(/\/$/, '');
  }
  function renderEquipe() {
    const { atual } = programaAgora();
    const noAr = new Set(((atual && atual.apresentadores) || []).map(norm));
    $('#equipe').innerHTML = dados.locutores.filter((l) => l.mostrar !== false).map((l) => {
      const progs = programasDe(l.nome).slice(0, 3);
      const ig = instagramURL(l.instagram);
      return '<article class="locutor" style="--ac:' + corDe(l) + '">' +
        (noAr.has(norm(l.nome)) ? '<span class="tag-agora"><i></i>No ar</span>' : '') +
        avatar(l.nome) +
        '<h3>' + esc(l.nome) + '</h3>' + (l.apelido ? '<span class="apelido">“' + esc(l.apelido) + '”</span>' : '') +
        '<ul>' + (progs.length ? progs.map((p) => '<li><b>' + esc(p.programa) + '</b><br>' + esc(p.quando) + '</li>').join('') : '<li>Equipe Nova FM</li>') + '</ul>' +
        (ig ? '<div class="redes-l"><a href="' + esc(ig) + '" target="_blank" rel="noopener" aria-label="Instagram de ' + esc(l.nome) + '"><svg><use href="#i-ig"/></svg></a></div>' : '') +
        '</article>';
    }).join('');
  }

  /* Atualiza tudo que depende do horário */
  function tique() {
    const { atual } = programaAgora();
    const chave = atual ? atual.programa + atual.inicio : '';
    renderNoAr();
    if (chave !== chaveAtual) {
      chaveAtual = chave;
      renderManchetes(); // troca o "No ar" quando muda o programa
      renderEquipe();
      if (abaAtiva) renderGrade(abaAtiva);
      if (!musicaAtual) modoPrograma();
    }
  }

  /* ================= Compartilhar ================= */
  $('#compartilhar').addEventListener('click', () => {
    const texto = musicaAtual ? 'Tô ouvindo "' + musicaAtual.t + '"' + (musicaAtual.a ? ' (' + musicaAtual.a + ')' : '') + ' na Nova FM 87,5 🎶' : 'Ouça a Nova FM 87,5 ao vivo 🎶';
    if (navigator.share) { navigator.share({ title: NOME, text: texto, url: SITE }).catch(() => {}); return; }
    const tudo = texto + ' ' + SITE;
    (navigator.clipboard ? navigator.clipboard.writeText(tudo) : Promise.reject(new Error('sem clipboard')))
      .then(() => toast('Link copiado! É só colar no WhatsApp.'))
      .catch(() => window.open('https://wa.me/?text=' + encodeURIComponent(tudo), '_blank', 'noopener'));
  });

  /* ================= Banner de campanha ================= */
  function carregarBanner() {
    getJSON('/content/banner.json').then((b) => {
      if (!b || !b.ativo || !b.texto) return;
      if (b.fim) { const fim = new Date(b.fim); if (!isNaN(fim) && Date.now() > fim.getTime()) return; }
      const chave = 'nova_banner_fechado';
      const id = norm(b.texto) + '|' + (b.fim || '');
      if (store.get(chave, '') === id) return;
      const el = $('#campanha');
      const cor = ['gradiente', 'laranja', 'azul', 'escuro'].includes(b.cor) ? b.cor : 'gradiente';
      const link = urlSegura(b.cta_link);
      el.className = 'campanha ' + cor;
      el.innerHTML = '<span>' + esc(b.texto) + '</span>' +
        (b.cta_texto && link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener">' + esc(b.cta_texto) + '</a>' : '') +
        '<button class="fechar" type="button" aria-label="Fechar aviso"><svg><use href="#i-close"/></svg></button>';
      el.hidden = false;
      $('.fechar', el).addEventListener('click', () => { el.hidden = true; store.set(chave, id); });
    }).catch(() => {});
  }

  /* ================= Notícias (portal) ================= */
  function tempoAtras(data) {
    const d = new Date(data); if (isNaN(d)) return '';
    const m = Math.round((Date.now() - d) / 60000);
    if (m < 60) return 'Há ' + Math.max(1, m) + ' min';
    const h = Math.round(m / 60); if (h < 24) return 'Há ' + h + 'h';
    const dd = Math.round(h / 24); return dd === 1 ? 'Ontem' : 'Há ' + dd + ' dias';
  }
  const fmtDia = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'America/Sao_Paulo' });
  function quandoFoi(iso) {
    const d = new Date(iso); if (isNaN(d)) return '';
    return Date.now() - d < 24 * 3600e3 ? tempoAtras(iso) : fmtDia.format(d).replace('.', '');
  }
  // Cartão de notícia: o título leva à matéria no portal; categoria e compartilhar ficam clicáveis por cima.
  function cartaoNoticia(n, tipo) {
    const link = urlSegura(n.link); if (!link) return '';
    const im = n.imagem || null;
    const grande = tipo === 'destaque' && im && urlSegura(im.grande);
    const src = im && (grande || urlSegura(im.url));
    const w = grande ? im.grandeLargura : im && im.largura, h = grande ? im.grandeAltura : im && im.altura;
    const foto = src ? '<div class="foto"><img src="' + esc(src) + '"' + (w && h ? ' width="' + (+w) + '" height="' + (+h) + '"' : '') + ' alt="' + esc((im && im.alt) || '') + '" loading="lazy" decoding="async"></div>' : '';
    const cat = n.categoria && n.categoria.nome
      ? (urlSegura(n.categoria.link) ? '<a class="cat" href="' + esc(urlSegura(n.categoria.link)) + '" target="_blank" rel="noopener">' + esc(n.categoria.nome) + '</a>' : '<span class="cat">' + esc(n.categoria.nome) + '</span>')
      : '';
    const data = n.data ? '<time datetime="' + esc(n.data) + '">' + esc(quandoFoi(n.data)) + '</time>' : '';
    const resumo = tipo !== 'compacta' && n.resumo ? '<p>' + esc(n.resumo) + '</p>' : '';
    const partilha = '<a class="compartilha" href="' + esc('https://wa.me/?text=' + encodeURIComponent(n.titulo + ' — ' + link)) + '" target="_blank" rel="noopener" aria-label="Compartilhar no WhatsApp: ' + esc(n.titulo) + '"><svg><use href="#i-wa"/></svg>Compartilhar</a>';
    return '<article class="noticia ' + tipo + '">' + foto + '<div class="corpo"><div class="meta">' + cat + data + '</div>' +
      '<h3><a href="' + esc(link) + '" target="_blank" rel="noopener">' + esc(n.titulo) + '</a></h3>' + resumo + partilha + '</div></article>';
  }
  function carregarNoticias() {
    const alvo = $('#noticiasConteudo');
    const portal = urlSegura(dados.site.portal_noticias) || 'https://portalnovafmsbs.com.br';
    $('#portalLink').href = portal;
    getJSON(NOTICIAS, 12000).then((d) => {
      const itens = ((d && d.itens) || []).filter((n) => n && n.titulo && urlSegura(n.link));
      if (!itens.length) throw new Error('sem notícias');
      const [principal, ...resto] = itens;
      alvo.innerHTML = '<div class="noticias-grid">' + cartaoNoticia(principal, 'destaque') +
        '<div class="noticias-lado">' + resto.slice(0, 3).map((n) => cartaoNoticia(n, 'compacta')).join('') + '</div></div>' +
        (resto.length > 3 ? '<div class="noticias-mais">' + resto.slice(3, 6).map((n) => cartaoNoticia(n, '')).join('') + '</div>' : '');
      alvo.querySelectorAll('.noticia .foto img').forEach((img) => img.addEventListener('error', () => img.closest('.foto').remove(), { once: true }));
      renderManchetes(itens);
    }).catch(() => {
      alvo.innerHTML = '<div class="vazio"><b>Não conseguimos carregar as notícias agora</b>Acompanhe as notícias da região direto no <a href="' + esc(portal) + '" target="_blank" rel="noopener" style="color:#6cc1ff;text-decoration:underline">Portal Nova Mais</a>.</div>';
    }).finally(() => alvo.setAttribute('aria-busy', 'false'));
  }

  /* Letreiro: "No ar" (da grade) + manchetes do portal. Só existe com notícias reais; a segunda cópia serve
     apenas para o giro contínuo e fica fora do leitor de tela e do Tab. */
  let manchetes = [];
  function itemNoAr() {
    const { atual } = programaAgora();
    if (!atual) return '';
    const quem = nomesJuntos(atual.apresentadores || []);
    return '<li class="m-vivo"><a href="#inicio"><b>No ar</b>' + esc(atual.programa + (quem ? ' com ' + quem : '')) + '</a></li>';
  }
  function renderManchetes(itens) {
    if (itens) manchetes = itens.slice(0, 7);
    const sec = $('#manchetes'), trilho = $('#manchetesTrilho');
    if (!sec || !manchetes.length) return;
    const lis = itemNoAr() + manchetes.map((n) => '<li><a href="' + esc(urlSegura(n.link)) + '" target="_blank" rel="noopener">' +
      (n.categoria && n.categoria.nome ? '<b>' + esc(n.categoria.nome) + '</b>' : '') + esc(n.titulo) + '</a></li>').join('');
    const dup = lis.replace(/<li( class="m-vivo")?>/g, (m, c) => '<li class="dup' + (c ? ' m-vivo' : '') + '" aria-hidden="true">').replace(/<a /g, '<a tabindex="-1" ');
    trilho.innerHTML = lis + dup;
    sec.hidden = false;
    trilho.style.setProperty('--dur', Math.max(30, Math.round(trilho.scrollWidth / 2 / 55)) + 's'); // ~55 px/s
  }
  $('#manchetesPausa').addEventListener('click', (e) => {
    const p = $('#manchetes').classList.toggle('pausado');
    e.currentTarget.setAttribute('aria-pressed', String(p));
  });

  /* ================= Redes sociais ================= */
  const REDES = {
    instagram: { nome: 'Instagram', icone: 'i-ig', url: (u) => 'https://instagram.com/' + u, txt: 'Bastidores, promoções, sorteios e os locutores no dia a dia.' },
    facebook: { nome: 'Facebook', icone: 'i-fb', url: (u) => 'https://facebook.com/' + u, txt: 'Novidades, eventos e recados da Nova para a região.' },
    youtube: { nome: 'YouTube', icone: 'i-yt', url: (u) => 'https://youtube.com/@' + u, txt: 'Entrevistas, ao vivos e os melhores momentos da programação.' },
    tiktok: { nome: 'TikTok', icone: 'i-tt', url: (u) => 'https://tiktok.com/@' + u, txt: 'Os cortes mais divertidos do estúdio da Nova.' },
  };
  function renderRedes() {
    const redes = (dados.site.redes || []).filter((r) => REDES[r.rede] && r.usuario);
    if (!redes.length) return; // mantém o card do Instagram que já vem no HTML
    $('#redesLista').innerHTML = redes.map((r) => {
      const def = REDES[r.rede];
      const u = String(r.usuario).replace(/^@/, '');
      const link = urlSegura(r.link) || def.url(u);
      return '<a class="rede ' + r.rede + '" href="' + esc(link) + '" target="_blank" rel="noopener"><span class="ri"><svg><use href="#' + def.icone + '"/></svg></span>' +
        '<span class="rt"><small>' + def.nome + '</small><b>@' + esc(u) + '</b><span>' + def.txt + '</span></span>' +
        '<span class="btn btn-primario">Seguir<svg><use href="#i-arrow"/></svg></span></a>';
    }).join('');
  }

  /* ================= Apoiadores ================= */
  function cartaoApoio(it, dup) {
    const nome = typeof it === 'string' ? it : (it.nome || '');
    if (!nome) return '';
    const link = urlSegura(it.link);
    const logo = urlSegura(it.logo);
    const sigla = logo ? '<span class="sigla"><img src="' + esc(logo) + '" alt="" loading="lazy"></span>' : '';
    const corpo = sigla + '<span class="nome">' + esc(nome) + '</span>' + (link ? '<svg class="ext"><use href="#i-arrow"/></svg>' : '');
    const attrs = ' style="--ac:' + corPorNome(nome) + '"' + (dup ? ' aria-hidden="true" tabindex="-1"' : '');
    return link ? '<a class="apoio' + (dup ? ' dup' : '') + '" href="' + esc(link) + '" target="_blank" rel="noopener"' + attrs + '>' + corpo + '</a>'
      : '<div class="apoio' + (dup ? ' dup' : '') + '"' + attrs + '>' + corpo + '</div>';
  }
  function renderApoiadores(itens) {
    itens = itens.filter((i) => i && (i.nome || typeof i === 'string'));
    if (!itens.length) { $('#apoiadores').hidden = true; return; }
    $('#apoioGrade').innerHTML = itens.map((x) => cartaoApoio(x)).join('');
  }
  function carregarApoiadores() {
    const doSite = () => getJSON('/content/apoiadores.json').then((d) => (d && d.itens) || []);
    getJSON(API_APP + '/anunciantes', 8000)
      .then((d) => {
        const lista = ((d && d.anunciantes) || []).map((a) => ({ nome: a.nome, link: a.link || '', logo: a.logo && a.logo.startsWith('/') ? PLATAFORMA + a.logo : a.logo || '' }));
        return lista.length ? lista : doSite();
      })
      .catch(doSite)
      .then(renderApoiadores)
      .catch(() => { $('#apoiadores').hidden = true; });
  }

  /* ================= Enquete da Nova (ao lado das promoções) =================
     Mesma enquete do app. Quem vota pelo site entra com o id aleatório do navegador (sem moedas). */
  let enqueteSite = null;
  function cartaoEnqueteHTML(e) {
    const r = e.resultado, votou = e.votou;
    const total = r ? r.total || 0 : 0;
    const corpoOps = votou == null
      ? '<div class="enq-opcoes">' + e.opcoes.map((o, i) => '<button class="btn enq-op" type="button" data-enq-op="' + i + '">' + esc(o) + '</button>').join('') + '</div>'
      : '<div class="enq-result">' + e.opcoes.map((o, i) => {
        const n = r ? r.votos[i] || 0 : 0, pct = total ? Math.round((n / total) * 100) : 0;
        return '<div class="enq-barra' + (i === votou ? ' minha' : '') + '"><div class="enq-rot"><span>' + esc(o) + (i === votou ? ' <small>(seu voto)</small>' : '') + '</span>' +
          (r ? '<b>' + pct + '%</b>' : '') + '</div>' + (r ? '<div class="enq-trilho"><i style="width:' + pct + '%"></i></div>' : '') + '</div>';
      }).join('') + '<p class="enq-total">' + (r ? (total === 1 ? '1 voto' : total + ' votos') + ' até agora' : 'Voto registrado! O resultado sai no ar.') + '</p></div>';
    return '<article class="promo-card enquete-card" aria-labelledby="enqPergunta"><span class="pc-ic enq-ic" aria-hidden="true"><svg><use href="#i-chart"/></svg></span>' +
      '<span class="kicker">Enquete da Nova</span><h3 id="enqPergunta">' + esc(e.pergunta) + '</h3>' + corpoOps +
      '<p class="enq-app">No app da Nova, cada voto vale moedas. <a href="#app">Baixar o app</a></p></article>';
  }
  function renderEnqueteSite() {
    const alvo = $('#promoCards');
    const velho = $('#enqueteSite', alvo);
    if (velho) velho.remove();
    if (!enqueteSite) return;
    const caixa = document.createElement('div');
    caixa.id = 'enqueteSite';
    caixa.className = 'enquete-vaga';
    caixa.innerHTML = cartaoEnqueteHTML(enqueteSite);
    alvo.append(caixa);
  }
  function carregarEnquete() {
    getJSON(API_APP + '/enquete?w=' + idWeb(), 8000)
      .then((d) => { enqueteSite = (d && d.enquete) || null; renderEnqueteSite(); })
      .catch(() => {});
  }
  $('#promoCards').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-enq-op]');
    if (!b || !enqueteSite) return;
    const opcao = +b.dataset.enqOp, id = enqueteSite.id;
    $$('[data-enq-op]').forEach((x) => { x.disabled = true; });
    fetch(API_APP + '/votar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ w: idWeb(), enquete: id, opcao }) })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok) throw new Error(j.erro || 'erro');
        enqueteSite = j.enquete || Object.assign({}, enqueteSite, { votou: opcao });
        renderEnqueteSite();
      })
      .catch((err) => { toast(err.message && err.message !== 'erro' ? err.message : 'Não deu para votar agora. Tente de novo.'); carregarEnquete(); });
  });

  /* ================= Promoções (dentro do site) ================= */
  const dlg = $('#promo');
  const corpo = $('#promoCorpo');
  // todas = promoções abertas; lista = as que dá para participar agora (geral, ou do programa que está no ar)
  let promo = { programa: null, todas: [], lista: [], horario: { inicio: '08:00', fim: '21:00' }, ts: 0, erro: false };
  let escolhida = null;

  function carregarPromos(forcar) {
    if (!forcar && promo.ts && Date.now() - promo.ts < 60000) return Promise.resolve(promo);
    return getJSON(API_APP + '/promocoes').then((p) => {
      const programa = (p && p.programa) || null;
      const todas = ((p && p.promocoes) || []).filter((x) => x && x.id && x.nome);
      // o servidor já diz o que está aberto agora (horário das promoções + programa ao vivo no ar)
      const lista = todas.filter((x) => x.aberta_agora);
      const horario = (p && p.horario) || promo.horario;
      promo = { programa, todas, lista, horario, ts: Date.now(), erro: false };
      return promo;
    }).catch(() => { promo = Object.assign({}, promo, { programa: null, todas: [], lista: [], ts: Date.now(), erro: true }); return promo; });
  }

  const janelaPromo = () => 'das ' + hora(promo.horario.inicio) + ' às ' + hora(promo.horario.fim);
  const arte = (x) => (x.imagem && /^\/img\/\d+$/.test(x.imagem) ? PLATAFORMA + x.imagem : '');
  // Horário do programa de uma promoção, tirado da grade real do site (ex.: "10h–12h")
  function horarioDoPrograma(nome) {
    for (const dia of DIAS) { const s = (dados.grade[dia] || []).find((x) => norm(x.programa) === norm(nome)); if (s) return faixa(s); }
    return '';
  }
  function renderPromoSecao() {
    renderPromoCartoes();
    renderEnqueteSite();
  }
  function renderPromoCartoes() {
    const alvo = $('#promoCards');
    if (promo.erro) {
      alvo.innerHTML = '<div class="vazio"><b>Promoções indisponíveis no momento</b>O sistema de promoções não respondeu agora.<br><button class="btn" type="button" id="promoSecDeNovo" style="margin-top:12px">Tentar de novo</button></div>';
      $('#promoSecDeNovo').addEventListener('click', () => carregarPromos(true).then(sinalizarPromos));
      return;
    }
    if (!promo.todas.length) {
      alvo.innerHTML = '<div class="vazio"><b>Nenhuma promoção aberta agora</b>As próximas promoções são anunciadas no ar e no Instagram @novafm_sbs. Fica ligado na Nova!</div>';
      return;
    }
    alvo.innerHTML = promo.todas.map((x) => {
      const agora = promo.lista.some((y) => y.id === x.id);
      const horario = x.escopo === 'programa' ? horarioDoPrograma(x.programa) : '';
      const quando = x.escopo === 'programa'
        ? 'Participe durante o ' + esc(x.programa) + (horario ? ' (' + horario + ')' : '')
        : 'Participe durante a programação ao vivo, ' + janelaPromo();
      const chance = x.modo === 'cartela'
        ? 'Quanto mais dias você participar, mais chances de ganhar'
        : 'Todos os participantes têm a mesma chance';
      return '<article class="promo-card">' + (arte(x) ? '<img class="pc-arte" src="' + esc(arte(x)) + '" alt="" loading="lazy">' : '<span class="pc-ic"><svg><use href="#i-gift"/></svg></span>') +
        '<h3>' + esc(x.nome) + '</h3>' +
        (x.premio ? '<p class="premio"><small>Prêmio</small>' + esc(x.premio) + '</p>' : '') +
        '<ul><li><svg><use href="#i-clock"/></svg><span>' + quando + '</span></li><li><svg><use href="#i-check"/></svg><span>' + chance + '</span></li></ul>' +
        '<div class="acoes-pc">' + (agora
          ? '<button class="btn btn-primario" type="button" data-promo-abrir data-promo-id="' + (+x.id) + '">Participar agora</button><span class="status-pc aberta">● Aberta agora</span>'
          : '<span class="status-pc">' + (x.escopo === 'programa' ? 'Abre durante o ' + esc(x.programa) : 'Abre com a programação ao vivo, às ' + hora(promo.horario.inicio)) + '</span>') + '</div></article>';
    }).join('');
  }

  // Últimos ganhadores (o servidor já devolve o nome abreviado, ex.: "Maria S.")
  function carregarGanhadores() {
    getJSON(API_APP + '/sorteados?limite=6').then((d) => {
      const lista = ((d && d.sorteados) || []).filter((g) => g && g.nome);
      if (!lista.length) return;
      $('#listaGanhadores').innerHTML = lista.map((g) => {
        // a plataforma manda milissegundos; o sistema antigo mandava "AAAA-MM-DD HH:MM:SS" (UTC)
        const dt = g.quando ? new Date(typeof g.quando === 'number' ? g.quando : String(g.quando).replace(' ', 'T') + 'Z') : null;
        const data = dt && !isNaN(dt) ? dt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';
        return '<li><span class="trofeu"><svg><use href="#i-trophy"/></svg></span><span><b>' + esc(g.nome) + '</b><span>' +
          esc([g.premio || g.promocao, data].filter(Boolean).join(' · ')) + '</span></span></li>';
      }).join('');
      $('#ganhadores').hidden = false;
    }).catch(() => {});
  }

  function sinalizarPromos() {
    renderPromoSecao();
    const tem = promo.lista.length > 0;
    $$('.promo-dot').forEach((d) => { d.hidden = !tem; });
    const aviso = $('#avisoPromo');
    if (!tem || dlg.open) { aviso.hidden = true; return; }
    const hoje = new Date().toISOString().slice(0, 10);
    const id = hoje + '|' + promo.lista.map((x) => x.id).join(',');
    if (store.get('nova_aviso_promo', '') === id) return;
    $('#avisoPromoNome').textContent = promo.lista.length === 1 ? promo.lista[0].nome : promo.lista.length + ' promoções abertas agora';
    aviso.hidden = false;
    const dispensar = () => { aviso.hidden = true; store.set('nova_aviso_promo', id); };
    $('#avisoPromoFechar').onclick = dispensar;
    aviso.querySelector('[data-promo-abrir]').onclick = dispensar;
  }

  function icone(nome) { return '<svg><use href="#' + nome + '"/></svg>'; }

  function telaCarregando() { corpo.innerHTML = '<div class="carregando"><i></i>Buscando promoções no ar…</div>'; }
  function telaEstado(classe, ic, titulo, texto, botao) {
    corpo.innerHTML = '<div class="estado ' + classe + '"><div class="ei">' + icone(ic) + '</div><h3>' + titulo + '</h3><p>' + texto + '</p>' + (botao || '') + '</div>';
  }
  function telaPromo() {
    if (promo.erro) {
      telaEstado('', 'i-gift', 'Promoções indisponíveis', 'O sistema de promoções não respondeu agora. Tente de novo em instantes.', '<button class="btn btn-primario" type="button" id="promoDeNovo">Tentar de novo</button>');
      $('#promoDeNovo').addEventListener('click', () => { telaCarregando(); carregarPromos(true).then(() => { sinalizarPromos(); telaPromo(); }); });
      return;
    }
    if (!promo.lista.length) {
      const prog = promo.programa;
      const texto = prog ? 'Nenhuma promoção aberta no ' + esc(prog) + ' agora. Fica ligado na Nova: quando abrir, ela aparece aqui!'
        : 'As promoções acontecem durante a programação ao vivo, ' + janelaPromo() + '. Volte mais tarde!';
      telaEstado('', 'i-gift', 'Nada rolando agora', texto, tocando ? '' : '<button class="btn btn-primario" type="button" data-play><svg class="ic-play"><use href="#i-play"/></svg><svg class="ic-pause"><use href="#i-pause"/></svg>Ouvir a Nova enquanto isso</button>');
      return;
    }
    if (promo.lista.length === 1) { escolhida = promo.lista[0]; telaFormulario(); return; }
    telaLista();
  }

  function telaLista() {
    corpo.innerHTML = '<h3 id="promoTitulo">Escolha a promoção</h3><p class="sub">Toque na que você quer participar.</p><div class="promo-lista">' +
      promo.lista.map((x, i) => '<button class="promo-item" type="button" data-i="' + i + '"><span class="pi">' + icone('i-gift') + '</span><span><b>' + esc(x.nome) + '</b>' +
        (x.premio ? '<span>' + esc(x.premio) + '</span>' : x.escopo === 'geral' ? '<span>Promoção geral da Nova</span>' : '') + '</span><svg class="seta"><use href="#i-arrow"/></svg></button>').join('') + '</div>';
    $$('.promo-item', corpo).forEach((b) => b.addEventListener('click', () => { escolhida = promo.lista[+b.dataset.i]; telaFormulario(); }));
  }

  // Campos extras que a promoção pede (o servidor confere de novo; aqui é só para ajudar a preencher).
  const EXTRAS = {
    bairro: [['bairro', 'Seu bairro', 'address-level3', 60], ['cidade', 'Sua cidade', 'address-level2', 60]],
    email: [['email', 'Seu e-mail', 'email', 120, 'email']],
    nascimento: [['nascimento', 'Data de nascimento (dd/mm/aaaa)', 'bday', 10, 'text', 'numeric']],
    cpf: [['cpf', 'CPF', 'off', 14, 'text', 'numeric']],
    endereco: [['cep', 'CEP', 'postal-code', 9, 'text', 'numeric'], ['endereco', 'Rua', 'address-line1', 120], ['numero', 'Número', 'off', 10], ['complemento', 'Complemento', 'address-line2', 60]],
  };
  function camposExtras(c) {
    c = c || {};
    const pedidos = Object.keys(c).filter((k) => EXTRAS[k]);
    if (c.endereco && !c.bairro) pedidos.unshift('bairro'); // endereço completo também pede bairro e cidade
    const vistos = new Set();
    return pedidos.flatMap((k) => EXTRAS[k].map((f) => ({ f, obrig: c[k] === 'obrigatorio' || (k === 'bairro' && c.endereco === 'obrigatorio') })))
      .map(({ f, obrig }) => ({ f, obrig: obrig && f[0] !== 'complemento' }))
      .filter(({ f }) => !vistos.has(f[0]) && vistos.add(f[0]));
  }
  function telaFormulario() {
    const salvo = store.get('nova_participante', null);
    const extras = camposExtras(escolhida.campos);
    corpo.innerHTML =
      '<h3 id="promoTitulo">Participe do sorteio</h3><p class="sub">Leva 10 segundos. Boa sorte!</p>' +
      '<div class="escolhida"><div><small>Concorrendo em</small><b>' + esc(escolhida.nome) + '</b>' + (escolhida.premio ? '<br><span class="sub">' + esc(escolhida.premio) + '</span>' : '') + '</div>' +
      (promo.lista.length > 1 ? '<button type="button" id="trocar">trocar</button>' : '') + '</div>' +
      '<form id="formPromo" novalidate>' +
      '<label class="campo"><span>Seu nome</span><input id="fNome" name="nome" autocomplete="name" placeholder="Como te chamam no ar" maxlength="60" required><small class="erro" id="eNome"></small></label>' +
      '<label class="campo"><span>Seu WhatsApp com DDD</span><input id="fFone" name="whatsapp" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="(47) 99999-9999" maxlength="16" required><small class="erro" id="eFone"></small></label>' +
      extras.map(({ f, obrig }) => '<label class="campo"><span>' + esc(f[1]) + (obrig ? '' : ' <small>(opcional)</small>') + '</span><input data-extra="' + f[0] + '" name="' + f[0] + '" autocomplete="' + f[2] + '" maxlength="' + f[3] + '"' +
        (f[4] ? ' type="' + f[4] + '"' : '') + (f[5] ? ' inputmode="' + f[5] + '"' : '') + (obrig ? ' required' : '') + '></label>').join('') +
      (escolhida.regulamento ? '<details class="regulamento"><summary>Ler o regulamento</summary><p>' + esc(escolhida.regulamento).replace(/\n/g, '<br>') + '</p></details>' : '') +
      '<label class="check"><input type="checkbox" id="fOk"><span>Autorizo a Nova FM a usar meu nome e WhatsApp para contato sobre este sorteio.<small>Seu número só é usado para avisar se você ganhar e nunca é repassado a terceiros. Você pode pedir a remoção quando quiser (LGPD).</small></span></label>' +
      '<label class="check"><input type="checkbox" id="fMarketing"><span>Quero receber novidades e promoções da Nova pelo WhatsApp <small>(opcional)</small></span></label>' +
      '<label class="check"><input type="checkbox" id="fLembrar"' + (salvo || !store.get('nova_nao_lembrar', false) ? ' checked' : '') + '><span>Lembrar meus dados neste aparelho</span></label>' +
      '<small class="erro" id="eGeral" role="alert"></small><button class="btn btn-primario btn-enviar" type="submit" id="fEnviar" disabled>Participar</button></form>';
    const nome = $('#fNome'), fone = $('#fFone'), ok = $('#fOk'), enviar = $('#fEnviar');
    if (salvo) { nome.value = salvo.nome || ''; fone.value = mascara(salvo.fone || ''); }
    const digitos = () => fone.value.replace(/\D/g, '');
    const obrigatorios = $$('[data-extra][required]', corpo);
    const valida = () => { enviar.disabled = !(nome.value.trim().length >= 2 && digitos().length >= 10 && ok.checked && obrigatorios.every((i) => i.value.trim())); };
    obrigatorios.forEach((i) => i.addEventListener('input', valida));
    fone.addEventListener('input', () => { fone.value = mascara(fone.value); valida(); });
    nome.addEventListener('input', valida); ok.addEventListener('change', valida);
    if ($('#trocar')) $('#trocar').addEventListener('click', telaLista);
    valida();
    if (!salvo && !('ontouchstart' in window)) nome.focus();

    $('#formPromo').addEventListener('submit', (e) => {
      e.preventDefault();
      const nomeOk = nome.value.trim().length >= 2, foneOk = digitos().length >= 10;
      nome.setAttribute('aria-invalid', !nomeOk); fone.setAttribute('aria-invalid', !foneOk);
      $('#eNome').textContent = nomeOk ? '' : 'Digite seu nome.';
      $('#eFone').textContent = foneOk ? '' : 'Número incompleto — confira o DDD.';
      if (!nomeOk || !foneOk || !ok.checked) return;
      const lembrar = $('#fLembrar').checked;
      if (lembrar) { store.set('nova_participante', { nome: nome.value.trim(), fone: digitos() }); store.set('nova_nao_lembrar', false); }
      else { try { localStorage.removeItem('nova_participante'); } catch (er) { /* ignora */ } store.set('nova_nao_lembrar', true); }
      enviar.disabled = true; enviar.textContent = 'Enviando…';
      const corpoReq = { nome: nome.value.trim(), whatsapp: digitos(), promocao_id: escolhida.id, consentimento: true, origem: 'site', marketing: $('#fMarketing').checked };
      $$('[data-extra]', corpo).forEach((i) => { if (i.value.trim()) corpoReq[i.dataset.extra] = i.value.trim(); });
      fetch(API_APP + '/participar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpoReq) })
        .then((r) => r.json().catch(() => ({})).then((j) => { if (!r.ok) throw new Error(j.erro || 'Não foi possível enviar agora.'); return j; }))
        .then((j) => {
          telaEstado('ok', 'i-check', 'Você está concorrendo!', esc(j.mensagem || 'Sua participação em ' + escolhida.nome + ' foi registrada.') + '<br><b>' + esc(corpoReq.nome) + '</b>, boa sorte! 🍀',
            promo.lista.length > 1 ? '<button class="btn" type="button" id="outra">Participar de outra</button>' : '<button class="btn" type="button" data-promo-fechar>Voltar para a rádio</button>');
          if ($('#outra')) $('#outra').addEventListener('click', telaLista);
        })
        .catch((er) => {
          enviar.disabled = false; enviar.textContent = 'Participar';
          $('#eGeral').textContent = er.message === 'Failed to fetch' ? 'Sem conexão. Tente de novo.' : er.message;
        });
    });
  }
  function mascara(v) {
    const d = String(v).replace(/\D/g, '').slice(0, 11);
    if (!d) return '';
    if (d.length <= 2) return '(' + d;
    const corte = d.length === 10 ? 6 : 7; // fixo (47) 3633-5401 · celular (47) 99999-9999
    return '(' + d.slice(0, 2) + ') ' + d.slice(2, corte) + (d.length > corte ? '-' + d.slice(corte) : '');
  }

  function abrirPromo(id) {
    if (dlg.open) return;
    $('#avisoPromo').hidden = true;
    fecharMenu();
    dlg.showModal();
    if (!(history.state && history.state.promo)) history.pushState({ promo: 1 }, '', '#promocoes');
    telaCarregando();
    carregarPromos(true).then(() => {
      sinalizarPromos();
      const alvo = id && promo.lista.find((x) => x.id === id);
      if (alvo) { escolhida = alvo; telaFormulario(); } else telaPromo();
    });
  }
  // Fechou pela tela (X, Esc, fundo): desfaz o #promocoes. Se o navegador ignorar o back(), limpa o endereço.
  dlg.addEventListener('close', () => {
    if (!(history.state && history.state.promo)) return;
    history.back();
    setTimeout(() => { if (history.state && history.state.promo) history.replaceState(null, '', location.pathname + location.search); }, 250);
  });
  window.addEventListener('popstate', () => { if (dlg.open && !(history.state && history.state.promo)) dlg.close(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  document.addEventListener('click', (e) => {
    const abre = e.target.closest('[data-promo-abrir]');
    if (abre) { e.preventDefault(); abrirPromo(+abre.dataset.promoId || null); }
    else if (e.target.closest('[data-promo-fechar]')) dlg.close();
  });
  // links antigos (/promocoes.html) e QR codes chegam como /#promocoes
  function abrirPeloLink() {
    if (location.hash !== '#promocoes') return;
    history.replaceState(null, '', location.pathname + location.search);
    abrirPromo();
  }

  /* ================= Menu ================= */
  const menu = $('#menu'), burger = $('#burger');
  function fecharMenu() { menu.classList.remove('aberto'); burger.setAttribute('aria-expanded', 'false'); burger.setAttribute('aria-label', 'Abrir menu'); }
  burger.addEventListener('click', () => {
    const abre = !menu.classList.contains('aberto');
    menu.classList.toggle('aberto', abre);
    burger.setAttribute('aria-expanded', abre);
    burger.setAttribute('aria-label', abre ? 'Fechar menu' : 'Abrir menu');
    if (abre) { const primeiro = menu.querySelector('a'); if (primeiro) primeiro.focus(); } // teclado entra no menu
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('a,button')) fecharMenu(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !menu.classList.contains('aberto')) return;
    fecharMenu(); burger.focus(); // devolve o foco para quem abriu
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.topo')) fecharMenu(); });

  /* ================= Instalar o app (PWA) ================= */
  let pedidoInstalar = null;
  const instalado = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function botoesInstalar() {
    // No Android o caminho é o app nativo (card #app); "instalar o site" fica para o iPhone e o computador.
    $$('[data-instalar]').forEach((b) => { b.hidden = instalado() || android || (b.classList.contains('menu-extra') && !pedidoInstalar && !iOS); });
    $('#rodapeApp').hidden = instalado(); // dentro do app instalado não faz sentido oferecer a instalação
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedidoInstalar = e; botoesInstalar(); });
  window.addEventListener('appinstalled', () => { pedidoInstalar = null; botoesInstalar(); toast('App instalado! 🎉'); });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-instalar]')) return;
    if (pedidoInstalar) { pedidoInstalar.prompt(); pedidoInstalar.userChoice.finally(() => { pedidoInstalar = null; botoesInstalar(); }); return; }
    toast(iOS ? 'No iPhone: toque em Compartilhar (□↑) e depois em "Adicionar à Tela de Início".' : 'Abra o menu do navegador (⋮) e toque em "Instalar app" ou "Adicionar à tela inicial".', 6500);
  });
  botoesInstalar();

  /* ================= App da Nova (APK) =================
     O link e a versão vêm de /app/versao.json (o mesmo arquivo que avisa o app de atualização). */
  function cardApp() {
    $$('[data-app-ios]').forEach((e) => { e.hidden = !iOS; });
    $$('[data-app-android]').forEach((e) => { e.hidden = iOS; });
    if (iOS) return;
    getJSON('/app/versao.json').then((v) => {
      const url = v && /^https:\/\/novafmsbs\.com\.br\/app\/[\w.-]+\.apk$/.test(v.url || '') ? v.url : '';
      if (!url) return;
      const caminho = new URL(url).pathname;
      $('#appBaixar').href = caminho;
      const meta = (tam) => 'Versão ' + esc(v.versionName || '') + (tam ? ' · ' + tam : '') + ' · Android 7 ou mais novo · grátis';
      $('#appMeta').textContent = meta('');
      fetch(caminho, { method: 'HEAD' }).then((r) => {
        const b = +r.headers.get('content-length');
        if (b > 0) $('#appMeta').textContent = meta((b / 1e6).toFixed(1).replace('.', ',') + ' MB');
      }).catch(() => {});
    }).catch(() => {});
  }

  /* ================= Início ================= */
  $('#ano').textContent = new Date().getFullYear();
  renderHistorico();
  setEstado('parado');
  cardApp();
  carregarBanner();
  carregarApoiadores();

  // Grade da plataforma no formato do site (semana = a de segunda-feira, sábado, domingo). "00:00" no fim = meia-noite.
  function gradeDaPlataforma(g) {
    const progs = (g && g.programas) || [];
    if (!progs.length) throw new Error('grade vazia');
    const out = { semana: [], sabado: [], domingo: [] };
    for (const p of progs) {
      for (const [chave, dia] of [['semana', '1'], ['sabado', '6'], ['domingo', '0']]) {
        if (!String(p.dias).includes(dia)) continue;
        out[chave].push({ inicio: p.inicio, fim: p.fim === '00:00' ? '24:00' : p.fim, programa: p.nome, descricao: p.descricao || '', apresentadores: p.locutores || [],
          imagem: p.imagem && /^\/img\/\d+$/.test(p.imagem) ? PLATAFORMA + p.imagem : '' });
      }
    }
    return out;
  }

  // Locutores do painel da plataforma (só os ativos, na ordem do painel). A cor de destaque continua vindo do
  // cadastro antigo do site quando o nome bate; quem não estiver lá ganha uma cor fixa pelo nome.
  function equipeDaPlataforma(g, antiga) {
    const locs = ((g && g.locutores) || []).filter((l) => l && l.nome);
    if (!locs.length) throw new Error('sem locutores');
    const cores = new Map(((antiga && antiga.itens) || []).map((l) => [norm(l.nome), l.cor]));
    return locs.map((l) => ({
      nome: l.nome, apelido: l.apelido || '', instagram: l.instagram || '', cor: cores.get(norm(l.nome)) || '',
      foto: l.foto ? (/^https?:\/\//i.test(l.foto) ? l.foto : PLATAFORMA + l.foto) : '',
    }));
  }

  const daPlataforma = getJSON(API_APP + '/programacao').catch(() => null);
  const equipeAntiga = getJSON('/content/locutores.json').catch(() => null);
  Promise.all([
    getJSON('/content/site.json').catch(() => null),
    daPlataforma.then(gradeDaPlataforma).catch(() => getJSON('/content/programacao.json').catch(() => null)),
    Promise.all([daPlataforma, equipeAntiga]).then(([g, antiga]) => equipeDaPlataforma(g, antiga))
      .catch(() => equipeAntiga.then((e) => ((e && e.itens) || []).filter((l) => l && l.nome))), // reserva: cadastro do site
  ]).then(([site, grade, equipe]) => {
    if (site) dados.site = Object.assign(dados.site, site);
    if (grade) DIAS.forEach((d) => { dados.grade[d] = (grade[d] || []).slice().sort((a, b) => paraMin(a.inicio) - paraMin(b.inicio)); });
    if (equipe) dados.locutores = equipe;
    dados.locutores.forEach((l) => porNome.set(norm(l.nome), l));
    $$('[data-wa-link]').forEach((a) => { a.href = wa(dados.site.whatsapp, 'Olá, Nova FM! Vim pelo site 😊'); });
    renderGrade(chaveDia(agoraSP().dia));
    tique();
    renderEquipe();
    renderRedes();
    carregarNoticias();
    buscarTocando();
    if (promo.ts) renderPromoSecao(); // agora com os horários da grade
    setInterval(tique, 30000);
    setInterval(buscarTocando, 15000);
  });

  carregarPromos().then(sinalizarPromos);
  carregarEnquete();
  setInterval(() => { if (!document.hidden) carregarEnquete(); }, 60000);
  carregarGanhadores();
  setInterval(() => { if (!document.hidden) carregarPromos(true).then(sinalizarPromos); }, 5 * 60000);
  abrirPeloLink(); // QR codes e links antigos chegam como /#promocoes e abrem a participação direto

  // Páginas internas (Anuncie, Privacidade) abrem em outra aba enquanto a rádio toca, para o som não parar.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-pagina]');
    if (!a) return;
    if (tocando) { a.target = '_blank'; a.rel = 'noopener'; } else a.removeAttribute('target');
  }, true);

  if ('serviceWorker' in navigator && location.hostname !== 'localhost') window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
})();
