/*
 * Page du jeu de démo : elle joue le rôle d'un vrai jeu web qui intègre Kapture.
 * Reprise de front/src/demo/DemoGame.vue, en JavaScript sans framework : le jeu ne charge
 * de Kapture que le SDK (/sdk/kapture-overlay.js, balise <script> dans index.html).
 *
 * Le panneau opérateur, à droite, est la console Kapture en mode panneau (/console/?panneau=42) :
 * une autre application, dans une iframe, qui ne parle qu'à l'API.
 */
(function () {
  "use strict";

  const { Jeu, BUGS, DUREES } = window.NeonDrift;

  const params = new URLSearchParams(location.search);
  const session = params.get("session") ?? "42";
  const pseudo = params.get("user") ?? "Storm_X9";

  /** Le jeu connaît ses propres bugs (noms affichés dans le HUD et les coulisses). */
  const NOMS_BUGS = {
    BUG1: "Traverse les murs",
    BUG2: "Perte d'une vie sans raison",
    BUG3: "Score doublé 30 s",
    BUG4: "Commandes inversées 10 s",
    BUG5: "Texture manquante",
  };
  const nomBug = (t) => NOMS_BUGS[t] ?? t;

  const $ = (id) => document.getElementById(id);
  const page = $("page");
  const scene = $("scene");
  const canvas = $("canvas");

  /* ── Le jeu ── */
  let sdk = null;
  const jeu = new Jeu(canvas, {
    change: rafraichir,
    bugSpontane: (titre) => sdk && sdk.bugAppeared(titre, jeu.etat()),
  });

  /* ── Intégration Kapture : c'est le SEUL code Kapture du jeu ── */
  function monterKapture() {
    if (sdk) return;
    sdk = window.KaptureOverlay.mount({
      session,
      user: pseudo,
      baseUrl: location.origin,
      container: scene,                                   // l'overlay couvre la zone de jeu, pas le panneau opérateur
      getState: () => jeu.etat(),                         // joint à chaque signalement
      onTriggerBug: (titre) => jeu.declencher(titre),     // bug demandé par la console ; false = échec
      onReportOpened: () => (jeu.pause = true),
      onReportClosed: () => (jeu.pause = false),
      onMessage: tracer,                                  // journal des échanges (coulisses)
    });
  }

  /*
   * ── Panneau opérateur : la console Kapture, réduite à la session du jeu ──
   * Comme dans le POC (où le panneau ouvre son flux avant que l'overlay existe), l'overlay est monté
   * une fois le panneau chargé : son « En direct » voit ainsi la connexion et la première variante.
   * Le jeu ne dépend pas du panneau : au pire, l'overlay est monté au bout de 2 s.
   */
  const panneauOperateur = $("console");
  panneauOperateur.addEventListener("load", monterKapture, { once: true });
  setTimeout(monterKapture, 2000);
  panneauOperateur.src = "/console/?panneau=" + encodeURIComponent(session);

  /* ══════════════════════════════ HUD ══════════════════════════════ */

  const hudScore = $("hud-score");
  const hudNiveau = $("hud-niveau");
  const hudVies = $("hud-vies");
  const hudViesBloc = $("hud-vies-bloc");
  const hudEffets = $("hud-effets");
  const lignesEffets = new Map();   // titre → { el, barre }

  function rafraichir() {
    hudScore.textContent = String(jeu.score);
    hudNiveau.textContent = String(jeu.niveau);
    majVies(jeu.vies);
    majEffets();
  }

  /** Cœurs : celui qu'on perd s'envole (×2 et fondu), ceux qu'on regagne arrivent en rebond. */
  let premierAffichage = true;   // comme le TransitionGroup du POC : pas d'animation pour les cœurs de départ
  function majVies(vies) {
    hudViesBloc.setAttribute("aria-label", `${vies} vies`);
    const presents = [...hudVies.children].filter((c) => !c.classList.contains("coeur-part"));
    for (let i = presents.length - 1; i >= vies; i--) {
      const c = presents[i];
      c.classList.remove("coeur-entre");
      c.classList.add("coeur-part");
      setTimeout(() => c.remove(), 400);
    }
    for (let i = presents.length; i < vies; i++) {
      const c = document.createElement("span");
      c.textContent = "♥";
      if (!premierAffichage) c.className = "coeur-entre";
      hudVies.appendChild(c);
    }
    premierAffichage = false;
  }

  /** Une ligne par effet actif, avec une barre qui se vide (restant / durée totale). */
  function majEffets() {
    const actifs = [...jeu.effets.keys()];
    for (const titre of actifs) {
      let ligne = lignesEffets.get(titre);
      if (!ligne) {
        const el = document.createElement("div");
        el.className = "effet effet-entre";
        const texte = document.createElement("span");
        texte.textContent = `${titre} · ${nomBug(titre)}`;
        const barre = document.createElement("i");
        el.append(texte, barre);
        hudEffets.appendChild(el);
        ligne = { el, barre };
        lignesEffets.set(titre, ligne);
      }
      ligne.barre.style.scale = `${jeu.restant(titre) / DUREES[titre]} 1`;
    }
    for (const [titre, ligne] of lignesEffets) {
      if (actifs.includes(titre)) continue;
      lignesEffets.delete(titre);
      ligne.el.classList.remove("effet-entre");
      ligne.el.classList.add("effet-part");
      setTimeout(() => ligne.el.remove(), 300);
    }
  }

  rafraichir();
  setInterval(rafraichir, 200);

  /* ══════════════════════════ Coulisses ══════════════════════════ */

  const btnCoulisses = $("btn-coulisses");
  const tiroir = $("tiroir");
  let minuteurTiroir = 0;

  btnCoulisses.addEventListener("click", () => {
    const ouvrir = tiroir.hidden || tiroir.classList.contains("tiroir-part");
    clearTimeout(minuteurTiroir);
    if (ouvrir) {
      tiroir.classList.remove("tiroir-part");
      tiroir.hidden = false;
    } else {
      tiroir.classList.add("tiroir-part");
      minuteurTiroir = setTimeout(() => { tiroir.hidden = true; tiroir.classList.remove("tiroir-part"); }, 250);
    }
    btnCoulisses.textContent = ouvrir ? "Fermer les coulisses" : "Coulisses";
    btnCoulisses.setAttribute("aria-expanded", String(ouvrir));
  });

  // Relancer sur une autre session / un autre pseudonyme
  const champSession = $("champ-session");
  const champPseudo = $("champ-pseudo");
  champSession.value = session;
  champPseudo.value = pseudo;
  $("form-session").addEventListener("submit", (e) => {
    e.preventDefault();
    location.search = new URLSearchParams({ session: champSession.value, user: champPseudo.value.trim() }).toString();
  });

  // Bugs spontanés aléatoires
  const champSpontanes = $("champ-spontanes");
  champSpontanes.checked = jeu.spontanes;
  champSpontanes.addEventListener("change", () => { jeu.spontanes = champSpontanes.checked; });

  // Faire apparaître un bug maintenant : le jeu le déclenche et le signale à Kapture
  const zoneBugs = $("bugs");
  for (const b of BUGS) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.textContent = b;
    bouton.title = nomBug(b);
    bouton.addEventListener("click", () => {
      jeu.declencher(b);
      if (sdk) sdk.bugAppeared(b, jeu.etat());
    });
    zoneBugs.appendChild(bouton);
  }

  // Journal des échanges postMessage avec l'overlay (le plus récent en haut)
  const log = $("log");
  function tracer(sens, msg) {
    const reste = Object.assign({}, msg);
    delete reste.source;
    const li = document.createElement("li");
    const heure = document.createElement("time");
    heure.textContent = new Date().toLocaleTimeString("fr-FR");
    const direction = document.createElement("em");
    direction.className = sens.startsWith("←") ? "in" : "out";
    direction.textContent = sens;
    const code = document.createElement("code");
    code.textContent = JSON.stringify(reste);
    li.append(heure, " ", direction, " ", code);
    log.prepend(li);
    while (log.children.length > 60) log.lastElementChild.remove();
  }

  /* ═══════════════════════ Panneau opérateur ═══════════════════════ */

  const btnReplier = $("btn-replier");
  const operateur = $("panneau-operateur");
  btnReplier.addEventListener("click", () => {
    const visible = operateur.hidden;   // état après le clic
    operateur.hidden = !visible;
    page.classList.toggle("replie", !visible);
    btnReplier.textContent = visible ? "Masquer le panneau →" : "← Panneau opérateur";
    btnReplier.setAttribute("aria-expanded", String(visible));
  });

  canvas.focus();
})();
