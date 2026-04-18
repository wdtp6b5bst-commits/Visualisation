/**
 * simulation.js — Moteur de simulation du Dilemme des Communs
 * STATUS : FINALISÉ
 *
 * Implémente un Jeu de Biens Publics (PGG) spatial évolutif en espace
 * continu 2D toroïdal. Les agents ont des stratégies continues sur [0, 1]
 * (0 = défecteur pur, 1 = coopérateur pur) qui évoluent par imitation
 * locale des voisins les plus performants.
 *
 * Modèle théorique :
 *   Payoff_i = (1 - c_i) + (1 - excl)·r·ΣC/n + excl·r·c_i
 *   où  c_i  = stratégie de l'agent i (contribution)
 *       excl = paramètre d'excludabilité ∈ [0, 1]
 *       r    = multiplicateur de synergie
 *       n    = taille du groupe (voisinage + soi)
 *
 *   excl = 0 → communs purs (tragédie possible si r < n)
 *   excl = 1 → privatisation totale (pas de bien public, pas de dilemme)
 *
 * Références :
 *   Hauert & Doebeli (2004) Nature — Spatial structure and PGG
 *   Fehr & Gächter (2002) Nature — Altruistic punishment
 *   Ostrom (1990) — Governing the Commons
 */

const Sim = (() => {

  // ── État interne ──────────────────────────────────────────────────────────

  let _agents    = [];
  let _resources = null; // Float32Array de taille RGRID × RGRID, valeurs ∈ [0, 1]
  let _tick      = 0;

  /** Résolution de la grille de ressources (côté en cellules). */
  const RGRID = 80;

  // ── Index spatial ─────────────────────────────────────────────────────────
  //
  // Grille de hachage 2D pour réduire la complexité des requêtes de
  // voisinage de O(N²) à O(N · k), où k est le nombre moyen de voisins
  // dans une cellule de la grille.
  //
  // La taille de cellule est fixée à max(40px, rayon de visibilité)
  // pour garantir qu'une requête de rayon r ne parcourt jamais plus de
  // 4 cellules dans chaque direction.

  let _sCellSz, _sCols, _sRows, _sGrid;

  function _spatialInit(w, h, visR) {
    _sCellSz = Math.max(40, visR);
    _sCols   = Math.ceil(w / _sCellSz) + 1;
    _sRows   = Math.ceil(h / _sCellSz) + 1;
    _sGrid   = Array.from({ length: _sCols * _sRows }, () => []);
  }

  function _spatialRebuild() {
    for (const cell of _sGrid) cell.length = 0;
    for (let i = 0; i < _agents.length; i++) {
      const a  = _agents[i];
      const cx = Math.floor(a.x / _sCellSz) % _sCols;
      const cy = Math.floor(a.y / _sCellSz) % _sRows;
      _sGrid[cy * _sCols + cx].push(i);
    }
  }

  /**
   * Retourne les indices des agents dans le disque de centre (x, y) et
   * de rayon r, en tenant compte du wrapping toroïdal.
   *
   * @param {number} x  - coordonnée x du centre
   * @param {number} y  - coordonnée y du centre
   * @param {number} r  - rayon de la requête
   * @param {number} w  - largeur du monde (pour le wrap)
   * @param {number} h  - hauteur du monde (pour le wrap)
   * @returns {number[]} indices des agents voisins
   */
  function _spatialQuery(x, y, r, w, h) {
    const r2  = r * r;
    const cR  = Math.ceil(r / _sCellSz);
    const cx0 = Math.floor(x / _sCellSz);
    const cy0 = Math.floor(y / _sCellSz);
    const out  = [];
    const seen = new Uint8Array(_agents.length);

    for (let dy = -cR; dy <= cR; dy++) {
      for (let dx = -cR; dx <= cR; dx++) {
        const cx   = ((cx0 + dx) % _sCols + _sCols) % _sCols;
        const cy   = ((cy0 + dy) % _sRows + _sRows) % _sRows;
        const cell = _sGrid[cy * _sCols + cx];
        for (const j of cell) {
          if (seen[j]) continue;
          seen[j] = 1;
          const b = _agents[j];
          // Distance toroïdale (wrap sur les deux axes)
          let bx = b.x - x;
          let by = b.y - y;
          if (bx >  w / 2) bx -= w;
          else if (bx < -w / 2) bx += w;
          if (by >  h / 2) by -= h;
          else if (by < -h / 2) by += h;
          if (bx * bx + by * by <= r2) out.push(j);
        }
      }
    }
    return out;
  }

  // ── Création d'agent ──────────────────────────────────────────────────────

  /**
   * Crée un agent avec position et stratégie initiales.
   *
   * @param {number}  w      - largeur du monde
   * @param {number}  h      - hauteur du monde
   * @param {number=} x      - position x (aléatoire si omis)
   * @param {number=} y      - position y (aléatoire si omis)
   * @param {number=} strat  - stratégie initiale ∈ [0,1] (aléatoire si omis)
   */
  function _mkAgent(w, h, x, y, strat) {
    return {
      x:        x     ?? Math.random() * w,
      y:        y     ?? Math.random() * h,
      vx:       (Math.random() - 0.5) * 0.7,
      vy:       (Math.random() - 0.5) * 0.7,
      strategy: strat ?? Math.random(),  // 0 = défecteur, 1 = coopérateur
      fitness:  1.0,
      age:      0,
      pulse:    Math.random() * Math.PI * 2, // phase pour animation sinusoïdale
      trail:    [],                           // {x, y, s}[] — historique de positions
    };
  }

  // ── Diffusion des ressources ──────────────────────────────────────────────

  /**
   * Lisse le champ de ressources par une convolution 5-points (croix de Moore)
   * sur tore. Simule la diffusion spatiale des ressources communes.
   * Appelée toutes les 8 itérations pour ne pas écraser les gradients locaux.
   */
  function _diffuse() {
    const tmp = new Float32Array(_resources.length);
    for (let y = 0; y < RGRID; y++) {
      for (let x = 0; x < RGRID; x++) {
        const i = y * RGRID + x;
        // Pondération : 50 % centre, 50 % 4 voisins (équivaut à α = 0.5)
        let s = _resources[i] * 4;
        s += _resources[((y - 1 + RGRID) % RGRID) * RGRID + x];
        s += _resources[((y + 1)         % RGRID) * RGRID + x];
        s += _resources[y * RGRID + (x - 1 + RGRID) % RGRID];
        s += _resources[y * RGRID + (x + 1)         % RGRID];
        tmp[i] = s / 8;
      }
    }
    _resources.set(tmp);
  }

  // ── API publique ──────────────────────────────────────────────────────────

  /**
   * Initialise (ou réinitialise) la simulation.
   *
   * @param {number} w - largeur du canevas en pixels
   * @param {number} h - hauteur du canevas en pixels
   * @param {object} p - objet `params` courant
   */
  function init(w, h, p) {
    _tick    = 0;
    _agents  = [];

    // Champ de ressources : variation spatiale initiale pour briser la symétrie
    _resources = new Float32Array(RGRID * RGRID);
    for (let i = 0; i < _resources.length; i++) {
      _resources[i] = 0.50 + 0.50 * Math.random();
    }

    const n = Math.round(p.numAgents);
    for (let i = 0; i < n; i++) _agents.push(_mkAgent(w, h));

    _spatialInit(w, h, p.visibility);
  }

  /**
   * Calcule une itération complète de la simulation.
   *
   * Ordre des opérations :
   *   1. Jeu de Biens Publics + consommation des ressources
   *   2. Mise à jour de la fitness (moyenne exponentielle mobile)
   *   3. Évolution par imitation (règle de Fermi) + mutation
   *   4. Déplacement des agents (marche aléatoire toroïdale)
   *   5. Régénération des ressources (croissance logistique + diffusion)
   *
   * @param {number} w - largeur du monde (pixels)
   * @param {number} h - hauteur du monde (pixels)
   * @param {object} p - paramètres courants
   */
  function step(w, h, p) {
    const N     = _agents.length;
    const excl  = p.excludability;
    const mult  = p.multiplier;
    const visR  = p.visibility;
    const visR2 = visR * visR;
    const rszX  = w / RGRID;
    const rszY  = h / RGRID;

    _spatialRebuild();
    const payoffs = new Float32Array(N);

    // ── Étape 1 : Jeu de Biens Publics ─────────────────────────────────────
    for (let i = 0; i < N; i++) {
      const a  = _agents[i];
      const ci = a.strategy;

      // Ressource locale sous l'agent
      const rx  = Math.min(RGRID - 1, Math.floor(a.x / rszX));
      const ry  = Math.min(RGRID - 1, Math.floor(a.y / rszY));
      const ri  = ry * RGRID + rx;
      const res = _resources[ri];

      // Construction du groupe (voisins + soi)
      const nb = _spatialQuery(a.x, a.y, visR, w, h);
      if (!nb.includes(i)) nb.push(i);
      const n    = nb.length;
      let   sumC = 0;
      for (const j of nb) sumC += _agents[j].strategy;

      // Payoff PGG avec excludabilité :
      //   terme public  = part des bénéfices collectifs accessibles à tous
      //   terme privé   = part des bénéfices réservés au contributeur
      const pub  = (1 - excl) * mult * sumC / n;
      const priv = excl * mult * ci;
      // La ressource locale module le payoff global (scarcité = moins de gain)
      payoffs[i] += ((1 - ci) + pub + priv) * (0.35 + 0.65 * res);

      // Consommation des communs : les défecteurs sur-exploitent
      // L'effet est amplifié quand l'excludabilité est faible (accès ouvert)
      const drain = ((1 - ci) * 0.18 + ci * 0.03) * (1 - excl) * 0.004;
      _resources[ri] = Math.max(0, _resources[ri] - drain);

      // Punition altruiste : un coopérateur sanctionne un défecteur voisin
      // avec une probabilité p.punishment × propre_stratégie.
      // Coût symétrique : punit (-0.38) / punisseur (-0.07).
      if (p.punishment > 0 && ci > 0.5) {
        for (const j of nb) {
          if (j === i) continue;
          const bj = _agents[j];
          if (bj.strategy < 0.3 && Math.random() < p.punishment * ci) {
            payoffs[j] -= 0.38 * p.punishment;
            payoffs[i] -= 0.07 * p.punishment;
          }
        }
      }
    }

    // ── Étape 2 : Mise à jour fitness (EMA α = 0.13) ───────────────────────
    for (let i = 0; i < N; i++) {
      _agents[i].fitness = _agents[i].fitness * 0.87
        + Math.max(0, payoffs[i]) * 0.13;
    }

    // ── Étape 3 : Évolution par imitation + mutation ───────────────────────
    //
    // Règle de Fermi (approximation linéaire) :
    //   P(i copie j) ≈ ΔF / (F_max + F_i) · κ
    // où κ = 0.14 est un facteur de mise à l'échelle empirique qui contrôle
    // la vitesse de convergence sans produire une sélection trop brutale.
    //
    // Les nouvelles stratégies sont calculées en parallèle pour éviter que
    // l'ordre de mise à jour ne biaise l'évolution.

    const newStrats = new Float32Array(N);
    for (let i = 0; i < N; i++) newStrats[i] = _agents[i].strategy;

    for (let i = 0; i < N; i++) {
      const a  = _agents[i];
      const nb = _spatialQuery(a.x, a.y, visR, w, h);

      let bestF = a.fitness;
      let bestS = a.strategy;
      for (const j of nb) {
        if (j !== i && _agents[j].fitness > bestF) {
          bestF = _agents[j].fitness;
          bestS = _agents[j].strategy;
        }
      }

      if (bestF > a.fitness) {
        const delta = bestF - a.fitness;
        const norm  = bestF + a.fitness + 0.001;
        if (Math.random() < (delta / norm) * 0.14) {
          newStrats[i] = bestS;
        }
      }

      // Mutation : bruit gaussien approché (somme de deux uniformes)
      if (Math.random() < p.mutation) {
        const noise = (Math.random() - 0.5) + (Math.random() - 0.5);
        newStrats[i] = Math.max(0, Math.min(1, newStrats[i] + noise * 0.12));
      }
    }

    for (let i = 0; i < N; i++) _agents[i].strategy = newStrats[i];

    // ── Étape 4 : Déplacement (marche aléatoire toroïdale) ─────────────────
    for (const a of _agents) {
      // Enregistre la position courante avant déplacement (pour le rendu trail)
      a.trail.push({ x: a.x, y: a.y, s: a.strategy });
      if (a.trail.length > 14) a.trail.shift();

      // Perturbation aléatoire + amortissement visqueux
      a.vx += (Math.random() - 0.5) * 0.38;
      a.vy += (Math.random() - 0.5) * 0.38;

      // Limite de vitesse (norme L2)
      const spd = Math.hypot(a.vx, a.vy);
      if (spd > 1.4) { a.vx *= 1.4 / spd; a.vy *= 1.4 / spd; }
      a.vx *= 0.93;
      a.vy *= 0.93;

      // Intégration + wrap toroïdal
      a.x = (a.x + a.vx + w) % w;
      a.y = (a.y + a.vy + h) % h;
      a.age++;
    }

    // ── Étape 5 : Régénération des ressources ──────────────────────────────
    //
    // Croissance logistique discrète :
    //   R_{t+1} = R_t + rg · R_t · (1 - R_t) + rg · seed
    // Le terme `seed` (rg · 0.35) garantit la recolonisation des zones
    // totalement épuisées (R_t = 0), évitant les états absorbants.

    const rg = p.regeneration;
    for (let i = 0; i < _resources.length; i++) {
      _resources[i] = Math.min(
        1,
        _resources[i] + rg * _resources[i] * (1 - _resources[i]) + rg * 0.35,
      );
    }

    // Diffusion spatiale toutes les 8 itérations (lissage du champ)
    if (_tick % 8 === 0) _diffuse();

    _tick++;
  }

  /**
   * Ajuste la taille de la population sans réinitialiser la simulation.
   * Les nouveaux agents sont insérés à des positions aléatoires.
   *
   * @param {number} n - cible de population
   * @param {number} w - largeur du monde
   * @param {number} h - hauteur du monde
   */
  function setPopulation(n, w, h) {
    n = Math.round(n);
    while (_agents.length < n) _agents.push(_mkAgent(w, h));
    while (_agents.length > n) {
      _agents.splice(Math.floor(Math.random() * _agents.length), 1);
    }
  }

  /**
   * Reconstruit l'index spatial après un changement de visibilité ou de
   * dimensions du canevas.
   *
   * @param {number} w    - nouvelle largeur
   * @param {number} h    - nouvelle hauteur
   * @param {number} visR - nouveau rayon de visibilité
   */
  function resizeSpatial(w, h, visR) {
    _spatialInit(w, h, visR);
  }

  // ── Interface publique ────────────────────────────────────────────────────

  return {
    init,
    step,
    setPopulation,
    resizeSpatial,
    /** Tableau des agents (lecture seule — ne pas modifier directement). */
    get agents()    { return _agents; },
    /** Champ de ressources Float32Array RGRID×RGRID (lecture seule). */
    get resources() { return _resources; },
    /** Numéro d'itération courant. */
    get tick()      { return _tick; },
    /** Résolution de la grille de ressources. */
    RGRID,
  };

})();
