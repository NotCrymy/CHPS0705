import { computed, ref } from "vue";
import { api } from "@/shared/api.js";
import { INTENTIONS, TITRES } from "@/shared/constants.js";
import { ajouterStyle } from "@/shared/style.js";
import StudioVariante from "../components/StudioVariante.js";
import FluxDirect from "../components/FluxDirect.js";
import CoupuresBugs from "../components/CoupuresBugs.js";
import { chargerSessions, entrees, erreurs, sessions, variantes } from "../live.js";
import { useRoute, useRouter } from "../routeur.js";

/*
 * Console — Pilotage : sessions, variante du bouton, déclenchement et coupure de bugs, flux en direct.
 * Reprise de front/src/console/views/PilotageView.vue.
 */
const LIBELLES_STATUT = { ENVOYEE: "envoyée…", EXECUTEE: "exécutée ✓", ECHEC: "échec ✕" };

export default {
  name: "PilotageView",
  components: { StudioVariante, FluxDirect, CoupuresBugs },

  setup() {
    const route = useRoute();
    const router = useRouter();

    const triees = computed(() => [...sessions.value].sort((a, b) => Number(b.connecte) - Number(a.connecte) || a.id - b.id));
    const selection = computed(() => {
      const id = Number(route.query.session);
      return sessions.value.find((s) => s.id === id) ?? triees.value[0] ?? null;
    });
    const choisir = (id) => router.replace({ query: { session: String(id) } });

    const fluxSession = computed(() => entrees.value.filter((e) => e.session_id === selection.value?.id).slice(0, 80));
    const intentionCourante = computed(() => {
      const v = variantes.value.find((x) => x.id === selection.value?.variante?.variante_id);
      return v ? INTENTIONS[v.intention] : null;
    });

    /* ── Notifications ── */
    const toasts = ref([]);
    let idToast = 0;
    function toast(ton, texte) {
      const id = ++idToast;
      toasts.value.push({ id, ton, texte });
      setTimeout(() => (toasts.value = toasts.value.filter((t) => t.id !== id)), 4000);
    }

    /* ── Variante ── */
    const envoiVariante = ref(false);
    async function appliquer(choix) {
      const s = selection.value;
      if (!s) return;
      envoiVariante.value = true;
      try {
        const etat = await api.assignerVariante(s.id, choix);
        const i = sessions.value.findIndex((x) => x.id === s.id);
        if (i >= 0) sessions.value[i] = etat;
        toast("ok", etat.connecte ? "Variante envoyée à l'overlay." : "Variante enregistrée : elle s'appliquera à la connexion de l'overlay.");
      } catch (e) {
        toast("err", e.message);
      } finally {
        envoiVariante.value = false;
      }
    }

    /* ── Commandes ── */
    const enCours = ref(null);
    async function declencher(titre) {
      const s = selection.value;
      if (!s) return;
      enCours.value = titre;
      try {
        await api.declencherBug(s.id, titre);
        toast("info", `${titre} demandé au jeu…`);
      } catch (e) {
        toast("err", e.message);
        chargerSessions();
      } finally {
        enCours.value = null;
      }
    }

    /* ── Coupures ── */
    const coupes = computed(() => new Set((selection.value?.coupures ?? []).map((c) => c.titre)));
    function majEtat(etat) {
      const i = sessions.value.findIndex((x) => x.id === etat.id);
      if (i >= 0) sessions.value[i] = etat;
      toast("ok", "Récolte des bugs mise à jour.");
    }

    /** Dernier statut connu de commande par titre (le flux renvoie la commande à chaque changement). */
    const statuts = computed(() => {
      const m = new Map();
      for (const e of fluxSession.value) {
        if (e.type !== "COMMANDE") continue;
        const t = e.details?.parametres?.titre;
        if (t && !m.has(t)) m.set(t, e.details.statut);
      }
      return m;
    });

    return {
      TITRES, LIBELLES_STATUT, sessions, variantes, erreurs,
      triees, selection, choisir, fluxSession, intentionCourante,
      toasts, toast, envoiVariante, appliquer, enCours, declencher, coupes, majEtat, statuts,
    };
  },

  template: /* html */ `
    <div class="pilotage">
      <section class="col sessions card" aria-labelledby="t-sessions">
        <div class="card-head"><h2 id="t-sessions">Sessions</h2><span class="muted">{{ sessions.length }}</span></div>
        <div class="card-body">
          <p v-if="erreurs.sessions" class="alert err">{{ erreurs.sessions }}</p>
          <div v-else-if="!sessions.length" class="squelettes">
            <div v-for="i in 5" :key="i" class="skeleton" style="height: 58px" />
          </div>
          <TransitionGroup v-else tag="ul" name="list" class="liste">
            <li v-for="s in triees" :key="s.id">
              <button type="button" class="session" :class="{ actif: selection?.id === s.id }" @click="choisir(s.id)">
                <span class="dot" :class="{ on: s.connecte }" :title="s.connecte ? 'Overlay connecté' : 'Hors ligne'" />
                <span class="id">S{{ s.id }}</span>
                <span class="qui"><b>{{ s.id_utilisateur }}</b><small>{{ s.application }}</small></span>
                <span class="var mono">{{ s.variante?.code ?? (s.variante ? "PERSO" : "—") }}</span>
              </button>
            </li>
          </TransitionGroup>
        </div>
      </section>

      <div v-if="selection" class="col centre">
        <header class="entete">
          <div>
            <h1>Session {{ selection.id }} <span class="muted">· {{ selection.id_utilisateur }}</span></h1>
            <p class="muted">
              {{ selection.application }} ·
              <span :class="selection.connecte ? 'ok-txt' : ''">{{ selection.connecte ? 'overlay connecté (' + selection.overlays + ')' : "aucun overlay connecté" }}</span>
              <template v-if="selection.variante"> · variante <b class="mono">{{ selection.variante.code ?? "personnalisée" }}</b></template>
              <span v-if="intentionCourante" class="chip" :class="intentionCourante.ton">{{ intentionCourante.label }}</span>
            </p>
          </div>
          <a class="btn" :href="'/?session=' + selection.id + '&user=' + encodeURIComponent(selection.id_utilisateur)" target="_blank" rel="noopener">
            Ouvrir le jeu de démo ↗
          </a>
        </header>

        <section class="card" aria-labelledby="t-bouton">
          <div class="card-head">
            <h2 id="t-bouton">Bouton de signalement</h2>
            <span class="muted">Inciter ou dissuader le joueur de signaler</span>
          </div>
          <div class="card-body">
            <p v-if="erreurs.variantes" class="alert err">{{ erreurs.variantes }}</p>
            <StudioVariante
              :variantes="variantes"
              :courante="selection.variante?.config ?? null"
              :variante-courante-id="selection.variante?.variante_id ?? null"
              :occupe="envoiVariante"
              @appliquer="appliquer"
            />
          </div>
        </section>

        <section class="card" aria-labelledby="t-bugs">
          <div class="card-head">
            <h2 id="t-bugs">Déclencher un bug dans le jeu</h2>
            <span v-if="!selection.connecte" class="chip warn">Overlay hors ligne</span>
          </div>
          <div class="card-body declencheurs">
            <button
              v-for="t in TITRES" :key="t.value" type="button" class="declencheur" :class="'n-' + t.nature.replace('é', 'e')"
              :disabled="!selection.connecte || enCours !== null || coupes.has(t.value)" @click="declencher(t.value)"
            >
              <b>{{ t.value }}</b>
              <span>{{ t.label }}</span>
              <small class="nature">{{ coupes.has(t.value) ? "récolte coupée" : t.nature }}</small>
              <Transition name="fade" mode="out-in">
                <small v-if="statuts.get(t.value)" :key="statuts.get(t.value)" class="statut" :class="statuts.get(t.value)">
                  {{ LIBELLES_STATUT[statuts.get(t.value)] }}
                </small>
              </Transition>
            </button>
          </div>
        </section>

        <section class="card" aria-labelledby="t-coupures">
          <div class="card-head">
            <h2 id="t-coupures">Couper un bug</h2>
            <span class="muted">Ne plus récolter un bug trop fréquent</span>
          </div>
          <div class="card-body">
            <CoupuresBugs :session="selection.id" :coupures="selection.coupures ?? []" @maj="majEtat" @erreur="(m) => toast('err', m)" />
          </div>
        </section>
      </div>
      <div v-else class="col centre"><p class="alert info">Aucune session. Lance le serveur de la démo (voir README).</p></div>

      <section class="col droite card" aria-labelledby="t-flux">
        <div class="card-head"><h2 id="t-flux">En direct</h2><span v-if="selection" class="muted">S{{ selection.id }}</span></div>
        <div class="card-body"><FluxDirect :entrees="fluxSession" /></div>
      </section>

      <div class="toasts" aria-live="polite">
        <TransitionGroup name="toast">
          <div v-for="t in toasts" :key="t.id" class="alert" :class="t.ton">{{ t.texte }}</div>
        </TransitionGroup>
      </div>
    </div>
  `,
};

ajouterStyle("PilotageView", /* css */ `
.pilotage { display: grid; grid-template-columns: 270px minmax(0, 1fr) 320px; gap: 1.25rem; align-items: start; }
@media (max-width: 1200px) { .pilotage { grid-template-columns: 240px minmax(0, 1fr); } .pilotage .droite { grid-column: 1 / -1; } }
@media (max-width: 760px) { .pilotage { grid-template-columns: 1fr; } }
.pilotage .col { min-width: 0; }
.pilotage .sessions, .pilotage .droite { position: sticky; top: 76px; max-height: calc(100vh - 100px); overflow: auto; }
@media (max-width: 1200px) { .pilotage .droite { position: static; max-height: none; } }
@media (max-width: 760px) { .pilotage .sessions { position: static; max-height: none; } }
.pilotage .centre { display: grid; gap: 1.25rem; }

.pilotage .sessions .card-body { padding: 0.35rem; }
.pilotage .sessions .card-body > .liste { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; position: relative; }
.pilotage .sessions .card-body > .liste > li { width: 100%; }
.pilotage .squelettes { display: grid; gap: 0.4rem; }
.pilotage .session {
  width: 100%; display: grid; grid-template-columns: auto auto 1fr auto; align-items: center; gap: 0.6rem;
  padding: 0.55rem 0.6rem; border-radius: var(--radius-sm); cursor: pointer; text-align: left;
  font: inherit; color: var(--ink); background: transparent; border: 0;
  transition: background-color 0.15s;
}
.pilotage .session:hover { background: var(--surface-2); }
.pilotage .session.actif { background: var(--accent-soft); }
.pilotage .session.actif .var { color: var(--accent); }
.pilotage .id { font-weight: 600; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.pilotage .qui { display: grid; min-width: 0; }
.pilotage .qui b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.pilotage .qui small { color: var(--muted); font-size: 0.75rem; }
.pilotage .var { font-size: 0.68rem; color: var(--ink-2); max-width: 90px; overflow: hidden; text-overflow: ellipsis; }

.pilotage .entete { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; flex-wrap: wrap; }
.pilotage .entete p { margin: 0.25rem 0 0; display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap; }
.pilotage .ok-txt { color: var(--ok); }

.pilotage .declencheurs { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 0.6rem; }
.pilotage .declencheur {
  position: relative; display: grid; gap: 0.15rem; justify-items: start; text-align: left;
  padding: 0.75rem; border-radius: var(--radius-sm); cursor: pointer; font: inherit; color: var(--ink);
  background: var(--surface); border: 1px solid var(--line-strong);
  transition: border-color 0.15s, background-color 0.15s;
}
.pilotage .declencheur:hover:not(:disabled) { background: var(--surface-2); border-color: #bdbcb5; }
.pilotage .declencheur:active:not(:disabled) { background: var(--surface-3); }
.pilotage .declencheur:disabled { opacity: 0.5; cursor: not-allowed; }
.pilotage .declencheur b { font-family: var(--mono); font-weight: 500; }
.pilotage .declencheur span { font-size: 0.8125rem; color: var(--ink-2); }
.pilotage .nature { font-size: 0.75rem; color: var(--muted); }
.pilotage .n-avantageux .nature { color: var(--ok); }
.pilotage .n-desavantageux .nature { color: var(--err); }
.pilotage .statut { position: absolute; top: 0.7rem; right: 0.7rem; font-size: 0.75rem; font-weight: 600; }
.pilotage .statut.ENVOYEE { color: var(--warn); }
.pilotage .statut.EXECUTEE { color: var(--ok); }
.pilotage .statut.ECHEC { color: var(--err); }

.pilotage .toasts { position: fixed; right: 1.25rem; bottom: 1.25rem; display: grid; gap: 0.5rem; z-index: 20; width: min(360px, calc(100vw - 2.5rem)); }
.pilotage .toasts .alert { box-shadow: var(--shadow); }
.pilotage .toast-enter-active { transition: opacity 0.3s, translate 0.4s var(--ease-out); }
.pilotage .toast-leave-active { transition: opacity 0.25s, translate 0.25s; }
.pilotage .toast-enter-from { opacity: 0; translate: 0 6px; }
.pilotage .toast-leave-to { opacity: 0; }
`);
