/**
 * ui.js — Interface utilisateur (panneau de contrôle + métriques)
 * STATUS : FINALISÉ
 *
 * Fonctionnalités :
 *   - Boutons scénario avec synchronisation des curseurs
 *   - Curseurs de paramètres avec tooltips descriptifs au survol
 *   - Jauges coopération / ressources (mise à jour en temps réel)
 *   - Sparkline double courbe (historique 200 frames)
 *   - Histogramme des stratégies (distribution [0,1] en temps réel)
 *   - Log d'événements (seuils de transition)
 *   - Texte narratif dynamique
 *   - Bouton export PNG
 *   - Bouton pause / reprendre
 */

const UI = (() => {

  const _sparkCanvas = document.getElementById('spark');
  const _sparkCtx    = _sparkCanvas.getContext('2d');

  let _histCanvas, _histCtx;  // injecté dynamiquement
  let _tooltip;               // div flottant pour les tooltips

  let _coopHist = [];   // historique taux coop (max 200)
  let _resHist  = [];   // historique niveau ressources

  let _prevCoop = 0.5;
  let _prevRes  = 0.7;

  // ── Construction du panneau ───────────────────────────────────────────────

  function build(onScenario, onParamChange, onPause) {
    _buildTooltip();
    _buildScenarios(onScenario);
    _buildParams(onParamChange);
    _buildHistogramCanvas();
    _buildActionButtons(onPause);
  }

  // Div flottant unique réutilisé par tous les tooltips
  function _buildTooltip() {
    _tooltip = document.createElement('div');
    Object.assign(_tooltip.style, {
      position:       'fixed',
      background:     'rgba(8,12,36,0.97)',
      border:         '1px solid rgba(80,110,255,0.30)',
      borderRadius:   '4px',
      padding:        '6px 9px',
      fontSize:       '9px',
      color:          'rgba(200,210,255,0.75)',
      letterSpacing:  '0.3px',
      pointerEvents:  'none',
      opacity:        '0',
      transition:     'opacity 0.18s',
      maxWidth:       '200px',
      lineHeight:     '1.5',
      zIndex:         '1000',
    });
    document.body.appendChild(_tooltip);
  }

  function _showTooltip(text, e) {
    _tooltip.textContent = text;
    _tooltip.style.opacity = '1';
    _positionTooltip(e);
  }

  function _positionTooltip(e) {
    _tooltip.style.left = (e.clientX + 12) + 'px';
    _tooltip.style.top  = (e.clientY - 28) + 'px';
  }

  function _hideTooltip() {
    _tooltip.style.opacity = '0';
  }

  // ── Scénarios ─────────────────────────────────────────────────────────────

  function _buildScenarios(onScenario) {
    const container = document.getElementById('sec-sc');
    SCENARIOS.forEach((sc, idx) => {
      const btn = document.createElement('button');
      btn.className   = 'sc-btn';
      btn.dataset.idx = idx;
      btn.innerHTML   = `<strong>${sc.name}</strong><span>${sc.desc}</span>`;
      btn.onclick = () => {
        document.querySelectorAll('.sc-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        Object.assign(params, sc.p);
        for (const pd of PDEFS) {
          const sl = document.getElementById('sl-' + pd.key);
          const vl = document.getElementById('vl-' + pd.key);
          if (sl) { sl.value = params[pd.key]; vl.textContent = params[pd.key].toFixed(pd.dec); }
        }
        onScenario(sc);
      };
      container.appendChild(btn);
    });
  }

  // ── Curseurs avec tooltips ────────────────────────────────────────────────

  function _buildParams(onParamChange) {
    const container = document.getElementById('sec-par');
    for (const pd of PDEFS) {
      const div = document.createElement('div');
      div.className = 'param';
      div.innerHTML = `
        <div class="p-label">
          <span class="p-name" data-tip="${pd.desc}">${pd.label}</span>
          <span class="p-val" id="vl-${pd.key}">${params[pd.key].toFixed(pd.dec)}</span>
        </div>
        <input type="range" id="sl-${pd.key}"
               min="${pd.min}" max="${pd.max}" step="${pd.step}"
               value="${params[pd.key]}">
      `;

      // Tooltip au survol du nom du paramètre
      const nameSpan = div.querySelector('.p-name');
      nameSpan.style.cursor = 'help';
      nameSpan.style.borderBottom = '1px dotted rgba(180,195,255,0.25)';
      nameSpan.addEventListener('mouseenter', e => _showTooltip(pd.desc, e));
      nameSpan.addEventListener('mousemove',  e => _positionTooltip(e));
      nameSpan.addEventListener('mouseleave', _hideTooltip);

      div.querySelector('input').oninput = function () {
        const v = parseFloat(this.value);
        params[pd.key] = v;
        document.getElementById('vl-' + pd.key).textContent = v.toFixed(pd.dec);
        onParamChange(pd.key, v);
      };

      container.appendChild(div);
    }
  }

  // ── Canvas histogramme (injecté dynamiquement après #spark) ───────────────
  //
  // Affiche la distribution des stratégies des agents sous forme de barres
  // color-codées (rouge→ambre→bleu), 20 bins sur [0, 1].
  // Complète la sparkline (évolution temporelle) en montrant l'état instantané.

  function _buildHistogramCanvas() {
    _histCanvas = document.createElement('canvas');
    _histCanvas.id     = 'histogram';
    _histCanvas.width  = _sparkCanvas.width;
    _histCanvas.height = 55;
    Object.assign(_histCanvas.style, {
      width:        '100%',
      height:       '55px',
      border:       '1px solid rgba(80,110,255,0.18)',
      borderRadius: '4px',
      marginTop:    '5px',
      display:      'block',
    });
    _sparkCanvas.insertAdjacentElement('afterend', _histCanvas);
    _histCtx = _histCanvas.getContext('2d');

    // Ajouter un label discret
    const lbl = document.createElement('div');
    Object.assign(lbl.style, {
      fontSize:      '8px',
      color:         'rgba(180,195,255,0.30)',
      letterSpacing: '1.5px',
      textTransform: 'uppercase',
      marginTop:     '3px',
      marginBottom:  '6px',
    });
    lbl.textContent = 'Distribution des stratégies';
    _histCanvas.insertAdjacentElement('afterend', lbl);
  }

  // ── Boutons d'action ──────────────────────────────────────────────────────

  function _buildActionButtons(onPause) {
    const pbtn = document.getElementById('pbtn');
    pbtn.onclick = onPause;

    // Bouton export PNG
    const expBtn = document.createElement('button');
    expBtn.id        = 'expbtn';
    expBtn.textContent = '⬇ Exporter PNG';
    Object.assign(expBtn.style, {
      marginTop:     '6px',
      padding:       '9px',
      background:    'rgba(80,110,255,0.06)',
      border:        '1px solid rgba(80,110,255,0.18)',
      borderRadius:  '5px',
      color:         'rgba(180,195,255,0.55)',
      fontFamily:    'inherit',
      fontSize:      '10px',
      letterSpacing: '1.5px',
      cursor:        'pointer',
      textTransform: 'uppercase',
      width:         '100%',
      transition:    'background 0.15s',
    });
    expBtn.onmouseenter = () => expBtn.style.background = 'rgba(80,110,255,0.18)';
    expBtn.onmouseleave = () => expBtn.style.background = 'rgba(80,110,255,0.06)';
    expBtn.onclick = _exportPNG;

    pbtn.insertAdjacentElement('afterend', expBtn);
  }

  function _exportPNG() {
    const worldCanvas = document.getElementById('world');
    const link        = document.createElement('a');
    link.download     = `dilemme-des-communs-gen${Sim.tick}.png`;
    link.href         = worldCanvas.toDataURL('image/png');
    link.click();
  }

  // ── Mise à jour des métriques ─────────────────────────────────────────────

  /**
   * Recalcule toutes les métriques et met à jour le panneau.
   * Appelée à chaque frame par main.js.
   *
   * @param {object[]}     agents    - agents courants
   * @param {Float32Array} resources - champ de ressources courant
   * @param {number}       tick      - itération courante
   */
  function update(agents, resources, tick) {
    const N = agents.length;
    if (N === 0) return;

    // Calcul des agrégats
    let sumS = 0;
    let sumR = 0;
    for (const a of agents) sumS += a.strategy;
    for (let i = 0; i < resources.length; i++) sumR += resources[i];

    const cr = sumS / N;
    const rr = sumR / resources.length;

    // Jauges DOM
    document.getElementById('cf').style.width  = (cr * 100) + '%';
    document.getElementById('cv').textContent  = Math.round(cr * 100) + '%';
    document.getElementById('rf').style.width  = (rr * 100) + '%';
    document.getElementById('rv').textContent  = Math.round(rr * 100) + '%';
    document.getElementById('gen').textContent = 'GEN ' + tick;

    // Historique
    _coopHist.push(cr);
    _resHist.push(rr);
    if (_coopHist.length > 200) { _coopHist.shift(); _resHist.shift(); }

    _drawSparkline();
    _drawHistogram(agents);
    _updateNarrative(cr, rr);

    if (tick % 55 === 0) _detectEvents(cr, rr);

    _prevCoop = cr;
    _prevRes  = rr;
  }

  // ── Sparkline — double courbe avec zone ombrée ────────────────────────────

  function _drawSparkline() {
    const sw = _sparkCanvas.width;
    const sh = _sparkCanvas.height;
    _sparkCtx.clearRect(0, 0, sw, sh);
    _sparkCtx.fillStyle = 'rgba(0,0,0,0.25)';
    _sparkCtx.fillRect(0, 0, sw, sh);

    const _area = (data, lineColor, fillColor) => {
      if (data.length < 2) return;
      _sparkCtx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = (i / (data.length - 1)) * sw;
        const y = sh - data[i] * (sh - 5) - 2;
        i === 0 ? _sparkCtx.moveTo(x, y) : _sparkCtx.lineTo(x, y);
      }
      // Fermeture en bas pour le fill
      _sparkCtx.lineTo(sw, sh);
      _sparkCtx.lineTo(0, sh);
      _sparkCtx.closePath();
      _sparkCtx.fillStyle = fillColor;
      _sparkCtx.fill();

      // Ligne de dessus
      _sparkCtx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = (i / (data.length - 1)) * sw;
        const y = sh - data[i] * (sh - 5) - 2;
        i === 0 ? _sparkCtx.moveTo(x, y) : _sparkCtx.lineTo(x, y);
      }
      _sparkCtx.strokeStyle = lineColor;
      _sparkCtx.lineWidth   = 1.4;
      _sparkCtx.stroke();
    };

    _area(_resHist,  'rgba(0,210,145,0.75)',  'rgba(0,140,100,0.08)');
    _area(_coopHist, 'rgba(68,170,255,0.90)', 'rgba(40,120,255,0.10)');

    _sparkCtx.font      = '8px monospace';
    _sparkCtx.fillStyle = 'rgba(68,170,255,0.55)';
    _sparkCtx.fillText('coop', 3, 10);
    _sparkCtx.fillStyle = 'rgba(0,210,145,0.55)';
    _sparkCtx.fillText('res',  3, 20);
  }

  // ── Histogramme de la distribution des stratégies ─────────────────────────
  //
  // 20 bins sur [0, 1] — chaque barre est colorée selon la valeur centrale
  // du bin (rouge/défecteur → ambre/conditionnel → bleu/coopérateur).
  // La hauteur des barres est normalisée par le bin le plus peuplé.

  function _drawHistogram(agents) {
    if (!_histCtx) return;

    const BINS = 20;
    const sw   = _histCanvas.width;
    const sh   = _histCanvas.height;

    // Comptage
    const counts = new Int32Array(BINS);
    for (const a of agents) {
      const b = Math.min(BINS - 1, Math.floor(a.strategy * BINS));
      counts[b]++;
    }

    const maxCount = Math.max(1, ...counts);
    const barW     = sw / BINS;
    const pad      = 2;

    _histCtx.clearRect(0, 0, sw, sh);
    _histCtx.fillStyle = 'rgba(0,0,0,0.25)';
    _histCtx.fillRect(0, 0, sw, sh);

    for (let b = 0; b < BINS; b++) {
      const s      = (b + 0.5) / BINS;          // valeur centrale du bin
      const height = (counts[b] / maxCount) * (sh - 4);
      const x      = b * barW + pad * 0.5;
      const w      = barW - pad;
      const y      = sh - height;

      // Couleur : identique à _stratColor dans render.js
      let r, g, bv;
      if (s >= 0.5) {
        const t = (s - 0.5) * 2;
        r  = Math.round(255 * (1 - t) * 0.5);
        g  = Math.round(170 * (1 - t) + 170 * t);
        bv = Math.round( 34 * (1 - t) + 255 * t);
      } else {
        const t = s * 2;
        r  = 240;
        g  = Math.round( 34 * (1 - t) + 170 * t);
        bv = Math.round( 34 * (1 - t));
      }

      // Corps de la barre
      _histCtx.fillStyle = `rgba(${r},${g},${bv},0.65)`;
      _histCtx.fillRect(x, y, w, height);

      // Haut de barre légèrement plus lumineux
      _histCtx.fillStyle = `rgba(${r},${g},${bv},0.35)`;
      _histCtx.fillRect(x, y, w, 2);
    }

    // Ligne médiane pointillée (stratégie = 0.5)
    _histCtx.setLineDash([2, 3]);
    _histCtx.strokeStyle = 'rgba(180,195,255,0.15)';
    _histCtx.lineWidth   = 1;
    _histCtx.beginPath();
    _histCtx.moveTo(sw / 2, 0);
    _histCtx.lineTo(sw / 2, sh);
    _histCtx.stroke();
    _histCtx.setLineDash([]);

    // Labels extrêmes
    _histCtx.font      = '8px monospace';
    _histCtx.fillStyle = 'rgba(255,80,80,0.40)';
    _histCtx.fillText('D', 2, sh - 2);
    _histCtx.fillStyle = 'rgba(68,170,255,0.40)';
    _histCtx.fillText('C', sw - 10, sh - 2);
  }

  // ── Texte narratif ────────────────────────────────────────────────────────

  function _updateNarrative(cr, rr) {
    const el = document.getElementById('narr');
    let txt, col;

    if (rr < 0.12) {
      txt = 'Effondrement écologique —\nla surexploitation menace la survie collective.';
      col = 'rgba(255,80,120,0.72)';
    } else if (cr < 0.18) {
      txt = 'Tragédie des communs —\nla défection a envahi la population.';
      col = 'rgba(255,80,80,0.58)';
    } else if (cr > 0.72) {
      txt = 'Réseau de confiance —\nles communs prospèrent, la coopération émerge.';
      col = 'rgba(68,200,255,0.62)';
    } else if (cr > 0.50 && rr > 0.60) {
      txt = 'Équilibre dynamique —\ncoopération et défection se stabilisent.';
      col = 'rgba(180,210,255,0.48)';
    } else {
      txt = 'Tension évolutive —\nles stratégies se disputent les ressources.';
      col = 'rgba(255,180,80,0.48)';
    }

    el.textContent = txt;
    el.style.color = col;
  }

  // ── Log d'événements ──────────────────────────────────────────────────────

  function _detectEvents(cr, rr) {
    if (cr > 0.70 && _prevCoop <= 0.70) _logEvent('✦ Émergence d\'un réseau coopératif');
    if (cr < 0.20 && _prevCoop >= 0.20) _logEvent('⚠ Effondrement de la coopération');
    if (rr < 0.12 && _prevRes  >= 0.12) _logEvent('⚠ Crise écologique — ressources critiques');
    if (rr > 0.80 && _prevRes  <= 0.80) _logEvent('✦ Ressources abondantes — équilibre stable');
    if (cr > 0.50 && cr < 0.70 && rr > 0.50 && _prevCoop <= 0.50) {
      _logEvent('~ Équilibre dynamique en cours');
    }
  }

  function _logEvent(msg) {
    const log  = document.getElementById('elog');
    const item = document.createElement('div');
    item.className   = 'ev';
    item.textContent = msg;
    log.insertBefore(item, log.firstChild);
    while (log.children.length > 4) log.removeChild(log.lastChild);
    setTimeout(() => { if (item.parentNode) item.style.opacity = '0.25'; }, 3500);
  }

  function logEvent(msg) { _logEvent(msg); }

  function setPaused(paused) {
    document.getElementById('pbtn').textContent = paused ? '▶ Reprendre' : '⏸ Pause';
  }

  return { build, update, logEvent, setPaused };

})();
