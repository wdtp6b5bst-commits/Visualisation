/**
 * ui.js — Interface utilisateur (panneau de contrôle + métriques)
 * STATUS : EN COURS — fonctionnel, mise en forme finale à affiner
 *
 * TODO (prochaine itération) :
 *   - drawHistogram   : remplacer la sparkline 2 courbes par un histogramme
 *                       des stratégies (distribution [0,1] en temps réel)
 *   - tooltips        : afficher la description des paramètres au survol
 *   - annotations     : overlay canvas "cluster détecté" avec cercle pointillé
 *   - export          : bouton pour télécharger une capture PNG de la simulation
 */

const UI = (() => {

  const _sparkCanvas = document.getElementById('spark');
  const _sparkCtx    = _sparkCanvas.getContext('2d');

  let _coopHist = []; // historique du taux de coopération (200 points max)
  let _resHist  = []; // historique du niveau de ressources

  // Seuils pour la détection d'événements
  let _prevCoop = 0.5;
  let _prevRes  = 0.7;

  // ── Construction du panneau ───────────────────────────────────────────────

  function build(onScenario, onParamChange, onPause, onReset) {
    _buildScenarios(onScenario);
    _buildParams(onParamChange);
    document.getElementById('pbtn').onclick = onPause;
  }

  function _buildScenarios(onScenario) {
    const container = document.getElementById('sec-sc');
    SCENARIOS.forEach((sc, idx) => {
      const btn = document.createElement('button');
      btn.className    = 'sc-btn';
      btn.dataset.idx  = idx;
      btn.innerHTML    = `<strong>${sc.name}</strong><span>${sc.desc}</span>`;
      btn.onclick = () => {
        document.querySelectorAll('.sc-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        // Applique les paramètres du scénario
        Object.assign(params, sc.p);
        // Synchronise les curseurs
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

  function _buildParams(onParamChange) {
    const container = document.getElementById('sec-par');
    for (const pd of PDEFS) {
      const div = document.createElement('div');
      div.className = 'param';
      div.innerHTML = `
        <div class="p-label">
          <span class="p-name">${pd.label}</span>
          <span class="p-val" id="vl-${pd.key}">${params[pd.key].toFixed(pd.dec)}</span>
        </div>
        <input type="range" id="sl-${pd.key}"
               min="${pd.min}" max="${pd.max}" step="${pd.step}" value="${params[pd.key]}">
      `;
      div.querySelector('input').oninput = function () {
        const v = parseFloat(this.value);
        params[pd.key] = v;
        document.getElementById('vl-' + pd.key).textContent = v.toFixed(pd.dec);
        onParamChange(pd.key, v);
      };
      container.appendChild(div);
    }
  }

  // ── Mise à jour des métriques ─────────────────────────────────────────────

  /**
   * Recalcule les métriques depuis l'état courant de la simulation
   * et met à jour les éléments DOM correspondants.
   *
   * @param {object[]}   agents    - tableau des agents
   * @param {Float32Array} resources - champ de ressources
   * @param {number}     tick      - itération courante
   */
  function update(agents, resources, tick) {
    const N = agents.length;
    if (N === 0) return;

    let sumStrat = 0;
    for (const a of agents) sumStrat += a.strategy;
    let sumRes = 0;
    for (let i = 0; i < resources.length; i++) sumRes += resources[i];

    const cr = sumStrat / N;
    const rr = sumRes   / resources.length;

    // Jauges
    document.getElementById('cf').style.width   = (cr * 100) + '%';
    document.getElementById('cv').textContent    = Math.round(cr * 100) + '%';
    document.getElementById('rf').style.width    = (rr * 100) + '%';
    document.getElementById('rv').textContent    = Math.round(rr * 100) + '%';
    document.getElementById('gen').textContent   = 'GEN ' + tick;

    // Historique
    _coopHist.push(cr);
    _resHist.push(rr);
    if (_coopHist.length > 200) { _coopHist.shift(); _resHist.shift(); }

    _drawSparkline();
    _updateNarrative(cr, rr);

    // Détection d'événements toutes les 55 itérations
    if (tick % 55 === 0) _detectEvents(cr, rr);

    _prevCoop = cr;
    _prevRes  = rr;
  }

  // ── Sparkline ─────────────────────────────────────────────────────────────
  // TODO : ajouter une zone ombrée sous chaque courbe (area chart)

  function _drawSparkline() {
    const sw = _sparkCanvas.width;
    const sh = _sparkCanvas.height;
    _sparkCtx.clearRect(0, 0, sw, sh);
    _sparkCtx.fillStyle = 'rgba(0,0,0,0.25)';
    _sparkCtx.fillRect(0, 0, sw, sh);

    const _line = (data, color) => {
      if (data.length < 2) return;
      _sparkCtx.beginPath();
      _sparkCtx.strokeStyle = color;
      _sparkCtx.lineWidth   = 1.4;
      for (let i = 0; i < data.length; i++) {
        const x = (i / (data.length - 1)) * sw;
        const y = sh - data[i] * (sh - 5) - 2;
        i === 0 ? _sparkCtx.moveTo(x, y) : _sparkCtx.lineTo(x, y);
      }
      _sparkCtx.stroke();
    };

    _line(_resHist,  'rgba(0,210,145,0.65)');
    _line(_coopHist, 'rgba(68,170,255,0.90)');

    _sparkCtx.font      = '8px monospace';
    _sparkCtx.fillStyle = 'rgba(68,170,255,0.55)';
    _sparkCtx.fillText('coop', 3, 10);
    _sparkCtx.fillStyle = 'rgba(0,210,145,0.55)';
    _sparkCtx.fillText('res',  3, 20);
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

    el.textContent  = txt;
    el.style.color  = col;
  }

  // ── Log d'événements ──────────────────────────────────────────────────────

  function _detectEvents(cr, rr) {
    if (cr > 0.70 && _prevCoop <= 0.70) _logEvent('✦ Émergence d\'un réseau coopératif');
    if (cr < 0.20 && _prevCoop >= 0.20) _logEvent('⚠ Effondrement de la coopération');
    if (rr < 0.12 && _prevRes  >= 0.12) _logEvent('⚠ Crise écologique — ressources critiques');
    if (rr > 0.80 && _prevRes  <= 0.80) _logEvent('✦ Ressources abondantes — équilibre stable');
    if (cr > 0.50 && cr < 0.70 && rr > 0.50 && _prevCoop <= 0.50) _logEvent('~ Équilibre dynamique en cours');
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

  // ── Log externe (appelé par main.js) ─────────────────────────────────────

  function logEvent(msg) { _logEvent(msg); }

  // ── Synchronisation du bouton pause ──────────────────────────────────────

  function setPaused(paused) {
    document.getElementById('pbtn').textContent = paused ? '▶ Reprendre' : '⏸ Pause';
  }

  return { build, update, logEvent, setPaused };

})();
