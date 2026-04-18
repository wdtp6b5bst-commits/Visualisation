/**
 * render.js — Moteur de rendu visuel
 * STATUS : FINALISÉ
 *
 * Pipeline de rendu par frame (ordre d'empilement) :
 *   1. Fond uni (#06071a)
 *   2. Champ de ressources   — imageData 80×80 upscalé, shimmer animé
 *   3. Trails des agents     — tracés avec épaisseur ∝ fitness, blend screen
 *   4. Lignes de connexion   — gradient A→B, épaisseur ∝ force de coopération
 *   5. Agents                — halo radial + noyau + satellite pour coop > 0.85
 *   6. Vignette              — assombrissement radial aux bords
 */

const Render = (() => {

  let _canvas, _ctx;
  let _offC, _offX; // canvas hors-écran 80×80 pour le champ de ressources

  // ── Palettes de couleur ───────────────────────────────────────────────────

  // Champ de ressources : espace profond → bleu océan → aurore teal
  const RES_STOPS = [
    [  2,   3,  14],  // 0.00 — vide
    [  4,  12,  38],  // 0.25 — faible
    [  0,  55,  90],  // 0.50 — moyen
    [  0, 130, 115],  // 0.75 — riche
    [  0, 240, 160],  // 1.00 — plein, aurora
  ];

  function _resColor(v, bright) {
    const t = v * (RES_STOPS.length - 1);
    const i = Math.min(Math.floor(t), RES_STOPS.length - 2);
    const f = t - i;
    const a = RES_STOPS[i], b = RES_STOPS[i + 1];
    return [
      Math.round((a[0] + (b[0] - a[0]) * f) * bright),
      Math.round((a[1] + (b[1] - a[1]) * f) * bright),
      Math.round((a[2] + (b[2] - a[2]) * f) * bright),
    ];
  }

  // Agents : 0 → rouge/défecteur, 0.5 → ambre/conditionnel, 1 → bleu/coopérateur
  function _stratColor(s) {
    let r, g, b;
    if (s >= 0.5) {
      const t = (s - 0.5) * 2;
      r = Math.round(255 * (1 - t) * 0.50);
      g = Math.round(170 * (1 - t) + 170 * t);
      b = Math.round( 34 * (1 - t) + 255 * t);
    } else {
      const t = s * 2;
      r = 240;
      g = Math.round( 34 * (1 - t) + 170 * t);
      b = Math.round( 34 * (1 - t));
    }
    return [r, g, b];
  }

  // ── Init ──────────────────────────────────────────────────────────────────

  function init(canvas) {
    _canvas = canvas;
    _ctx    = canvas.getContext('2d');

    _offC        = document.createElement('canvas');
    _offC.width  = Sim.RGRID;
    _offC.height = Sim.RGRID;
    _offX        = _offC.getContext('2d');
  }

  // ── 1. Champ de ressources avec shimmer ───────────────────────────────────
  //
  // Le shimmer est calculé directement dans l'imageData pour éviter un
  // second passage de rendu. Deux sinusoïdes de fréquence différente créent
  // un effet de battement (beating) naturel, modulé par le niveau de ressource
  // (zones vides = pas de shimmer, zones pleines = scintillement maximal).
  //
  // Un terme de "respiration" globale (sin lent) synchronise toutes les zones
  // riches pour donner une impression d'organisme vivant.

  function _drawResourceField(w, h, resources, RGRID) {
    const t   = performance.now() * 0.001;
    const img = _offX.createImageData(RGRID, RGRID);
    const d   = img.data;

    // Respiration globale : ±4 % de luminosité sur ~6 s
    const breathe = 1 + 0.04 * Math.sin(t * 0.28);

    for (let cy = 0; cy < RGRID; cy++) {
      for (let cx = 0; cx < RGRID; cx++) {
        const idx = cy * RGRID + cx;
        const v   = resources[idx];

        // Shimmer : deux ondes + bruit de phase spatiale
        const sh = v > 0.25
          ? (Math.sin(t * 1.6 + cx * 0.42 + cy * 0.31) * 0.07
           + Math.sin(t * 0.9 - cx * 0.18 + cy * 0.22) * 0.04) * v
          : 0;

        const bright = (1 + sh) * breathe;
        const [r, g, b] = _resColor(v, bright);

        const p = idx * 4;
        d[p]   = Math.min(255, r);
        d[p+1] = Math.min(255, g);
        d[p+2] = Math.min(255, b);
        d[p+3] = 255;
      }
    }

    _offX.putImageData(img, 0, 0);

    _ctx.save();
    _ctx.imageSmoothingEnabled = true;
    _ctx.imageSmoothingQuality = 'high';
    _ctx.drawImage(_offC, 0, 0, w, h);
    _ctx.restore();
  }

  // ── 2. Trails des agents ──────────────────────────────────────────────────
  //
  // L'épaisseur du trait croît avec l'index dans le trail (plus épais près
  // de la position actuelle) et est multipliée par la fitness de l'agent.
  // Les agents très performants laissent des sillages plus larges et visibles.

  function _drawTrails(agents) {
    _ctx.save();
    _ctx.globalCompositeOperation = 'screen';
    _ctx.lineCap = 'round';

    for (const a of agents) {
      const tr = a.trail;
      if (tr.length < 2) continue;

      for (let i = 0; i < tr.length - 1; i++) {
        const progress = i / (tr.length - 1);         // 0 = plus ancien, 1 = récent
        const alpha    = progress * 0.13;
        const width    = (0.5 + a.fitness * 1.5) * progress;
        const [r, g, b] = _stratColor(tr[i].s);

        _ctx.beginPath();
        _ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
        _ctx.lineWidth   = Math.max(0.3, width);
        _ctx.moveTo(tr[i].x,     tr[i].y);
        _ctx.lineTo(tr[i + 1].x, tr[i + 1].y);
        _ctx.stroke();
      }
    }
    _ctx.restore();
  }

  // ── 3. Lignes de connexion entre coopérateurs ─────────────────────────────
  //
  // Chaque paire de coopérateurs proches est reliée par une ligne dont :
  //   - La couleur est un dégradé linéaire de la couleur de A vers celle de B
  //   - L'épaisseur est proportionnelle à la force de coopération moyenne
  //   - L'opacité décroît linéairement avec la distance normalisée
  //
  // Le wrapping toroïdal est géré en corrigeant la position de B pour que la
  // ligne soit tracée dans la direction la plus courte.

  function _drawConnections(agents, visR, w, h) {
    const visR2 = visR * visR;
    _ctx.save();
    _ctx.globalCompositeOperation = 'screen';
    _ctx.lineCap = 'round';

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.strategy < 0.55) continue;

      for (let j = i + 1; j < agents.length; j++) {
        const b = agents[j];
        if (b.strategy < 0.55) continue;

        // Vecteur toroïdal le plus court de A vers B
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        if (dx >  w / 2) dx -= w; else if (dx < -w / 2) dx += w;
        if (dy >  h / 2) dy -= h; else if (dy < -h / 2) dy += h;

        const d2 = dx * dx + dy * dy;
        if (d2 > visR2) continue;

        const str   = (a.strategy + b.strategy) * 0.5;
        const alpha = str * (1 - Math.sqrt(d2) / visR) * 0.16;
        if (alpha < 0.004) continue;

        // Position corrigée de B (pour que la ligne ne traverse pas l'écran)
        const bx = a.x + dx;
        const by = a.y + dy;

        const [ra, ga, ba] = _stratColor(a.strategy);
        const [rb, gb, bb] = _stratColor(b.strategy);
        const grad = _ctx.createLinearGradient(a.x, a.y, bx, by);
        grad.addColorStop(0, `rgba(${ra},${ga},${ba},${alpha})`);
        grad.addColorStop(1, `rgba(${rb},${gb},${bb},${alpha})`);

        _ctx.beginPath();
        _ctx.strokeStyle = grad;
        _ctx.lineWidth   = 0.6 + str * 0.7;
        _ctx.moveTo(a.x, a.y);
        _ctx.lineTo(bx, by);
        _ctx.stroke();
      }
    }
    _ctx.restore();
  }

  // ── 4. Agents ─────────────────────────────────────────────────────────────
  //
  // Chaque agent est dessiné en trois couches :
  //   - Halo externe : dégradé radial, large (×3.5 le rayon), blend screen
  //   - Noyau solide : cercle plein coloré
  //   - Satellite    : petite particule orbitante pour les coopérateurs forts
  //                    (strategy > 0.85), symbolise l'influence positive rayonnante
  //
  // Le rayon et la phase de pulsation sont propres à chaque agent pour éviter
  // la synchronisation visuelle.

  function _drawAgents(agents) {
    const t = performance.now() * 0.001;
    _ctx.save();
    _ctx.globalCompositeOperation = 'screen';

    for (const a of agents) {
      const pulse  = 1 + 0.12 * Math.sin(t * 2.1 + a.pulse);
      const radius = (4 + a.fitness * 3.5) * pulse;
      const [cr, cg, cb] = _stratColor(a.strategy);

      // Halo lumineux
      const grd = _ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, radius * 3.5);
      grd.addColorStop(0,    `rgba(${cr},${cg},${cb},0.85)`);
      grd.addColorStop(0.35, `rgba(${cr},${cg},${cb},0.20)`);
      grd.addColorStop(1,    `rgba(${cr},${cg},${cb},0)`);

      _ctx.beginPath();
      _ctx.arc(a.x, a.y, radius * 3.5, 0, Math.PI * 2);
      _ctx.fillStyle = grd;
      _ctx.fill();

      // Noyau
      _ctx.beginPath();
      _ctx.arc(a.x, a.y, radius, 0, Math.PI * 2);
      _ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      _ctx.fill();

      // Satellite pour les coopérateurs très engagés (> 0.85)
      // Symbolise le rayonnement social : influence positive sur le voisinage
      if (a.strategy > 0.85) {
        const orbitR = radius * 3.5 + 5;
        const angle  = t * 2.8 + a.pulse;
        const sx     = a.x + Math.cos(angle) * orbitR;
        const sy     = a.y + Math.sin(angle) * orbitR;
        const sr     = 2 + a.strategy * 1.5;

        const sgrd = _ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.5);
        sgrd.addColorStop(0, 'rgba(180,235,255,0.75)');
        sgrd.addColorStop(1, 'rgba(100,200,255,0)');

        _ctx.beginPath();
        _ctx.arc(sx, sy, sr * 2.5, 0, Math.PI * 2);
        _ctx.fillStyle = sgrd;
        _ctx.fill();

        _ctx.beginPath();
        _ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        _ctx.fillStyle = 'rgba(210,245,255,0.65)';
        _ctx.fill();
      }
    }
    _ctx.restore();
  }

  // ── 5. Vignette ───────────────────────────────────────────────────────────
  //
  // Assombrissement radial des bords pour concentrer le regard au centre et
  // donner une impression de profondeur spatiale.

  function _drawVignette(w, h) {
    const inner = Math.min(w, h) * 0.32;
    const outer = Math.max(w, h) * 0.80;
    const grd   = _ctx.createRadialGradient(w/2, h/2, inner, w/2, h/2, outer);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(0,0,18,0.58)');

    _ctx.save();
    _ctx.fillStyle = grd;
    _ctx.fillRect(0, 0, w, h);
    _ctx.restore();
  }

  // ── Frame complète ────────────────────────────────────────────────────────

  /**
   * Dessine une frame complète de la simulation.
   *
   * @param {number}       w         largeur du canevas
   * @param {number}       h         hauteur du canevas
   * @param {object[]}     agents    tableau des agents (depuis Sim)
   * @param {Float32Array} resources champ de ressources (depuis Sim)
   * @param {number}       RGRID     résolution de la grille
   * @param {number}       visR      rayon de visibilité courant
   */
  function frame(w, h, agents, resources, RGRID, visR) {
    _ctx.fillStyle = '#06071a';
    _ctx.fillRect(0, 0, w, h);

    _drawResourceField(w, h, resources, RGRID);
    _drawTrails(agents);
    _drawConnections(agents, visR, w, h);
    _drawAgents(agents);
    _drawVignette(w, h);
  }

  // ── Resize ────────────────────────────────────────────────────────────────

  function resize(w, h) {
    _canvas.width  = w;
    _canvas.height = h;
    // Le canvas offscreen reste fixé à RGRID×RGRID
  }

  return { init, frame, resize };

})();
