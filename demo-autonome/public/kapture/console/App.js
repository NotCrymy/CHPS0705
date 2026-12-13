import { computed, markRaw, onMounted, watchEffect } from "vue";
import { ajouterStyle } from "@/shared/style.js";
import { demarrer, enDirect, sessions } from "./live.js";
import { useRoute } from "./routeur.js";
import PilotageView from "./views/PilotageView.js";
import SuiviView from "./views/SuiviView.js";
import BugsView from "./views/BugsView.js";
import ClassementView from "./views/ClassementView.js";

/*
 * Console complète (/console/) : en-tête, navigation Pilotage / Suivi / Signalements / Classement, page courante.
 * Reprise de front/src/console/App.vue ; <RouterView> est remplacé par un composant dynamique
 * choisi d'après le hash (voir routeur.js).
 */
const VUES = markRaw({ "/": PilotageView, "/suivi": SuiviView, "/signalements": BugsView, "/classement": ClassementView });
const TITRES = { "/": "Pilotage", "/suivi": "Suivi", "/signalements": "Signalements", "/classement": "Classement" };

export default {
  name: "App",

  setup() {
    const route = useRoute();
    onMounted(demarrer);
    const connectes = computed(() => sessions.value.filter((s) => s.connecte).length);

    const vue = computed(() => VUES[route.path] ?? PilotageView);
    watchEffect(() => { document.title = `${TITRES[route.path] ?? "Console"} — Kapture Fairplay`; });

    return { route, enDirect, connectes, vue };
  },

  template: /* html */ `
    <div class="shell">
      <header class="top">
        <RouterLink to="/" class="brand">
          <span class="logo" aria-hidden="true">K</span>
          <span><b>Kapture</b> <span class="sous">Fairplay</span></span>
        </RouterLink>
        <nav aria-label="Sections">
          <RouterLink to="/">Pilotage</RouterLink>
          <RouterLink to="/suivi">Suivi</RouterLink>
          <RouterLink to="/signalements">Signalements</RouterLink>
          <RouterLink to="/classement">Classement</RouterLink>
          <a href="/?session=42&user=Storm_X9" target="_blank" rel="noopener">Jeu de démo</a>
        </nav>
        <div class="live" :class="{ on: enDirect }" role="status">
          <span class="dot" :class="{ on: enDirect }" />
          <span>{{ enDirect ? "En direct" : "Hors ligne" }}</span>
          <Transition name="fade" mode="out-in">
            <span :key="connectes" class="n">{{ connectes }} overlay{{ connectes > 1 ? "s" : "" }}</span>
          </Transition>
        </div>
      </header>

      <main class="page">
        <Transition name="page" mode="out-in">
          <component :is="vue" :key="route.path" />
        </Transition>
      </main>
    </div>
  `,
};

ajouterStyle("App", /* css */ `
.shell > .top {
  position: sticky; top: 0; z-index: 10;
  display: flex; align-items: stretch; gap: 2rem;
  min-height: 56px; padding: 0 1.5rem;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
}
.shell > .top .brand { display: flex; align-items: center; gap: 0.6rem; color: var(--ink); text-decoration: none; letter-spacing: -0.01em; }
.shell > .top .brand b { font-weight: 700; }
.shell > .top .sous { color: var(--muted); }
.shell > .top .logo {
  width: 22px; height: 22px; border-radius: 5px; display: grid; place-items: center;
  background: var(--ink); color: #fff; font-size: 0.75rem; font-weight: 700;
}
.shell > .top nav { display: flex; flex-wrap: wrap; gap: 0.25rem; flex: 1; }   /* pas d'overflow : la barre de défilement ne servait à rien */
.shell > .top nav a {
  display: flex; align-items: center; padding: 0 0.65rem;
  color: var(--ink-2); text-decoration: none; font-weight: 500; white-space: nowrap;
  border-bottom: 2px solid transparent; margin-bottom: -1px;
  transition: color 0.15s, border-color 0.15s;
}
.shell > .top nav a:hover { color: var(--ink); }
.shell > .top nav a.router-link-exact-active { color: var(--ink); font-weight: 600; border-bottom-color: var(--ink); }
.shell > .top .live { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; color: var(--muted); white-space: nowrap; }
.shell > .top .live.on { color: var(--ink-2); }
.shell > .top .live .n::before { content: "· "; }
.shell > .page { padding: 1.5rem; }   /* pleine largeur : plus de max-width centré qui laissait un vide à droite */

.shell > .page > .page-enter-active { transition: opacity 0.2s var(--ease-out); }
.shell > .page > .page-leave-active { transition: opacity 0.1s; }
.shell > .page > .page-enter-from, .shell > .page > .page-leave-to { opacity: 0; }

@media (max-width: 720px) {
  .shell > .top { flex-wrap: wrap; gap: 0 1rem; padding: 0.5rem 1rem 0; }
  .shell > .top .brand, .shell > .top .live { min-height: 40px; }
  .shell > .top nav { order: 3; flex-basis: 100%; }
  .shell > .top nav a { min-height: 40px; }
  .shell > .page { padding: 1rem; }
}
`);
