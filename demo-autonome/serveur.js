#!/usr/bin/env node
/*
 * KAPTURE FAIRPLAY — démo autonome du bouton de signalement.
 *
 * Un seul fichier, aucune dépendance : Node.js ≥ 18 suffit.
 *
 *   node serveur.js              → http://localhost:5050
 *   node serveur.js --ouvrir     → ouvre aussi le navigateur
 *   node serveur.js --reset      → repart d'une base vide (efface donnees.json)
 *   node serveur.js --port 8095  (ou variable d'environnement PORT)
 *   node serveur.js --hote 0.0.0.0  → accessible depuis les autres machines du réseau (défaut : cette machine)
 *
 * Ce fichier remplace à lui seul les trois conteneurs du POC (MariaDB, API Spring Boot, Nginx) :
 *   1. il sert les pages de public/ : jeu de démo, overlay, SDK, console ;
 *   2. il implémente la même API que api/ : mêmes routes, mêmes clés JSON snake_case,
 *      mêmes messages d'erreur en français, mêmes codes (400 / 404 / 409 / 204), mêmes flux SSE ;
 *   3. il garde les tables dans donnees.json, comme le volume Docker de MariaDB.
 *
 * Le comportement est repris des services Java (api/src/main/java/fr/kapture/api/service/*),
 * contrat : API.md et docs/V2.md. Comme dans l'API Java, les variantes assignées et les
 * coupures restent en mémoire : elles sont perdues au redémarrage.
 */
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { exec } = require("node:child_process");

/* ════════════════════════════ Configuration ════════════════════════════ */

const args = process.argv.slice(2);
const argument = (nom) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined; };
const PORT = Number(argument("--port") ?? process.env.PORT ?? 5050);
const HOTE = argument("--hote") ?? process.env.HOST ?? "127.0.0.1";   // 0.0.0.0 : démo ouverte aux autres machines du réseau
const OUVRIR = args.includes("--ouvrir");
const RESET = args.includes("--reset");
const PUBLIC = path.join(__dirname, "public");
const FICHIER_DONNEES = path.join(__dirname, "donnees.json");

/* ═══════════════════ Données de départ (db/init/02-seed.sql) ═══════════════════ */

// Table appariement. La table nominative « testeur » n'est pas reprise : l'API ne la lit
// jamais, les bugs ne portent que le pseudonyme (cloisonnement).
const PSEUDONYMES = ["Storm_X9", "Nova_K42", "Echo_R7", "Vortex_B3", "Cipher_M8", "Drift_Z5"];

const SESSIONS = [
  { id: 41, pseudonyme: "Storm_X9", application: "othello", debut: "2026-10-19T09:02:11.000Z" },
  { id: 42, pseudonyme: "Storm_X9", application: "arena_fps", debut: "2026-10-19T14:10:00.000Z" },
  { id: 43, pseudonyme: "Nova_K42", application: "arena_fps", debut: "2026-10-19T14:12:45.000Z" },
  { id: 44, pseudonyme: "Echo_R7", application: "echecs", debut: "2026-10-19T15:30:20.000Z" },
  { id: 45, pseudonyme: "Vortex_B3", application: "othello", debut: "2026-10-20T10:05:00.000Z" },
  { id: 46, pseudonyme: "Cipher_M8", application: "simulation", debut: "2026-10-20T11:48:33.000Z" },
  { id: 47, pseudonyme: "Drift_Z5", application: "go", debut: "2026-10-20T16:20:05.000Z" },
  { id: 48, pseudonyme: "Nova_K42", application: "echecs", debut: "2026-10-21T08:55:12.000Z" },
];

/** ConfigBouton, dans l'ordre des champs du record Java (l'ordre compte : la console compare des JSON). */
function config(visible, couleur, taille, opacite, libelle, badge, animation, position) {
  return { visible, couleur, taille, opacite, libelle, badge, animation, position };
}

// Catalogue initial (docs/V2.md §5.2, config/InitialisationCatalogue.java).
const CONFIG_NEUTRE = config(true, "#64748b", "M", 1, "Signaler", { mode: "aucun" }, "aucune", "bas-droite");
const VARIANTES = [
  { id: 1, code: "NEUTRE", nom: "Neutre", intention: "NEUTRE", config: CONFIG_NEUTRE },
  { id: 2, code: "INCITATION_DOUCE", nom: "Incitation douce", intention: "INCITER",
    config: config(true, "#7c3aed", "M", 1, "Signaler un bug", { mode: "aucun" }, "respiration", "bas-droite") },
  { id: 3, code: "INCITATION_FORTE", nom: "Incitation forte", intention: "INCITER",
    config: config(true, "#f43f5e", "L", 1, "Un bug ? Signale-le !", { mode: "texte", texte: "!" }, "pulsation", "bas-droite") },
  { id: 4, code: "INCITATION_COMPTEUR", nom: "Compteur d'apparitions", intention: "INCITER",
    config: config(true, "#f59e0b", "L", 1, "Signaler", { mode: "compteur" }, "rebond", "bas-droite") },
  { id: 5, code: "DISSUASION_DISCRETE", nom: "Discrète", intention: "DISSUADER",
    config: config(true, "#475569", "S", 0.35, "", { mode: "aucun" }, "aucune", "haut-gauche") },
  { id: 6, code: "MASQUE", nom: "Masqué", intention: "DISSUADER",
    config: config(false, "#64748b", "M", 1, "Signaler", { mode: "aucun" }, "aucune", "bas-droite") },
];

// Listes fermées (énumérations du package dto/).
const TYPES_BUG = ["MAP", "AUTRE_JOUEUR", "GRAPHIQUE", "SON", "INTERFACE", "PERFORMANCE", "AUTRE"];
const ORIGINES_AFFICHAGE = ["DEFAUT", "OPERATEUR"];
const ORIGINES_APPARITION = ["JEU", "COMMANDE"];
const TYPES_INTERACTION = ["SURVOL", "OUVERTURE", "ANNULATION"];
const TYPES_COMMANDE = ["DECLENCHER_BUG"];

/* ═══════════════════════ Tables (persistées) et état en mémoire ═══════════════════════ */

const TABLES = ["evenements", "affichages", "commandes", "apparitions", "interactions"];
const db = Object.fromEntries(TABLES.map((t) => [t, []]));
const sequences = Object.fromEntries(TABLES.map((t) => [t, 0]));

const assignations = new Map();        // session → variante courante assignée (PUT …/variante)
const coupuresParSession = new Map();  // session → Map(titre → fin en ms, Infinity = sans fin)
const overlays = new Map();            // session → Set des flux SSE d'overlay ouverts
const consoles = new Set();            // flux SSE des consoles

function charger() {
  if (RESET) {
    fs.rmSync(FICHIER_DONNEES, { force: true });
    return;
  }
  try {
    const d = JSON.parse(fs.readFileSync(FICHIER_DONNEES, "utf8"));
    for (const t of TABLES) {
      if (!Array.isArray(d[t])) continue;
      db[t] = d[t];
      sequences[t] = d[t].reduce((max, l) => Math.max(max, l.id), 0);
    }
  } catch (e) {
    if (e.code !== "ENOENT") console.warn(`  donnees.json illisible (${e.message}) : démarrage sur une base vide.`);
  }
}

let minuteurSauvegarde = null;
function ecrireDonnees() {
  clearTimeout(minuteurSauvegarde);
  minuteurSauvegarde = null;
  fs.writeFileSync(FICHIER_DONNEES, JSON.stringify(db));
}
/** Écriture regroupée : au plus une fois toutes les 300 ms. */
function sauvegarder() {
  if (!minuteurSauvegarde) minuteurSauvegarde = setTimeout(ecrireDonnees, 300);
}

function inserer(table, ligne) {
  const enregistree = { id: ++sequences[table], ...ligne };
  db[table].push(enregistree);
  sauvegarder();
  return enregistree;
}

/* ═══════════════════════ Erreurs (exception/GlobalExceptionHandler) ═══════════════════════ */

class ErreurApi extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const invalide = (message) => new ErreurApi(400, message);
const introuvable = (message) => new ErreurApi(404, message);
const conflit = (message) => new ErreurApi(409, message);
const JSON_INVALIDE = "Corps JSON invalide.";

function exiger(condition, message) {
  if (!condition) throw invalide(message);
}

/* ═══════════════ Lecture des champs (même tolérance que Jackson côté Java) ═══════════════ */

const estObjet = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const vide = (s) => s === null || s.trim() === "";

/** Champ String : Jackson accepte aussi nombres et booléens, refuse objets et tableaux. */
function texte(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  throw invalide(JSON_INVALIDE);
}
/** Champ Integer / Long. */
function entier(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === "number" && Number.isInteger(v)) return v;
  if (typeof v === "string" && /^\s*[-+]?\d+\s*$/.test(v)) return Number(v);
  throw invalide(JSON_INVALIDE);
}
/** Champ Double. */
function reel(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  throw invalide(JSON_INVALIDE);
}
/** Champ Boolean. */
function booleen(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v;
  if (v === "true" || v === "false") return v === "true";
  throw invalide(JSON_INVALIDE);
}
/** JSON optionnel : objet s'il est présent (null JSON = absent). */
function objetOptionnel(v, message) {
  if (v === undefined || v === null) return null;
  exiger(estObjet(v), message);
  return v;
}

/**
 * Instant.parse (ISO_INSTANT, résolution stricte) : secondes obligatoires, fuseau Z ou ±hh:mm,
 * date réelle (pas de 30 février ni de 24:00, que Date.parse accepterait en les décalant).
 * Renvoie l'instant normalisé, en ms, UTC.
 */
const RE_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/i;
function parserDate(valeur, message) {
  const m = typeof valeur === "string" ? RE_INSTANT.exec(valeur) : null;
  exiger(m, message);
  const [an, mois, jour, h, min, s] = m.slice(1, 7).map(Number);
  const joursDuMois = new Date(Date.UTC(an, mois, 0)).getUTCDate();
  exiger(mois >= 1 && mois <= 12 && jour >= 1 && jour <= joursDuMois && h <= 23 && min <= 59 && s <= 59, message);
  const t = Date.parse(valeur);
  exiger(!Number.isNaN(t), message);
  return new Date(t).toISOString();
}
const maintenant = () => new Date().toISOString();

/** Égalité et tri « SQL » : la collation MariaDB par défaut ignore casse et accents. */
const comparerTexte = (a, b) => a.localeCompare(b, "fr", { sensitivity: "base" });
const egalSql = (a, b) => comparerTexte(a.trimEnd(), b.trimEnd()) === 0;

/* ═══════════════════════════ Contrôles partagés (ReferencesSession) ═══════════════════════════ */

function sessionOu404(id) {
  const session = SESSIONS.find((s) => s.id === id);
  if (!session) throw introuvable("Session inconnue.");
  return session;
}
/** Identifiant optionnel : null, ou ligne de la même session, sinon 400. */
function reference(table, session, id, message) {
  if (id === null) return null;
  const ligne = db[table].find((l) => l.id === id && l.session_id === session.id);
  exiger(ligne, message);
  return ligne;
}
const referenceAffichage = (s, id) => reference("affichages", s, id, "Affichage inconnu.");
const referenceApparition = (s, id) => reference("apparitions", s, id, "Apparition inconnue.");
const referenceCommande = (s, id) => reference("commandes", s, id, "Commande inconnue.");

/** ConfigBouton : contraintes Jakarta avec les messages exacts du contrat (§5.1). */
function validerConfig(c) {
  if (!estObjet(c)) throw invalide(JSON_INVALIDE);
  const visible = booleen(c.visible);
  const couleur = texte(c.couleur);
  const taille = texte(c.taille);
  const opacite = reel(c.opacite);
  const libelle = texte(c.libelle);
  const animation = texte(c.animation);
  const position = texte(c.position);
  let badge = null;
  if (c.badge !== undefined && c.badge !== null) {
    if (!estObjet(c.badge)) throw invalide(JSON_INVALIDE);
    badge = { mode: texte(c.badge.mode), texte: texte(c.badge.texte) };
  }
  exiger(visible !== null, "La visibilité est obligatoire.");
  exiger(couleur !== null && /^#[0-9a-fA-F]{6}$/.test(couleur), "Couleur invalide (format #rrggbb).");
  exiger(taille !== null && /^(S|M|L|XL)$/.test(taille), "Taille invalide.");
  exiger(opacite !== null && opacite >= 0.1 && opacite <= 1, "Opacité invalide (entre 0.1 et 1).");
  exiger(libelle === null || libelle.length <= 40, "Le libellé ne doit pas dépasser 40 caractères.");
  exiger(badge !== null && badge.mode !== null && /^(aucun|texte|compteur)$/.test(badge.mode), "Badge invalide.");
  exiger(badge.texte === null || badge.texte.length <= 3, "Le texte du badge ne doit pas dépasser 3 caractères.");
  exiger(animation !== null && /^(aucune|pulsation|rebond|secousse|lueur|respiration)$/.test(animation), "Animation invalide.");
  exiger(position !== null && /^(bas-droite|bas-gauche|haut-droite|haut-gauche)$/.test(position), "Position invalide.");
  // Comme le record Java : libellé absent = "" (icône seule), texte de badge null omis.
  const b = badge.texte === null ? { mode: badge.mode } : { mode: badge.mode, texte: badge.texte };
  return config(visible, couleur, taille, opacite, libelle ?? "", b, animation, position);
}

/* ════════════════════════════════ Réponses (dto/*Response) ════════════════════════════════ */

const varianteParId = (id) => VARIANTES.find((v) => v.id === id) ?? null;

const bugResponse = (e) => ({
  id: e.id, session_id: e.session_id, titre: e.titre, id_utilisateur: e.id_utilisateur,
  description: e.description, payload: e.payload, timestamp: e.timestamp, type_bug: e.type_bug,
  affichage_id: e.affichage_id, apparition_id: e.apparition_id,
});
const affichageResponse = (a) => ({
  id: a.id, session_id: a.session_id, variante_id: a.variante_id, code: varianteParId(a.variante_id)?.code ?? null,
  config: a.config, origine: a.origine, debut: a.debut, fin: a.fin,
});
const commandeResponse = (c) => ({
  id: c.id, session_id: c.session_id, type: c.type, parametres: c.parametres, statut: c.statut,
  message: c.message, cree_a: c.cree_a, traite_a: c.traite_a,
});
const apparitionResponse = (a) => ({
  id: a.id, session_id: a.session_id, titre: a.titre, origine: a.origine, commande_id: a.commande_id,
  affichage_id: a.affichage_id, payload: a.payload, timestamp: a.timestamp,
});
const interactionResponse = (i) => ({
  id: i.id, session_id: i.session_id, affichage_id: i.affichage_id, type: i.type, details: i.details, timestamp: i.timestamp,
});
/** EntreeChronologie (GET …/chronologie et événement SSE « chronologie »). */
const entree = (type, id, sessionId, timestamp, details) => ({ type, id, session_id: sessionId, timestamp, details });

/* ═══════════════════════════════ Flux SSE (FluxService) ═══════════════════════════════ */

function ouvrirSse(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
}
function envoyerSse(res, nom, donnee) {
  res.write(`event: ${nom}\ndata: ${JSON.stringify(donnee)}\n\n`);
}
const nombreOverlays = (sessionId) => overlays.get(sessionId)?.size ?? 0;

function publierAuxOverlays(sessionId, nom, donnee) {
  for (const res of overlays.get(sessionId) ?? []) envoyerSse(res, nom, donnee);
}
function publierChronologie(e) {
  for (const res of consoles) envoyerSse(res, "chronologie", e);
}
const connexion = (sessionId, n) => entree("CONNEXION", null, sessionId, maintenant(), { connecte: n > 0, overlays: n });

// Commentaire :ping toutes les 15 s (garde les connexions ouvertes derrière un proxy).
setInterval(() => {
  for (const res of consoles) res.write(":ping\n\n");
  for (const liste of overlays.values()) for (const res of liste) res.write(":ping\n\n");
}, 15_000).unref();

/* ═══════════════════════════ État des sessions (SessionService) ═══════════════════════════ */

/** Assignation en mémoire, sinon dernier affichage de la session, sinon NEUTRE / DEFAUT. */
function varianteCourante(sessionId) {
  const assignee = assignations.get(sessionId);
  if (assignee) return assignee;
  const dernier = db.affichages
    .filter((a) => a.session_id === sessionId)
    .sort((a, b) => b.debut.localeCompare(a.debut) || b.id - a.id)[0];
  if (dernier) {
    const v = varianteParId(dernier.variante_id);
    return { variante_id: v?.id ?? null, code: v?.code ?? null, origine: dernier.origine, config: dernier.config };
  }
  const neutre = VARIANTES.find((v) => v.code === "NEUTRE");
  return { variante_id: neutre.id, code: neutre.code, origine: "DEFAUT", config: neutre.config };
}

function etat(session) {
  const n = nombreOverlays(session.id);
  return {
    id: session.id, id_utilisateur: session.pseudonyme, application: session.application, debut: session.debut,
    connecte: n > 0, overlays: n, variante: varianteCourante(session.id), coupures: coupuresActives(session.id),
  };
}

/** Ferme les affichages encore ouverts (fin jamais antérieure au début). */
function fermerAffichages(sessionId, fin) {
  for (const a of db.affichages) {
    if (a.session_id === sessionId && a.fin === null) a.fin = fin < a.debut ? a.debut : fin;
  }
  sauvegarder();
}

/* ═══════════════════════════════ Coupures (CoupureService) ═══════════════════════════════ */

/** Coupures encore actives, triées par titre ; les coupures échues sont retirées. */
function coupuresActives(sessionId) {
  const parSession = coupuresParSession.get(sessionId);
  if (!parSession) return [];
  const t = Date.now();
  for (const [titre, fin] of parSession) if (fin <= t) parSession.delete(titre);
  return [...parSession]
    .map(([titre, fin]) => ({ titre, jusqua: fin === Infinity ? null : new Date(fin).toISOString() }))
    .sort((a, b) => (a.titre < b.titre ? -1 : a.titre > b.titre ? 1 : 0));
}
const estCoupe = (sessionId, titre) =>
  titre !== null && coupuresActives(sessionId).some((c) => c.titre === titre.trim());

/** Pousse la liste complète des coupures aux overlays de la session (événement « coupures »). */
function publierCoupures(sessionId) {
  publierAuxOverlays(sessionId, "coupures", coupuresActives(sessionId));
}
function validerTitreCoupure(titre) {
  exiger(!vide(titre), "Le titre du bug est obligatoire.");
  exiger(titre.length <= 100, "Le titre ne doit pas dépasser 100 caractères.");
  return titre.trim();
}

/* ═════════════════════════════════════ Routes ═════════════════════════════════════ */

/* ── v1 : POST /api/sessions/{id}/bugs (BugRequest + BugService) ── */
function creerBug(ctx) {
  const idSession = ctx.entierChemin(0, "id");
  const b = ctx.corps();
  const titre = texte(b.titre), idUtilisateur = texte(b.id_utilisateur), description = texte(b.description);
  const timestamp = texte(b.timestamp), typeBug = texte(b.type_bug);
  const affichageId = entier(b.affichage_id), apparitionId = entier(b.apparition_id);
  // Format (Jakarta)
  exiger(!vide(titre), "Le titre est obligatoire.");
  exiger(titre.length <= 100, "Le titre ne doit pas dépasser 100 caractères.");
  exiger(!vide(idUtilisateur), "Le pseudonyme est obligatoire.");
  exiger(idUtilisateur.length <= 30, "Le pseudonyme ne doit pas dépasser 30 caractères.");
  exiger(description === null || description.length <= 500, "La description ne doit pas dépasser 500 caractères.");
  exiger(b.payload !== undefined, "Le payload est obligatoire.");
  exiger(!vide(timestamp), "Le timestamp est obligatoire.");
  exiger(!vide(typeBug), "La catégorie est obligatoire.");
  // Sens (BugService)
  const session = sessionOu404(idSession);
  exiger(TYPES_BUG.includes(typeBug), "Catégorie inconnue.");
  const pseudonyme = PSEUDONYMES.find((p) => egalSql(p, idUtilisateur));
  exiger(pseudonyme, "Pseudonyme inconnu.");
  const instant = parserDate(timestamp, "Timestamp invalide.");
  exiger(estObjet(b.payload), "Le payload doit être un objet JSON.");
  const affichage = referenceAffichage(session, affichageId);
  const apparition = referenceApparition(session, apparitionId);

  const e = inserer("evenements", {
    session_id: session.id, titre, id_utilisateur: pseudonyme, description: description ?? "", payload: b.payload,
    timestamp: instant, type_bug: typeBug, affichage_id: affichage?.id ?? null, apparition_id: apparition?.id ?? null,
  });
  publierChronologie(entree("SIGNALEMENT", e.id, e.session_id, e.timestamp, bugResponse(e)));
  return [201, { id: e.id }];
}

/* ── v1 : GET /api/bugs — filtres, tri, pagination ── */
const PROPRIETES_TRI = { timestamp: "timestamp", titre: "titre", type_bug: "type_bug", id_utilisateur: "id_utilisateur" };

function listerBugs(ctx) {
  const q = ctx.query;
  const sessionId = ctx.entierRequete("session_id");
  const page = ctx.entierRequete("page");
  const taille = ctx.entierRequete("taille");

  const critere = q.get("tri") ?? "timestamp";
  exiger(Object.hasOwn(PROPRIETES_TRI, critere), `Paramètre de tri invalide : ${critere}`);
  const propriete = PROPRIETES_TRI[critere];
  const sens = q.get("ordre") ?? "desc";
  exiger(sens === "asc" || sens === "desc", `Ordre de tri invalide : ${sens}`);
  const numero = page ?? 0;
  const parPage = taille ?? 50;
  exiger(numero >= 0 && parPage >= 1 && parPage <= 200, "Pagination invalide (taille max : 200).");
  const depuis = q.has("depuis") ? parserDate(q.get("depuis"), "La date de début est invalide.") : null;
  const jusqua = q.has("jusqu_a") ? parserDate(q.get("jusqu_a"), "La date de fin est invalide.") : null;

  const filtre = (cle) => { const v = q.get(cle); return v === null || v.trim() === "" ? null : v.trim(); };
  const typeBug = filtre("type_bug"), titre = filtre("titre"), utilisateur = filtre("id_utilisateur");

  const lignes = db.evenements.filter((e) =>
    (typeBug === null || egalSql(e.type_bug, typeBug)) &&
    (titre === null || egalSql(e.titre, titre)) &&
    (utilisateur === null || egalSql(e.id_utilisateur, utilisateur)) &&
    (sessionId === null || e.session_id === sessionId) &&
    (depuis === null || e.timestamp >= depuis) &&
    (jusqua === null || e.timestamp <= jusqua));

  // Tri sur la colonne demandée, puis par id en dédoublonneur (même sens).
  const signe = sens === "asc" ? 1 : -1;
  const comparer = propriete === "timestamp" ? (a, b) => a.localeCompare(b) : comparerTexte;
  lignes.sort((a, b) => signe * (comparer(a[propriete], b[propriete]) || a.id - b.id));

  return [200, {
    total: lignes.length, page: numero, taille: parPage,
    resultats: lignes.slice(numero * parPage, (numero + 1) * parPage).map(bugResponse),
  }];
}

/* ── v2 : catalogue et sessions ── */
const listerVariantes = () => [200, VARIANTES];
const listerSessions = () => [200, SESSIONS.map(etat)];

/* ── PUT /api/sessions/{id}/variante ── */
function assignerVariante(ctx) {
  const idSession = ctx.entierChemin(0, "id");
  const b = ctx.corps();
  const varianteId = entier(b.variante_id);
  const cfg = b.config === undefined || b.config === null ? null : validerConfig(b.config);
  const session = sessionOu404(idSession);
  exiger((varianteId !== null) !== (cfg !== null), "Indiquer variante_id ou config.");
  let courante;
  if (varianteId !== null) {
    const v = varianteParId(varianteId);
    exiger(v, "Variante inconnue.");
    courante = { variante_id: v.id, code: v.code, origine: "OPERATEUR", config: v.config };
  } else {
    courante = { variante_id: null, code: null, origine: "OPERATEUR", config: cfg };
  }
  assignations.set(session.id, courante);
  publierAuxOverlays(session.id, "variante", courante);
  return [200, etat(session)];
}

/* ── POST /api/sessions/{id}/commandes (CommandeService) ── */
function creerCommande(ctx) {
  const idSession = ctx.entierChemin(0, "id");
  const b = ctx.corps();
  const type = texte(b.type);
  const parametres = b.parametres ?? null;
  const session = sessionOu404(idSession);
  exiger(TYPES_COMMANDE.includes(type), "Type de commande inconnu.");
  const titre = estObjet(parametres) ? parametres.titre : undefined;
  exiger(typeof titre === "string" && titre.trim() !== "", "Le titre du bug est obligatoire.");
  exiger(titre.length <= 100, "Le titre ne doit pas dépasser 100 caractères.");
  if (estCoupe(session.id, titre)) throw conflit("La récolte de ce bug est coupée : rétablissez-la avant de le déclencher.");
  if (nombreOverlays(session.id) === 0) throw conflit("Aucun overlay connecté pour cette session.");

  const c = inserer("commandes", {
    session_id: session.id, type, parametres, statut: "ENVOYEE", message: null, cree_a: maintenant(), traite_a: null,
  });
  const reponse = commandeResponse(c);
  publierAuxOverlays(session.id, "commande", reponse);
  publierChronologie(entree("COMMANDE", c.id, c.session_id, c.cree_a, reponse));
  return [201, reponse];
}

/* ── POST /api/commandes/{id}/resultat ── */
function resultatCommande(ctx) {
  const id = ctx.entierChemin(0, "id");
  const b = ctx.corps();
  const succes = booleen(b.succes), message = texte(b.message);
  exiger(succes !== null, "Le résultat (succes) est obligatoire.");
  exiger(message === null || message.length <= 200, "Le message ne doit pas dépasser 200 caractères.");
  const c = db.commandes.find((x) => x.id === id);
  if (!c) throw introuvable("Commande inconnue.");
  if (c.statut !== "ENVOYEE") throw conflit("Commande déjà traitée.");
  c.statut = succes ? "EXECUTEE" : "ECHEC";
  c.message = message;
  c.traite_a = maintenant();
  sauvegarder();
  const reponse = commandeResponse(c);
  publierChronologie(entree("COMMANDE", c.id, c.session_id, c.traite_a, reponse));
  return [200, reponse];
}

/* ── POST /api/sessions/{id}/affichages (CollecteService) ── */
function creerAffichage(ctx) {
  const idSession = ctx.entierChemin(0, "id");
  const b = ctx.corps();
  const varianteId = entier(b.variante_id), origine = texte(b.origine), timestamp = texte(b.timestamp);
  exiger(b.config !== undefined && b.config !== null, "La configuration est obligatoire.");
  const cfg = validerConfig(b.config);
  exiger(!vide(origine), "L'origine est obligatoire.");
  exiger(!vide(timestamp), "Le timestamp est obligatoire.");
  const session = sessionOu404(idSession);
  exiger(ORIGINES_AFFICHAGE.includes(origine), "Origine d'affichage inconnue (DEFAUT ou OPERATEUR).");
  const variante = varianteId === null ? null : varianteParId(varianteId);
  exiger(varianteId === null || variante, "Variante inconnue.");
  const debut = parserDate(timestamp, "Timestamp invalide.");

  fermerAffichages(session.id, debut);   // l'affichage précédent se termine quand le nouveau commence
  const a = inserer("affichages", {
    session_id: session.id, variante_id: variante?.id ?? null, config: cfg, origine, debut, fin: null,
  });
  publierChronologie(entree("AFFICHAGE", a.id, a.session_id, a.debut, affichageResponse(a)));
  return [201, { id: a.id }];
}

/* ── POST /api/sessions/{id}/apparitions — 204 si la récolte de ce bug est coupée ── */
function creerApparition(ctx) {
  const idSession = ctx.entierChemin(0, "id");
  const b = ctx.corps();
  const titre = texte(b.titre), origine = texte(b.origine), timestamp = texte(b.timestamp);
  const commandeId = entier(b.commande_id), affichageId = entier(b.affichage_id);
  exiger(!vide(titre), "Le titre est obligatoire.");
  exiger(titre.length <= 100, "Le titre ne doit pas dépasser 100 caractères.");
  exiger(!vide(origine), "L'origine est obligatoire.");
  exiger(!vide(timestamp), "Le timestamp est obligatoire.");
  const session = sessionOu404(idSession);
  if (estCoupe(session.id, titre)) return [204, null];
  exiger(ORIGINES_APPARITION.includes(origine), "Origine d'apparition inconnue (JEU ou COMMANDE).");
  const commande = referenceCommande(session, commandeId);
  const affichage = referenceAffichage(session, affichageId);
  const payload = objetOptionnel(b.payload, "Le payload doit être un objet JSON.");
  const instant = parserDate(timestamp, "Timestamp invalide.");

  const a = inserer("apparitions", {
    session_id: session.id, titre, origine, commande_id: commande?.id ?? null, affichage_id: affichage?.id ?? null,
    payload, timestamp: instant,
  });
  publierChronologie(entree("APPARITION", a.id, a.session_id, a.timestamp, apparitionResponse(a)));
  return [201, { id: a.id }];
}

/* ── POST /api/sessions/{id}/interactions ── */
function creerInteraction(ctx) {
  const idSession = ctx.entierChemin(0, "id");
  const b = ctx.corps();
  const type = texte(b.type), timestamp = texte(b.timestamp), affichageId = entier(b.affichage_id);
  exiger(!vide(type), "Le type d'interaction est obligatoire.");
  exiger(!vide(timestamp), "Le timestamp est obligatoire.");
  const session = sessionOu404(idSession);
  exiger(TYPES_INTERACTION.includes(type), "Type d'interaction inconnu (SURVOL, OUVERTURE ou ANNULATION).");
  const affichage = referenceAffichage(session, affichageId);
  const details = objetOptionnel(b.details, "Les détails doivent être un objet JSON.");
  const instant = parserDate(timestamp, "Timestamp invalide.");

  const i = inserer("interactions", {
    session_id: session.id, affichage_id: affichage?.id ?? null, type, details, timestamp: instant,
  });
  publierChronologie(entree("INTERACTION", i.id, i.session_id, i.timestamp, interactionResponse(i)));
  return [201, { id: i.id }];
}

/* ── Coupures : GET / PUT / DELETE /api/sessions/{id}/coupures[/{titre}] ── */
function listerCoupures(ctx) {
  const session = sessionOu404(ctx.entierChemin(0, "id"));
  return [200, coupuresActives(session.id)];
}

function couperBug(ctx) {
  const idSession = ctx.entierChemin(0, "id");
  const titreBrut = ctx.texteChemin(1);
  const b = ctx.corpsOptionnel();
  const duree = b === null ? null : entier(b.duree_secondes);
  if (duree !== null) {
    exiger(duree >= 1, "La durée doit être d'au moins 1 seconde.");
    exiger(duree <= 86400, "La durée ne doit pas dépasser 24 heures.");
  }
  const session = sessionOu404(idSession);
  const titre = validerTitreCoupure(titreBrut);
  if (!coupuresParSession.has(session.id)) coupuresParSession.set(session.id, new Map());
  coupuresParSession.get(session.id).set(titre, duree === null ? Infinity : Date.now() + duree * 1000);
  publierCoupures(session.id);
  return [200, etat(session)];
}

function retablirBug(ctx) {
  const idSession = ctx.entierChemin(0, "id");
  const titreBrut = ctx.texteChemin(1);
  const session = sessionOu404(idSession);
  coupuresParSession.get(session.id)?.delete(validerTitreCoupure(titreBrut));
  publierCoupures(session.id);
  return [200, etat(session)];
}

/* ── GET /api/sessions/{id}/chronologie (SuiviService) ── */
function chronologie(ctx) {
  const session = sessionOu404(ctx.entierChemin(0, "id"));
  const deLaSession = (table) => db[table].filter((l) => l.session_id === session.id);
  const entrees = [
    ...deLaSession("affichages").map((a) => entree("AFFICHAGE", a.id, a.session_id, a.debut, affichageResponse(a))),
    ...deLaSession("commandes").map((c) => entree("COMMANDE", c.id, c.session_id, c.cree_a, commandeResponse(c))),
    ...deLaSession("apparitions").map((a) => entree("APPARITION", a.id, a.session_id, a.timestamp, apparitionResponse(a))),
    ...deLaSession("interactions").map((i) => entree("INTERACTION", i.id, i.session_id, i.timestamp, interactionResponse(i))),
    ...deLaSession("evenements").map((e) => entree("SIGNALEMENT", e.id, e.session_id, e.timestamp, bugResponse(e))),
  ];
  // Par date croissante, puis type, puis id.
  entrees.sort((a, b) => a.timestamp.localeCompare(b.timestamp) || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0) || a.id - b.id);
  return [200, entrees];
}

/* ── GET /api/suivi/variantes (SuiviService.statistiquesVariantes) ── */
function statistiquesVariantes(ctx) {
  const sessionId = ctx.entierRequete("session_id");
  const dansLaSession = (l) => sessionId === null || l.session_id === sessionId;
  const nouveaux = () => ({
    affichages: 0, duree_ms: 0, apparitions: 0, signalements: 0, couvertes: new Set(), survols: 0, ouvertures: 0, annulations: 0,
  });
  // Une ligne par variante du catalogue (même sans affichage), dans l'ordre du catalogue.
  const parCode = new Map(VARIANTES.map((v) => [v.code, nouveaux()]));
  const compteurs = (code) => {
    if (!parCode.has(code)) parCode.set(code, nouveaux());
    return parCode.get(code);
  };

  const codeParAffichage = new Map();
  const t = Date.now();
  for (const a of db.affichages.filter(dansLaSession)) {
    const code = varianteParId(a.variante_id)?.code ?? "PERSONNALISEE";
    codeParAffichage.set(a.id, code);
    const c = compteurs(code);
    c.affichages += 1;
    const fin = a.fin === null ? t : Date.parse(a.fin);   // affichage encore ouvert : borné à maintenant
    c.duree_ms += Math.max(0, fin - Date.parse(a.debut));
  }
  const deLAffichage = (id) => compteurs(codeParAffichage.get(id) ?? "PERSONNALISEE");

  for (const a of db.apparitions) if (dansLaSession(a) && a.affichage_id !== null) deLAffichage(a.affichage_id).apparitions += 1;
  for (const i of db.interactions) {
    if (!dansLaSession(i) || i.affichage_id === null) continue;
    const c = deLAffichage(i.affichage_id);
    if (i.type === "SURVOL") c.survols += 1;
    else if (i.type === "OUVERTURE") c.ouvertures += 1;
    else if (i.type === "ANNULATION") c.annulations += 1;
  }
  for (const e of db.evenements) {
    if (!dansLaSession(e) || e.affichage_id === null) continue;
    const c = deLAffichage(e.affichage_id);
    c.signalements += 1;
    if (e.apparition_id !== null) c.couvertes.add(e.apparition_id);   // apparitions distinctes couvertes
  }

  const resultat = [];
  for (const [code, c] of parCode) {
    const v = VARIANTES.find((x) => x.code === code);
    if (!v && c.affichages === 0) continue;   // pas de ligne PERSONNALISEE vide
    resultat.push({
      variante_id: v?.id ?? null, code, nom: v?.nom ?? "Configuration personnalisée", intention: v?.intention ?? null,
      affichages: c.affichages, duree_ms: c.duree_ms, apparitions: c.apparitions, signalements: c.signalements,
      signalements_couvrant_apparition: c.couvertes.size, survols: c.survols, ouvertures: c.ouvertures,
      annulations: c.annulations, taux_signalement: c.apparitions === 0 ? null : c.couvertes.size / c.apparitions,
    });
  }
  return [200, resultat];
}

/* ── GET /api/classement — ajout de la démo (pas dans l'API Java) ── */

/** Rémunération : pour l'instant, chaque bug trouvé et signalé rapporte 1 €. */
const TARIF_EUROS_PAR_BUG = 1;

/**
 * Classement des joueurs par nombre de bugs signalés (tous les joueurs, même à 0).
 * Les joueurs n'apparaissent que sous leur pseudonyme : les données nominatives ne sortent
 * jamais de l'API (cloisonnement). Ex aequo : même rang (1, 1, 3).
 */
function classement() {
  const bugsParJoueur = new Map(PSEUDONYMES.map((p) => [p, 0]));
  for (const e of db.evenements) bugsParJoueur.set(e.id_utilisateur, (bugsParJoueur.get(e.id_utilisateur) ?? 0) + 1);
  const tries = [...bugsParJoueur]
    .map(([idUtilisateur, bugs]) => ({ idUtilisateur, bugs }))
    .sort((a, b) => b.bugs - a.bugs || comparerTexte(a.idUtilisateur, b.idUtilisateur));
  const joueurs = [];
  tries.forEach((j, i) => {
    const rang = i > 0 && tries[i - 1].bugs === j.bugs ? joueurs[i - 1].rang : i + 1;
    joueurs.push({ rang, id_utilisateur: j.idUtilisateur, bugs: j.bugs, gains_euros: j.bugs * TARIF_EUROS_PAR_BUG });
  });
  const totalBugs = joueurs.reduce((s, j) => s + j.bugs, 0);
  return [200, {
    tarif_euros: TARIF_EUROS_PAR_BUG,
    total_bugs: totalBugs,
    total_gains_euros: totalBugs * TARIF_EUROS_PAR_BUG,
    joueurs,
  }];
}

/* ── SSE overlay : GET /api/sessions/{id}/flux ── */
function fluxOverlay(ctx) {
  const session = sessionOu404(ctx.entierChemin(0, "id"));   // 404 en JSON avant d'ouvrir le flux
  const { res } = ctx;
  ouvrirSse(res);
  if (!overlays.has(session.id)) overlays.set(session.id, new Set());
  const liste = overlays.get(session.id);
  liste.add(res);
  envoyerSse(res, "variante", varianteCourante(session.id));   // variante courante dès la connexion
  publierCoupures(session.id);
  publierChronologie(connexion(session.id, liste.size));
  journal(`overlay connecté      session ${session.id} (${liste.size} overlay${liste.size > 1 ? "s" : ""})`);

  // Node voit la déconnexion tout de suite (Tomcat : au ping suivant).
  res.on("close", () => {
    if (!liste.delete(res)) return;
    const restants = liste.size;
    if (restants === 0) fermerAffichages(session.id, maintenant());
    publierChronologie(connexion(session.id, restants));
    journal(`overlay déconnecté    session ${session.id} (${restants} overlay${restants > 1 ? "s" : ""})`);
  });
}

/* ── SSE console : GET /api/flux ── */
function fluxConsole(ctx) {
  const { res } = ctx;
  ouvrirSse(res);
  res.write(":connecte\n\n");
  consoles.add(res);
  res.on("close", () => consoles.delete(res));
}

const ROUTES = [
  ["GET", /^\/api\/bugs$/, listerBugs],
  ["POST", /^\/api\/sessions\/([^/]+)\/bugs$/, creerBug],
  ["GET", /^\/api\/variantes$/, listerVariantes],
  ["GET", /^\/api\/sessions$/, listerSessions],
  ["PUT", /^\/api\/sessions\/([^/]+)\/variante$/, assignerVariante],
  ["POST", /^\/api\/sessions\/([^/]+)\/commandes$/, creerCommande],
  ["POST", /^\/api\/commandes\/([^/]+)\/resultat$/, resultatCommande],
  ["POST", /^\/api\/sessions\/([^/]+)\/affichages$/, creerAffichage],
  ["POST", /^\/api\/sessions\/([^/]+)\/apparitions$/, creerApparition],
  ["POST", /^\/api\/sessions\/([^/]+)\/interactions$/, creerInteraction],
  ["GET", /^\/api\/sessions\/([^/]+)\/coupures$/, listerCoupures],
  ["PUT", /^\/api\/sessions\/([^/]+)\/coupures\/([^/]+)$/, couperBug],
  ["DELETE", /^\/api\/sessions\/([^/]+)\/coupures\/([^/]+)$/, retablirBug],
  ["GET", /^\/api\/sessions\/([^/]+)\/chronologie$/, chronologie],
  ["GET", /^\/api\/suivi\/variantes$/, statistiquesVariantes],
  ["GET", /^\/api\/classement$/, classement],
  ["GET", /^\/api\/sessions\/([^/]+)\/flux$/, fluxOverlay],
  ["GET", /^\/api\/flux$/, fluxConsole],
];

/* ═════════════════════════════════ Serveur HTTP ═════════════════════════════════ */

const ENTIER = /^\s*[-+]?\d+\s*$/;

function repondreJson(res, status, corps) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(corps));
}

function lireCorps(req) {
  return new Promise((resolve, reject) => {
    const morceaux = [];
    let taille = 0;
    req.on("data", (m) => {
      taille += m.length;
      if (taille > 1_000_000) reject(new ErreurApi(413, "Corps de requête trop volumineux."));
      else morceaux.push(m);
    });
    req.on("end", () => resolve(Buffer.concat(morceaux).toString("utf8")));
    req.on("error", reject);
  });
}

/** Contexte passé aux routes : paramètres de chemin et de requête, corps JSON. */
function contexte(req, res, url, params, brut) {
  const parser = (optionnel) => {
    if (brut.trim() === "") {
      if (optionnel) return null;
      throw invalide(JSON_INVALIDE);
    }
    let v;
    try { v = JSON.parse(brut); } catch { throw invalide(JSON_INVALIDE); }
    if (v === null && optionnel) return null;
    if (!estObjet(v)) throw invalide(JSON_INVALIDE);
    return v;
  };
  const decoder = (s, nom) => { try { return decodeURIComponent(s); } catch { throw invalide(`Paramètre invalide : ${nom}.`); } };
  return {
    req, res, query: url.searchParams,
    corps: () => parser(false),
    corpsOptionnel: () => parser(true),
    texteChemin: (i) => decoder(params[i], "titre"),
    entierChemin(i, nom) {
      const v = decoder(params[i], nom);
      exiger(ENTIER.test(v), `Paramètre invalide : ${nom}.`);
      return Number(v);
    },
    entierRequete(nom) {
      const v = url.searchParams.get(nom);
      if (v === null || v.trim() === "") return null;
      exiger(ENTIER.test(v), `Paramètre invalide : ${nom}.`);
      return Number(v);
    },
  };
}

async function traiterApi(req, res, url) {
  let route = null;
  let params = [];
  let autreMethode = false;
  for (const [methode, motif, gestionnaire] of ROUTES) {
    const m = motif.exec(url.pathname);
    if (!m) continue;
    if (methode !== req.method) { autreMethode = true; continue; }
    route = gestionnaire;
    params = m.slice(1);
    break;
  }
  if (!route) {
    return autreMethode
      ? repondreJson(res, 405, { message: "Méthode non autorisée." })
      : repondreJson(res, 404, { message: "Route inconnue." });
  }
  try {
    const brut = await lireCorps(req);
    const resultat = route(contexte(req, res, url, params, brut));
    if (resultat === undefined) return;   // flux SSE : la route garde la réponse ouverte
    const [status, corps] = resultat;
    if (status === 204) {
      res.writeHead(204);
      res.end();
    } else {
      repondreJson(res, status, corps);
    }
    if (req.method !== "GET") journal(`${req.method.padEnd(6)} ${url.pathname} → ${status}`);
  } catch (e) {
    if (!(e instanceof ErreurApi)) {
      console.error(e);
      e = new ErreurApi(500, "Erreur interne du serveur.");
    }
    repondreJson(res, e.status, { message: e.message });
    journal(`${req.method.padEnd(6)} ${url.pathname} → ${e.status} ${e.message}`);
  }
}

const TYPES_MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function servirFichier(req, res, url) {
  const texteBrut = (status, message) => {
    res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(message);
  };
  let relatif;
  try { relatif = decodeURIComponent(url.pathname); } catch { return texteBrut(400, "Requête invalide."); }
  if (relatif.includes("\0")) return texteBrut(400, "Requête invalide.");   // fs.stat lèverait une exception
  const fichier = path.resolve(PUBLIC, "." + relatif);
  if (fichier !== PUBLIC && !fichier.startsWith(PUBLIC + path.sep)) return texteBrut(403, "Accès refusé.");

  fs.stat(fichier, (err, st) => {
    if (!err && st.isDirectory()) {
      // /overlay → /overlay/ (en gardant ?session=…) pour que les chemins relatifs restent justes
      if (!url.pathname.endsWith("/")) {
        res.writeHead(301, { Location: url.pathname + "/" + url.search });
        return res.end();
      }
      return envoyer(path.join(fichier, "index.html"));
    }
    if (err) return texteBrut(404, `Introuvable : ${url.pathname}`);
    envoyer(fichier);
  });

  function envoyer(f) {
    fs.stat(f, (err, st) => {
      if (err || !st.isFile()) return texteBrut(404, `Introuvable : ${url.pathname}`);
      res.writeHead(200, {
        "Content-Type": TYPES_MIME[path.extname(f).toLowerCase()] ?? "application/octet-stream",
        "Content-Length": st.size,
        "Cache-Control": "no-cache",
      });
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(f).on("error", () => res.destroy()).pipe(res);
    });
  }
}

const serveur = http.createServer((req, res) => {
  // Filet de sécurité : une requête malformée ne doit jamais arrêter le serveur.
  try {
    let url;
    try { url = new URL(req.url, "http://localhost"); } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Requête invalide.");
    }
    if (url.pathname.startsWith("/api/")) return void traiterApi(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") return repondreJson(res, 405, { message: "Méthode non autorisée." });
    servirFichier(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) repondreJson(res, 500, { message: "Erreur interne du serveur." });
    else res.end();
  }
});

function journal(ligne) {
  const heure = new Date().toLocaleTimeString("fr-FR");
  console.log(`  ${heure}  ${ligne}`);
}

function ouvrirNavigateur(adresse) {
  const commande = process.platform === "win32" ? `start "" "${adresse}"`
    : process.platform === "darwin" ? `open "${adresse}"`
      : `xdg-open "${adresse}"`;
  exec(commande, (err) => err && console.log(`  (ouvre ${adresse} dans ton navigateur)`));
}

/* ═════════════════════════════════ Démarrage ═════════════════════════════════ */

charger();

serveur.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.error(`\n  Le port ${PORT} est déjà utilisé. Lance la démo sur un autre port :\n    node serveur.js --port ${PORT + 1}\n`);
    process.exit(1);
  }
  throw e;
});

serveur.listen(PORT, HOTE, () => {
  const base = `http://localhost:${PORT}`;
  const nb = db.evenements.length;
  console.log(`
  ┌──────────────────────────────────────────────────────────────┐
  │  KAPTURE FAIRPLAY — démo autonome du bouton de signalement   │
  └──────────────────────────────────────────────────────────────┘

    Jeu de démo + panneau opérateur  ${base}/
    Console complète                 ${base}/console/
    API (JSON)                       ${base}/api/bugs

    Données : donnees.json (${nb} signalement${nb > 1 ? "s" : ""}) · node serveur.js --reset pour repartir de zéro
    Ctrl+C pour arrêter.
`);
  if (OUVRIR) ouvrirNavigateur(`${base}/`);
});

// Ctrl+C : on écrit les dernières données avant de quitter.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (minuteurSauvegarde) ecrireDonnees();
    process.exit(0);
  });
}
