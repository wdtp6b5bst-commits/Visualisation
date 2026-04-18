/**
 * config.js — Scénarios et définitions des paramètres
 *
 * Ce module expose deux objets globaux :
 *   - SCENARIOS : préréglages narratifs
 *   - PDEFS     : métadonnées des curseurs (bornes, décimales, etc.)
 *
 * Il initialise également l'objet `params` utilisé par toute la simulation.
 */

// ── Scénarios préchargés ────────────────────────────────────────────────────
// Chaque scénario représente un contexte socio-économique distinct.
// Les valeurs des paramètres ont été calibrées pour produire des dynamiques
// caractéristiques observables dans les 60 premières secondes de simulation.

const SCENARIOS = [
  {
    name: 'Tragédie des communs',
    desc: 'Accès libre, aucune punition — effondrement classique',
    p: {
      numAgents:    200,
      excludability: 0.05,
      visibility:    65,
      regeneration:  0.008,
      punishment:    0.00,
      multiplier:    2.5,
      mutation:      0.015,
    },
  },
  {
    name: 'Village coopératif',
    desc: 'Petite communauté, réciprocité locale, punition modérée',
    p: {
      numAgents:    80,
      excludability: 0.30,
      visibility:    120,
      regeneration:  0.020,
      punishment:    0.40,
      multiplier:    3.5,
      mutation:      0.008,
    },
  },
  {
    name: 'Société de surveillance',
    desc: 'Visibilité maximale, punition forte — coopération forcée ?',
    p: {
      numAgents:    160,
      excludability: 0.10,
      visibility:    280,
      regeneration:  0.012,
      punishment:    0.90,
      multiplier:    3.0,
      mutation:      0.005,
    },
  },
  {
    name: 'Privatisation totale',
    desc: 'Ressources entièrement privatisées — inégalités maximales',
    p: {
      numAgents:    120,
      excludability: 0.95,
      visibility:    80,
      regeneration:  0.020,
      punishment:    0.00,
      multiplier:    2.0,
      mutation:      0.010,
    },
  },
  {
    name: 'Émergence spontanée',
    desc: 'Conditions favorables à la coopération volontaire',
    p: {
      numAgents:    150,
      excludability: 0.35,
      visibility:    130,
      regeneration:  0.022,
      punishment:    0.25,
      multiplier:    4.5,
      mutation:      0.008,
    },
  },
];

// ── Définitions des curseurs ────────────────────────────────────────────────
// Chaque entrée décrit un paramètre manipulable par l'utilisateur.
// `dec` = nombre de décimales affichées dans le panneau.

const PDEFS = [
  {
    key:   'numAgents',
    label: 'Acteurs',
    desc:  'Taille de la population',
    min: 20,  max: 400,  step: 10,    dec: 0,
  },
  {
    key:   'excludability',
    label: 'Excludabilité',
    desc:  'Degré de privatisation des ressources (0 = communs purs)',
    min: 0,   max: 1,    step: 0.01,  dec: 2,
  },
  {
    key:   'visibility',
    label: 'Visibilité',
    desc:  'Rayon d\'interaction et d\'observation',
    min: 20,  max: 300,  step: 5,     dec: 0,
  },
  {
    key:   'regeneration',
    label: 'Régénération',
    desc:  'Vitesse de récupération des ressources communes',
    min: 0.001, max: 0.05, step: 0.001, dec: 3,
  },
  {
    key:   'punishment',
    label: 'Punition',
    desc:  'Intensité de la sanction altruiste des défecteurs',
    min: 0,   max: 1,    step: 0.01,  dec: 2,
  },
  {
    key:   'multiplier',
    label: 'Synergie ×',
    desc:  'Facteur multiplicateur du bien public',
    min: 1,   max: 6,    step: 0.1,   dec: 1,
  },
  {
    key:   'mutation',
    label: 'Mutation',
    desc:  'Taux de dérive aléatoire des stratégies',
    min: 0,   max: 0.1,  step: 0.002, dec: 3,
  },
];

// ── État courant des paramètres ─────────────────────────────────────────────
// Objet mutable partagé entre tous les modules.
// Correspond aux valeurs par défaut du scénario "Émergence spontanée".

const params = {
  numAgents:    150,
  excludability: 0.35,
  visibility:    130,
  regeneration:  0.022,
  punishment:    0.25,
  multiplier:    4.5,
  mutation:      0.008,
};
