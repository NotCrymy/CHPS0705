# Kapture — démo autonome du bouton de signalement

Un mini-jeu web (« Néon Drift ») qui intègre le bouton de signalement Kapture **comme le ferait n'importe quel jeu** : une balise `<script>` vers le SDK, un appel à `KaptureOverlay.mount(...)`, et c'est tout. À côté du jeu, le panneau opérateur pilote le bouton en direct.

Tout le travail du POC est là et fonctionne : bouton et ses variantes, formulaire de signalement, apparitions de bugs, déclenchement à distance, coupure de la récolte, flux en direct, suivi par variante, liste des signalements. En plus du POC, un **classement des joueurs** montre les bugs trouvés et les gains de chacun.

**Aucune installation** : pas de Docker, pas de Java, pas de base de données, pas de `npm install`, pas de build. Il suffit de **Node.js 18 ou plus**. Le dossier ne dépend de rien d'autre dans le dépôt : on peut le copier n'importe où.

## Lancer la démo

| Système | Commande |
| --- | --- |
| Windows | double-cliquer sur **`lancer.bat`** |
| macOS / Linux | `sh lancer.sh` |
| Partout | `node serveur.js` puis ouvrir http://localhost:5050 |

| Option | Effet |
| --- | --- |
| `--ouvrir` | ouvre le navigateur au démarrage (déjà fait par `lancer.bat` / `lancer.sh`) |
| `--reset` | repart d'une base vide |
| `--port 8095` | change de port (défaut : 5050 ; la variable d'environnement `PORT` marche aussi). Éviter 5060, 5061, 6000 : Chrome bloque ces ports |
| `--hote 0.0.0.0` | rend la démo accessible aux autres machines du réseau (défaut : cette machine seulement) |

Avec `lancer.bat` / `lancer.sh`, les options s'ajoutent à la suite : `lancer.bat --port 8095`.

Ctrl+C arrête le serveur. Les signalements, affichages, apparitions, commandes et interactions sont gardés dans `donnees.json` : ils survivent à un redémarrage, comme avec le volume Docker de MariaDB.

| Adresse | Page |
| --- | --- |
| http://localhost:5050/ | **Le jeu de démo** avec le bouton, et à droite le panneau opérateur (onglets Pilotage, Suivi, Signalements, Classement) |
| http://localhost:5050/?session=43&user=Nova_K42 | Le même jeu sur une autre session du seed (41 à 48) |
| http://localhost:5050/console/ | La console complète : Pilotage de toutes les sessions, Suivi, Signalements, Classement |
| http://localhost:5050/overlay/?session=42&user=Storm_X9 | L'overlay seul (normalement chargé dans une iframe par le SDK) |
| http://localhost:5050/api/bugs | L'API (JSON) |

## Scénario de démonstration (5 minutes)

1. **Jouer** : flèches ou ZQSD, ramasser les orbes, éviter les drones. Les clics sur le jeu traversent l'overlay transparent ; seul le bouton capte la souris.
2. **Appuyer sur le bouton** (en bas à droite) : le jeu se met en pause et le formulaire du POC s'ouvre. Choisir le bug, la catégorie, éventuellement une description, puis **Envoyer** : « Merci ! ».
   → Panneau opérateur : le signalement apparaît dans **En direct** et dans l'onglet **Signalements**. Le détail montre le `payload` : l'état du jeu (score, vies, position…) et les métriques de comportement (temps avant saisie, ordre de saisie…).
3. **Changer la variante du bouton** : dans « Bouton de signalement », choisir *Incitation forte*, *Compteur d'apparitions*, *Discrète*, *Masqué*… ou régler couleur, taille, animation, position, badge, puis **Appliquer en jeu**. Le bouton change dans le jeu instantanément.
4. **Déclencher un bug** depuis le panneau (BUG1 à BUG5). La commande part de l'API vers l'overlay, puis vers le jeu, qui l'exécute (murs traversés, vie perdue, score ×2, commandes inversées, texture manquante). Le statut passe de « envoyée… » à « exécutée ✓ ». Avec la variante *Compteur*, le badge compte les bugs pas encore signalés.
5. **Couper un bug** : ses apparitions ne sont plus récoltées et le panneau ne peut plus le déclencher, pendant 5 min, 15 min ou jusqu'à rétablissement.
6. **Suivi** : affichages, apparitions, signalements et taux de signalement par variante, plus la chronologie de la session découpée par variante affichée.
7. **Classement** : chaque joueur, sous son pseudonyme, avec le nombre de bugs trouvés et signalés, et ses gains (1 € par bug pour l'instant). **Masquer les gains** cache la colonne des gains et la tuile du total, **Afficher les gains** les remet ; le navigateur garde ce choix. Le classement se met à jour à chaque signalement.
8. **Coulisses** (bouton en haut à gauche du jeu) : ce que fait le jeu de son côté. On y trouve les bugs spontanés, un bouton pour faire apparaître un bug et le journal des messages `postMessage` échangés avec l'overlay.

## Comment c'est construit

```
 ┌──────────── Jeu (page hôte, JavaScript sans framework) ────────────┐
 │  canvas « Néon Drift »                                             │
 │  <script src="/sdk/kapture-overlay.js">  ← seul lien avec Kapture  │
 │   └─ iframe /overlay/  (transparente, par-dessus le jeu)           │
 └──────────────────▲─────────────────────────────────────────────────┘
          postMessage │ (protocole docs/V2.md §4)
                      ▼
      Overlay Vue ──── REST + SSE ───►  serveur.js  ◄─── REST + SSE ─── Console Vue
      (bouton + formulaire)              (API en mémoire        (panneau à droite du jeu,
                                          + donnees.json)         ou /console/)
```

```
demo-autonome/
├── serveur.js              API Kapture complète + serveur de fichiers, un seul fichier, sans dépendance
├── lancer.bat / lancer.sh  lancement en un clic
└── public/
    ├── index.html, jeu/    le jeu de démo (sans framework) : jeu.js, page.js, page.css
    ├── sdk/                SDK d'intégration : copie exacte de front/public/sdk/kapture-overlay.js
    ├── overlay/, console/  points d'entrée HTML de l'overlay et de la console
    └── kapture/            le front du POC, repris composant par composant
        ├── components/ReportButton.js       ← front/src/components/ReportButton.vue
        ├── overlay/                          ← front/src/overlay/ (OverlayApp, ReportPanel, bridge)
        ├── console/                          ← front/src/console/ (vues, composants, live, resume)
        │   └── AdminDemo.js, Panneau.js      ← front/src/demo/AdminDemo.vue + onglets du panneau
        ├── shared/                           ← front/src/shared/ (api, constants, format, sse)
        ├── styles/console.css                ← front/src/styles/console.css (identique)
        └── vendor/vue.esm-browser.prod.js    Vue 3.5.45 (version verrouillée par front/package-lock.json)
```

**Le front du POC, sans build.** Chaque fichier `.vue` est devenu un module JavaScript que le navigateur charge directement. Le gabarit (`template`), la logique (`setup`) et les styles sont repris du `.vue`. Les styles `scoped` sont préfixés par la classe racine du composant. Une *import map* dans chaque page HTML résout `vue` et `@/` : les imports restent ceux du POC. Vue est fourni dans `vendor/`, aucune connexion Internet n'est nécessaire.

**L'API sans Spring ni MariaDB.** `serveur.js` reprend les services Java (`api/src/main/java/fr/kapture/api/service/`) et le contrat (`API.md`, `docs/V2.md`) :

- mêmes routes et mêmes clés JSON snake_case ;
- mêmes messages d'erreur en français et mêmes codes : 400, 404, 409, et 204 pour une apparition coupée ;
- mêmes flux SSE : `variante`, `commande` et `coupures` vers l'overlay, `chronologie` vers la console, `:ping` toutes les 15 s ;
- même calcul des statistiques par variante ;
- mêmes données de départ : les sessions 41 à 48 et les pseudonymes du seed.

Une seule route est propre à la démo : `GET /api/classement`. Elle renvoie `{ tarif_euros, total_bugs, total_gains_euros, joueurs: [{ rang, id_utilisateur, bugs, gains_euros }] }`. Tous les joueurs y figurent, même à 0 ; les ex aequo ont le même rang. Le tarif est la constante `TARIF_EUROS_PAR_BUG` de `serveur.js`.

Le cloisonnement est respecté : aucune donnée nominative n'existe ici, les bugs ne portent que le pseudonyme.

## Différences avec le POC complet

| POC (`docker compose`) | Démo autonome |
| --- | --- |
| MariaDB + Spring Boot + Nginx, 4 conteneurs | un fichier `serveur.js`, données dans `donnees.json` |
| Vue compilé par Vite (TypeScript) | les mêmes composants en modules JavaScript, sans build |
| vue-router | un mini-routeur dans le hash (`console/routeur.js`) : `/console/#/suivi?session=42` |
| Panneau opérateur dans la même page Vue que le jeu | Jeu sans framework ; le panneau est la console en mode panneau, dans une iframe (`/console/?panneau=42`), avec en plus les onglets Suivi, Signalements et Classement |
| Polices Inter / IBM Plex Mono (Google Fonts) | polices du système (aucun appel réseau externe) |
| Déconnexion d'un overlay vue en 15 à 30 s (Tomcat) | vue immédiatement |

Comme dans l'API Java, les variantes assignées et les coupures restent en mémoire : elles sont perdues au redémarrage du serveur.

Quelques défauts du POC sont corrigés ici. On peut reporter ces corrections dans `front/` :

- **Changement de variante en retard** : avec les animations *rebond*, *secousse* ou *respiration*, masquer le bouton ou le déplacer prenait 2,4 à 3,6 s au lieu de 0,2 s. `<Transition>` attendait la fin de l'animation infinie du bouton. Correction : `type="transition"` sur la `<Transition name="bouton">` de `OverlayApp`.
- **Tuiles du formulaire qui se chevauchent** : dans `ReportPanel`, `height: 100%` et le padding débordaient, faute de règle `box-sizing` dans l'overlay. Correction : `box-sizing: border-box` sur `.opt span`.
- **Vide à droite des pages de la console** : `max-width: 1480px` centrait le contenu et laissait une large bande vide sur les grands écrans. Correction : `.page` en pleine largeur (`App`).
- **Barre de défilement inutile dans le menu** : `overflow-x: auto` sur la navigation, avec le soulignement en `margin-bottom: -1px`, créait une barre qui ne faisait défiler qu'un pixel. Correction : plus d'`overflow` ; sur un écran étroit, les liens passent à la ligne (`App`, et les onglets du panneau).
- **Défilement horizontal sur Pilotage** : la case cachée de l'interrupteur « Bouton visible » était en `position: absolute` sans parent positionné, et la règle globale `width: 100%` l'étirait sur toute la page. Correction : `position: relative` sur `.switch` et la case ancrée dans son libellé (`StudioVariante`).

## Dépannage

- **« Le port 5050 est déjà utilisé »** : `node serveur.js --port 5051`.
- **Node.js trop ancien** : il faut la version 18 ou plus (`node --version`).
- **Le bouton reste sur « Connexion à Kapture… »** : le serveur est arrêté. Relancer `node serveur.js` ; l'overlay se reconnecte tout seul.
- **Beaucoup d'onglets ouverts et la page se fige** : les navigateurs limitent à 6 connexions par serveur, et chaque page de jeu en garde 2 ouvertes (overlay et panneau). Fermer les onglets en trop.
- **Repartir de zéro** : `node serveur.js --reset`.
