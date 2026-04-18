/**
 * render.js — Moteur de rendu visuel
 * STATUS : EN COURS — rendu de base fonctionnel, effets avancés à implémenter
 *
 * TODO (prochaine itération) :
 *   - drawResourceField  : remplacer le dégradé simple par imageData pixel-par-pixel
 *                          avec palette aurora interpolée sur 5 points
 *   - drawConnections    : ajouter blend mode `screen` et atténuation par distance
 *   - drawAgents         : ajouter trails avec opacité croissante + halo radial gradient
 *   - drawVignette       : ajouter dégradé radial d'assombrissement aux bords
 *   - Performances       : utiliser un OffscreenCanvas pour le champ de ressources
 */

const Render = (() => {

  let _canvas, _ctx;
  let _offC, _offX; // canvas hors-écran pour le champ de ressources

  // ── Palette aurora (sera développée dans la version finale) ──────────────
  // Interpolation sur 5 stops : espace profond → bleu océan → aurore teal
  const RES_STOPS = [
    [2,   3,  14],   // 0.00 — vide, espace profond
    [4,  12,  38],   // 0.25 — faible, bleu nuit
    [0,  55,  90],   // 0.50 — moyen, bleu océan
    [0, 130, 115],   // 0.75 — riche, teal
    [0, 240, 160],   // 1.00 — plein, aurora verte
  ];

  function _resColor(v) {
    const t  = v * (RES_STOPS.length - 1);
    const i  = Math.min(Math.floor(t), RES_STOPS.length - 2);
    const f  = t - i;
    const a  = RES_STOPS[i];
    const b  = RES_STOPS[i + 1];
    return [
      Math.round(a[0] + (b[0] - a[0]) * f),
      Math.round(a[1] + (b[1] - a[1]) * f),
      Math.round(a[2] + (b[2] - a[2]) * f),
    ];
  }

  // Couleur RGB d'un agent selon sa stratégie
  // 0 → rouge (#f02244), 0.5 → ambre (#ffaa22), 1 → bleu (#44aaff)
  function _stratColor(s) {
    let r, g, b;
    if (s >= 0.5) {
      const t = (s - 0.5) * 2;
      r = Math.round(255 * (1 - t) * 0.5);
      g = Math.round(170 * (1 - t) + 170 * t);
      b = Math.round(34  * (1 - t) + 255 * t);
    } else {
      const t = s * 2;
      r = 240;
      g = Math.round(34  * (1 - t) + 170 * t);
      b = Math.round(34  * (1 - t));
    }
    return [r, g, b];
  }

  // ── Init ──────────────────────────────────────────────────────────────────

  function init(canvas) {
    _canvas = canvas;
    _ctx    = canvas.getContext('2d');

    // Canvas hors-écran pour le champ de ressources (80×80 → upscale)
    _offC        = document.createElement('canvas');
    _offC.width  = Sim.RGRID;
    _offC.height = Sim.RGRID;
    _offX        = _offC.getContext('2d');
  }

  // ── Dessin du champ de ressources ─────────────────────────────────────────
  // Version actuelle : pixel-par-pixel sur canvas 80×80 upscalé (lissage bicubique)
  // TODO : ajouter une couche de bruit animé (shimmer) pour l'effet aurore

  function drawResourceField(w, h, resources, RGRID) {
    const img = _offX.createImageData(RGRID, RGRID);
    const d   = img.data;
    for (let i = 0; i < resources.length; i++) {
      const [r, g, b] = _resColor(resources[i]);
      const p = i * 4;
      d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = 255;
    }
    _offX.putImageData(img, 0, 0);

    _ctx.save();
    _ctx.imageSmoothingEnabled  = true;
    _ctx.imageSmoothingQuality  = 'high';
    _ctx.drawImage(_offC, 0, 0, w, h);
    _ctx.restore();
  }

  // ── Trails des agents ─────────────────────────────────────────────────────
  // TODO (version finale) :
  //   - Utiliser blend mode `screen` pour l'effet lumineux
  //   - Faire varier l'épaisseur du trait selon la fitness

  function drawTrails(agents) {
    _ctx.save();
    _ctx.globalCompositeOperation = 'screen';
    for (const a of agents) {
      const tr = a.trail;
      if (tr.length < 2) continue;
      for (let i = 0; i < tr.length - 1; i++) {
        const alpha = (i / tr.length) * 0.10;
        const [r, g, b] = _stratColor(tr[i].s);
        _ctx.beginPath();
        _ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
        _ctx.lineWidth   = 1.5;
        _ctx.moveTo(tr[i].x,     tr[i].y);
        _ctx.lineTo(tr[i + 1].x, tr[i + 1].y);
        _ctx.stroke();
      }
    }
    _ctx.restore();
  }

  // ── Lignes de connexion entre coopérateurs ────────────────────────────────
  // TODO (version finale) :
  //   - Limiter le nombre de paires dessinées (quadtree) pour N > 300
  //   - Ajouter un gradient le long de la ligne (couleur A → couleur B)

  function drawConnections(agents, visR, w, h) {
    const visR2 = visR * visR;
    _ctx.save();
    _ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.strategy < 0.55) continue;

      for (let j = i + 1; j < agents.length; j++) {
        const b = agents[j];
        if (b.strategy < 0.55) continue;

        let dx = b.x - a.x;
        let dy = b.y - a.y;
        if (dx >  w / 2) dx -= w; else if (dx < -w / 2) dx += w;
        if (dy >  h / 2) dy -= h; else if (dy < -h / 2) dy += h;
        const d2 = dx * dx + dy * dy;
        if (d2 > visR2) continue;

        const str   = Math.min(a.strategy, b.strategy);
        const alpha = str * (1 - Math.sqrt(d2) / visR) * 0.12;
        if (alpha < 0.005) continue;

        _ctx.beginPath();
        _ctx.strokeStyle = `rgba(80,180,255,${alpha})`;
        _ctx.lineWidth   = 0.6;
        _ctx.moveTo(a.x, a.y);
        _ctx.lineTo(b.x, b.y);
        _ctx.stroke();
      }
    }
    _ctx.restore();
  }

  // ── Dessin des agents ─────────────────────────────────────────────────────
  // TODO (version finale) :
  //   - Ajouter une particule satellite orbitant autour des coopérateurs >0.9
  //   - Visualiser la punition avec une brève animation de flash rouge

  function drawAgents(agents) {
    const t = performance.now() * 0.001;
    _ctx.save();
    _ctx.globalCompositeOperation = 'screen';

    for (const a of agents) {
      const pulse = 1 + 0.12 * Math.sin(t * 2 + a.pulse);
      const r     = (4 + a.fitness * 3.5) * pulse;
      const [cr, cg, cb] = _stratColor(a.strategy);

      // Halo lumineux (dégradé radial)
      const grd = _ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, r * 3.5);
      grd.addColorStop(0,    `rgba(${cr},${cg},${cb},0.85)`);
      grd.addColorStop(0.35, `rgba(${cr},${cg},${cb},0.22)`);
      grd.addColorStop(1,    `rgba(${cr},${cg},${cb},0)`);

      _ctx.beginPath();
      _ctx.arc(a.x, a.y, r * 3.5, 0, Math.PI * 2);
      _ctx.fillStyle = grd;
      _ctx.fill();

      // Noyau solide
      _ctx.beginPath();
      _ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
      _ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      _ctx.fill();
    }
    _ctx.restore();
  }

  // ── Vignette ──────────────────────────────────────────────────────────────

  function drawVignette(w, h) {
    const grd = _ctx.createRadialGradient(
      w / 2, h / 2, Math.min(w, h) * 0.30,
      w / 2, h / 2, Math.max(w, h) * 0.78,
    );
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(0,0,18,0.55)');
    _ctx.save();
    _ctx.fillStyle = grd;
    _ctx.fillRect(0, 0, w, h);
    _ctx.restore();
  }

  // ── Frame complète ────────────────────────────────────────────────────────

  function frame(w, h, agents, resources, RGRID, visR) {
    _ctx.fillStyle = '#06071a';
    _ctx.fillRect(0, 0, w, h);

    drawResourceField(w, h, resources, RGRID);
    drawTrails(agents);
    drawConnections(agents, visR, w, h);
    drawAgents(agents);
    drawVignette(w, h);
  }

  // ── Resize ────────────────────────────────────────────────────────────────

  function resize(w, h) {
    _canvas.width  = w;
    _canvas.height = h;
    // Le canvas offscreen reste à la résolution RGRID — pas besoin de redimensionner
  }

  return { init, frame, resize };

})();
