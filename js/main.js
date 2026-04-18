/**
 * main.js — Point d'entrée et boucle principale
 *
 * Orchestre les modules Sim, Render et UI.
 * Gère le redimensionnement du canevas et l'état pause/reprise.
 */

(() => {

  // ── Dimensions du monde ───────────────────────────────────────────────────
  let W, H;

  const canvas = document.getElementById('world');

  // ── État ──────────────────────────────────────────────────────────────────
  let paused = false;

  // ── Redimensionnement ─────────────────────────────────────────────────────

  function resize() {
    const wrap = document.getElementById('cw');
    W = wrap.clientWidth;
    H = wrap.clientHeight;
    Render.resize(W, H);
    Sim.resizeSpatial(W, H, params.visibility);
  }

  // ── Callbacks UI ─────────────────────────────────────────────────────────

  function onScenario(sc) {
    Sim.init(W, H, params);
    UI.logEvent('Scénario : ' + sc.name);
  }

  function onParamChange(key, value) {
    if (key === 'numAgents') Sim.setPopulation(value, W, H);
    if (key === 'visibility') Sim.resizeSpatial(W, H, value);
  }

  function onPause() {
    paused = !paused;
    UI.setPaused(paused);
    if (!paused) requestAnimationFrame(loop);
  }

  // ── Boucle principale ─────────────────────────────────────────────────────

  function loop() {
    if (paused) return;

    // Deux pas de simulation par frame (accélération sans surcharge visuelle)
    Sim.step(W, H, params);
    Sim.step(W, H, params);

    Render.frame(W, H, Sim.agents, Sim.resources, Sim.RGRID, params.visibility);
    UI.update(Sim.agents, Sim.resources, Sim.tick);

    requestAnimationFrame(loop);
  }

  // ── Démarrage ─────────────────────────────────────────────────────────────

  function boot() {
    Render.init(canvas);  // initialiser _canvas avant tout appel à resize()
    resize();
    UI.build(onScenario, onParamChange, onPause);
    Sim.init(W, H, params);
    UI.logEvent('Simulation initialisée');
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', () => {
    resize();
  });

  window.addEventListener('DOMContentLoaded', boot);

})();
