import { computed, onBeforeUnmount, ref } from "vue";
import { api } from "@/shared/api.js";
import { INTENTIONS, TITRES } from "@/shared/constants.js";
import { ajouterStyle } from "@/shared/style.js";
import StudioVariante from "./components/StudioVariante.js";
import FluxDirect from "./components/FluxDirect.js";
import CoupuresBugs from "./components/CoupuresBugs.js";
import { entrees as toutes, enDirect, surEntree } from "./live.js";

/*
 * Panneau opérateur affiché à côté du jeu de démo : c'est la console Kapture réduite à une session.
 * Tout passe par l'API, exactement comme depuis la console : variante → SSE → overlay,
 * bug → commande → overlay → jeu.
 * Reprise de front/src/demo/AdminDemo.vue. Seule différence : il n'ouvre pas son propre flux
 * SSE, il lit le flux partagé de live.js (une seule connexion /api/flux par page).
 */
const LIBELLES_STATUT = { ENVOYEE: "envoyée…", EXECUTEE: "exécutée ✓", ECHEC: "échec ✕" };

export default {
  name: "AdminDemo",
  components: { StudioVariante, FluxDirect, CoupuresBugs },
  props: {
    session: { type: Number, required: true },
  },

  setup(props) {
    const etat = ref(null);
    const variantes = ref([]);
    const erreur = ref("");
    const message = ref(null);
    const envoi = ref(false);
    const enCours = ref(null);

    async function chargerEtat() {
      try {
        const sessions = await api.sessions();
        etat.value = sessions.find((s) => s.id === props.session) ?? null;
        erreur.value = etat.value ? "" : `Session ${props.session} inconnue de l'API.`;
      } catch (e) {
        erreur.value = e.message;
      }
    }
    api.variantes().then((v) => (variantes.value = v)).catch((e) => (erreur.value = e.message));
    chargerEtat();

    // Flux de la console (partagé, voir live.js), filtré sur la session du jeu.
    const entrees = computed(() => toutes.value.filter((e) => e.session_id === props.session).slice(0, 60));
    let rechargement = 0;
    const stop = surEntree((e) => {
      if (e.session_id !== props.session) return;
      if (e.type === "AFFICHAGE" || e.type === "CONNEXION") {
        clearTimeout(rechargement);
        rechargement = window.setTimeout(chargerEtat, 150);
      }
    });
    onBeforeUnmount(() => { stop(); clearTimeout(rechargement); });

    let minuteurMessage = 0;
    function annoncer(ton, texte) {
      message.value = { ton, texte };
      clearTimeout(minuteurMessage);
      minuteurMessage = window.setTimeout(() => (message.value = null), 3500);
    }

    async function appliquer(choix) {
      envoi.value = true;
      try {
        etat.value = await api.assignerVariante(props.session, choix);
        annoncer("ok", "Variante envoyée au jeu.");
      } catch (e) {
        annoncer("err", e.message);
      } finally {
        envoi.value = false;
      }
    }

    async function declencher(titre) {
      enCours.value = titre;
      try {
        await api.declencherBug(props.session, titre);
      } catch (e) {
        annoncer("err", e.message);
        chargerEtat();
      } finally {
        enCours.value = null;
      }
    }

    const coupes = computed(() => new Set((etat.value?.coupures ?? []).map((c) => c.titre)));
    function majCoupures(e) {
      etat.value = e;
      annoncer("ok", "Récolte des bugs mise à jour.");
    }

    /** Dernier statut connu de commande par bug (le flux renvoie la commande à chaque changement). */
    const statuts = computed(() => {
      const m = new Map();
      for (const e of entrees.value) {
        if (e.type !== "COMMANDE") continue;
        const t = e.details?.parametres?.titre;
        if (t && !m.has(t)) m.set(t, e.details.statut);
      }
      return m;
    });

    const intention = computed(() => {
      const v = variantes.value.find((x) => x.id === etat.value?.variante?.variante_id);
      return v ? INTENTIONS[v.intention] : null;
    });

    return {
      TITRES, LIBELLES_STATUT, enDirect,
      etat, variantes, entrees, erreur, message, envoi, enCours,
      annoncer, appliquer, declencher, coupes, majCoupures, statuts, intention,
    };
  },

  template: /* html */ `
    <div class="admin">
      <header class="tete">
        <div class="titre">
          <span class="logo" aria-hidden="true">K</span>
          <div>
            <h1>Panneau opérateur</h1>
            <p class="muted">Session {{ session }}<template v-if="etat"> · {{ etat.id_utilisateur }}</template></p>
          </div>
        </div>
        <span class="etat" :title="enDirect ? 'Flux en direct actif' : 'Flux en direct coupé'">
          <span class="dot" :class="{ on: etat?.connecte }" />
          {{ etat?.connecte ? "overlay connecté" : "overlay hors ligne" }}
        </span>
      </header>

      <p v-if="erreur" class="alert err">{{ erreur }}</p>

      <section class="bloc" aria-labelledby="a-variante">
        <div class="bloc-tete">
          <h2 id="a-variante">Bouton de signalement</h2>
          <span v-if="etat?.variante" class="courante">
            <b class="mono">{{ etat.variante.code ?? "PERSONNALISÉE" }}</b>
            <span v-if="intention" class="chip" :class="intention.ton">{{ intention.label }}</span>
          </span>
        </div>
        <StudioVariante
          :variantes="variantes"
          :courante="etat?.variante?.config ?? null"
          :variante-courante-id="etat?.variante?.variante_id ?? null"
          :occupe="envoi"
          sans-apercu
          @appliquer="appliquer"
        />
      </section>

      <section class="bloc" aria-labelledby="a-bugs">
        <div class="bloc-tete">
          <h2 id="a-bugs">Déclencher un bug</h2>
          <span class="muted petit">via l'API → overlay → jeu</span>
        </div>
        <div class="declencheurs">
          <button
            v-for="t in TITRES" :key="t.value" type="button" class="declencheur" :class="'n-' + t.nature.replace('é', 'e')"
            :disabled="!etat?.connecte || enCours !== null || coupes.has(t.value)" :title="t.label" @click="declencher(t.value)"
          >
            <b>{{ t.value }}</b>
            <span>{{ t.label }}</span>
            <Transition name="fade" mode="out-in">
              <small v-if="statuts.get(t.value)" :key="statuts.get(t.value)" class="statut" :class="statuts.get(t.value)">
                {{ LIBELLES_STATUT[statuts.get(t.value)] }}
              </small>
            </Transition>
          </button>
        </div>
      </section>

      <section v-if="etat" class="bloc" aria-labelledby="a-coupures">
        <div class="bloc-tete">
          <h2 id="a-coupures">Couper un bug</h2>
          <span class="muted petit">ne plus récolter ses apparitions</span>
        </div>
        <CoupuresBugs :session="session" :coupures="etat.coupures ?? []" compact @maj="majCoupures" @erreur="(m) => annoncer('err', m)" />
      </section>

      <section class="bloc" aria-labelledby="a-flux">
        <div class="bloc-tete"><h2 id="a-flux">En direct</h2></div>
        <FluxDirect :entrees="entrees" vide="Les variantes affichées, bugs et signalements de cette session apparaîtront ici." />
      </section>

      <Transition name="rise">
        <div v-if="message" class="alert message" :class="message.ton" role="status">{{ message.texte }}</div>
      </Transition>
    </div>
  `,
};

ajouterStyle("AdminDemo", /* css */ `
.admin { display: grid; gap: 0.75rem; padding: 1rem 1rem 1.5rem; align-content: start; }
.admin .tete { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
.admin .titre { display: flex; gap: 0.6rem; align-items: center; }
.admin .logo {
  width: 22px; height: 22px; border-radius: 5px; display: grid; place-items: center; font-size: 0.75rem; font-weight: 700; color: #fff;
  background: var(--ink);
}
.admin h1 { margin: 0; font-size: 0.9375rem; letter-spacing: -0.01em; }
.admin .tete p { margin: 0; font-size: 0.8125rem; }
.admin .etat { display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.8125rem; color: var(--ink-2); }

.admin .bloc { border-radius: var(--radius); background: var(--surface); border: 1px solid var(--line); }
.admin .bloc > :not(.bloc-tete) { margin: 0.9rem; }
.admin .bloc-tete { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; padding: 0.75rem 0.9rem; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
.admin h2 { margin: 0; font-size: 0.875rem; font-weight: 600; }
.admin .courante { display: inline-flex; gap: 0.4rem; align-items: center; font-size: 0.8125rem; }
.admin .petit { font-size: 0.8125rem; }

.admin .declencheurs { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 0.5rem; }
.admin .declencheur {
  position: relative; display: grid; gap: 0.1rem; justify-items: start; text-align: left;
  padding: 0.6rem 0.7rem; border-radius: var(--radius-sm); cursor: pointer; font: inherit; color: var(--ink);
  background: var(--surface); border: 1px solid var(--line-strong);
  transition: background-color 0.15s, border-color 0.15s;
}
.admin .declencheur b { font-family: var(--mono); font-weight: 500; }
.admin .declencheur.n-avantageux b { color: var(--ok); }
.admin .declencheur.n-desavantageux b { color: var(--err); }
.admin .declencheur:hover:not(:disabled) { background: var(--surface-2); border-color: #bdbcb5; }
.admin .declencheur:disabled { opacity: 0.5; cursor: not-allowed; }
.admin .declencheur span { font-size: 0.8125rem; color: var(--ink-2); }
.admin .statut { position: absolute; top: 0.6rem; right: 0.6rem; font-size: 0.75rem; font-weight: 600; }
.admin .statut.ENVOYEE { color: var(--warn); }
.admin .statut.EXECUTEE { color: var(--ok); }
.admin .statut.ECHEC { color: var(--err); }

.admin .message { position: sticky; bottom: 0.75rem; box-shadow: var(--shadow); }
`);
