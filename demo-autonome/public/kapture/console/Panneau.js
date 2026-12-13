import { ajouterStyle } from "@/shared/style.js";
import AdminDemo from "./AdminDemo.js";
import SuiviView from "./views/SuiviView.js";
import BugsView from "./views/BugsView.js";
import ClassementView from "./views/ClassementView.js";
import { demarrer } from "./live.js";
import { useRoute, useRouter } from "./routeur.js";

/*
 * Panneau opérateur (/console/?panneau=42), chargé dans une iframe à côté du jeu de démo.
 * Nouveau dans la démo autonome : il regroupe en onglets le panneau du POC (front/src/demo/AdminDemo.vue)
 * et trois vues de la console (Suivi, Signalements, Classement), pour voir l'effet du bouton sans quitter le jeu.
 */
export default {
  name: "Panneau",
  components: { AdminDemo, SuiviView, BugsView, ClassementView },
  props: {
    session: { type: Number, required: true },
  },

  setup(props) {
    const route = useRoute();
    const router = useRouter();
    demarrer();   // un seul flux /api/flux pour tout le panneau
    if (!route.query.session) router.replace({ path: route.path, query: { ...route.query, session: String(props.session) } });
    return { route };
  },

  template: /* html */ `
    <div class="panneau-op">
      <nav class="onglets" aria-label="Sections">
        <RouterLink :to="{ path: '/', query: { session } }">Pilotage</RouterLink>
        <RouterLink :to="{ path: '/suivi', query: { session } }">Suivi</RouterLink>
        <RouterLink :to="{ path: '/signalements', query: { session } }">Signalements</RouterLink>
        <RouterLink :to="{ path: '/classement', query: { session } }">Classement</RouterLink>
        <a class="externe" href="/console/" target="_blank" rel="noopener">Console ↗</a>
      </nav>
      <div class="contenu" :class="{ vue: route.path !== '/' }">
        <AdminDemo v-if="route.path === '/'" :session="session" />
        <SuiviView v-else-if="route.path === '/suivi'" />
        <ClassementView v-else-if="route.path === '/classement'" />
        <BugsView v-else />
      </div>
    </div>
  `,
};

ajouterStyle("Panneau", /* css */ `
.panneau-op { min-height: 100vh; background: var(--bg); }
.panneau-op .onglets {
  position: sticky; top: 0; z-index: 10;
  display: flex; align-items: stretch; gap: 0.25rem;
  min-height: 46px; padding: 0 0.75rem;
  background: var(--surface); border-bottom: 1px solid var(--line);
  flex-wrap: wrap;   /* pas d'overflow : la barre de défilement ne servait à rien */
}
.panneau-op .onglets a {
  display: flex; align-items: center; padding: 0 0.6rem;
  color: var(--ink-2); text-decoration: none; font-weight: 500; white-space: nowrap;
  border-bottom: 2px solid transparent; margin-bottom: -1px;
  transition: color 0.15s, border-color 0.15s;
}
.panneau-op .onglets a:hover { color: var(--ink); }
.panneau-op .onglets a.router-link-exact-active { color: var(--ink); font-weight: 600; border-bottom-color: var(--ink); }
.panneau-op .onglets .externe { margin-left: auto; font-size: 0.8125rem; color: var(--muted); }

/* Suivi et Signalements dans un panneau étroit (~420 px) */
.panneau-op .contenu.vue { padding: 1rem; }
/* Les vues sont des grilles : sans min-width 0, le tableau (white-space: nowrap) élargirait toute la page
   au-delà de l'iframe au lieu de défiler dans sa carte. */
.panneau-op .contenu > .suivi, .panneau-op .contenu > .bugs, .panneau-op .contenu > .classement { grid-template-columns: minmax(0, 1fr); }
.panneau-op .contenu.vue h1 { font-size: 1.125rem; }
.panneau-op .filtre { min-width: 0; width: 100%; }
.panneau-op .tuiles { grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 0.75rem; }
.panneau-op .tuile b { font-size: 1.4rem; }
.panneau-op .tableau, .panneau-op .table { overflow-x: auto; }
.panneau-op .filtres { grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); }
`);
