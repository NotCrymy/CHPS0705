import { computed, onBeforeUnmount, ref, watch } from "vue";
import { api } from "@/shared/api.js";
import { ajouterStyle } from "@/shared/style.js";
import { surEntree } from "../live.js";

/*
 * Classement des joueurs (ajout de la démo, pas dans le POC) : bugs trouvés et signalés par joueur,
 * et gains (1 € par bug pour l'instant, tarif fixé par l'API). La colonne des gains se masque et
 * s'affiche ; le choix est gardé par le navigateur. Mis à jour en direct à chaque signalement.
 * Les joueurs n'apparaissent que sous leur pseudonyme (cloisonnement des données nominatives).
 */

const CLE_GAINS = "kapture.classement.gains";
const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

function lirePreference() {
  try { return localStorage.getItem(CLE_GAINS) !== "masques"; } catch { return true; }
}

export default {
  name: "ClassementView",

  setup() {
    const donnees = ref(null);
    const erreur = ref("");
    const gainsVisibles = ref(lirePreference());
    watch(gainsVisibles, (v) => {
      try { localStorage.setItem(CLE_GAINS, v ? "visibles" : "masques"); } catch { /* navigation privée */ }
    });

    /* Joueurs dont le nombre de bugs vient d'augmenter : leur ligne s'éclaire un instant. */
    const recents = ref(new Set());
    let minuteurRecents = 0;

    let requete = 0;
    async function charger() {
      const n = ++requete;                     // ignore les réponses arrivées dans le désordre
      try {
        const d = await api.classement();
        if (n !== requete) return;
        const avant = new Map((donnees.value?.joueurs ?? []).map((j) => [j.id_utilisateur, j.bugs]));
        if (donnees.value) {
          recents.value = new Set(d.joueurs.filter((j) => j.bugs > (avant.get(j.id_utilisateur) ?? 0)).map((j) => j.id_utilisateur));
          clearTimeout(minuteurRecents);
          minuteurRecents = window.setTimeout(() => (recents.value = new Set()), 1600);
        }
        donnees.value = d;
        erreur.value = "";
      } catch (e) {
        if (n === requete) erreur.value = e.message;
      }
    }
    charger();

    // Mise à jour en direct (regroupée) à chaque signalement.
    let minuteur = 0;
    const stop = surEntree((e) => {
      if (e.type !== "SIGNALEMENT") return;
      clearTimeout(minuteur);
      minuteur = window.setTimeout(charger, 300);
    });
    onBeforeUnmount(() => { stop(); clearTimeout(minuteur); clearTimeout(minuteurRecents); });

    const joueurs = computed(() => donnees.value?.joueurs ?? []);
    const actifs = computed(() => joueurs.value.filter((j) => j.bugs > 0).length);
    const maximum = computed(() => Math.max(1, ...joueurs.value.map((j) => j.bugs)));
    const prix = (v) => euros.format(v);

    return { donnees, erreur, gainsVisibles, recents, joueurs, actifs, maximum, prix };
  },

  template: /* html */ `
    <div class="classement">
      <header class="entete">
        <div>
          <h1>Classement</h1>
          <p class="muted">
            Bugs trouvés et signalés par chaque joueur<template v-if="donnees"> · {{ prix(donnees.tarif_euros) }} par bug</template>
          </p>
        </div>
        <button type="button" class="btn bascule-gains" :aria-pressed="gainsVisibles" @click="gainsVisibles = !gainsVisibles">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            <path v-if="gainsVisibles" d="M3 3l18 18" />
          </svg>
          {{ gainsVisibles ? "Masquer les gains" : "Afficher les gains" }}
        </button>
      </header>

      <p v-if="erreur" class="alert err">{{ erreur }}</p>

      <div class="tuiles">
        <div class="card tuile" style="--i: 0">
          <small>Joueurs</small>
          <b>{{ donnees ? actifs + " / " + joueurs.length : "…" }}</b>
          <span class="muted">ont signalé au moins un bug</span>
        </div>
        <div class="card tuile" style="--i: 1">
          <small>Bugs trouvés</small>
          <Transition name="fade" mode="out-in"><b :key="String(donnees?.total_bugs)">{{ donnees ? donnees.total_bugs : "…" }}</b></Transition>
          <span class="muted">tous joueurs confondus</span>
        </div>
        <!-- type="transition" : sinon Vue attendrait la fin de l'animation d'entrée de la tuile (déjà jouée) -->
        <Transition name="fade" type="transition">
          <div v-if="gainsVisibles" class="card tuile" style="--i: 2">
            <small>Gains versés</small>
            <Transition name="fade" mode="out-in"><b :key="String(donnees?.total_gains_euros)" class="argent">{{ donnees ? prix(donnees.total_gains_euros) : "…" }}</b></Transition>
            <span class="muted">{{ donnees ? prix(donnees.tarif_euros) + " par bug signalé" : "" }}</span>
          </div>
        </Transition>
      </div>

      <section class="card" aria-labelledby="t-joueurs">
        <div class="card-head"><h2 id="t-joueurs">Joueurs</h2><span class="muted">trié par bugs trouvés</span></div>
        <div class="card-body tableau">
          <div v-if="!donnees" class="skeleton" style="height: 180px" />
          <table v-else>
            <thead>
              <tr>
                <th scope="col" class="col-rang">#</th>
                <th scope="col">Joueur</th>
                <th scope="col" class="col-bugs">Bugs trouvés</th>
                <th v-if="gainsVisibles" scope="col" class="n">Gains</th>
              </tr>
            </thead>
            <TransitionGroup tag="tbody" name="list">
              <tr v-for="j in joueurs" :key="j.id_utilisateur" :class="{ podium: j.bugs > 0 && j.rang <= 3, plus: recents.has(j.id_utilisateur) }">
                <td class="col-rang"><span class="rang" :class="'r' + j.rang">{{ j.rang }}</span></td>
                <th scope="row" class="joueur">{{ j.id_utilisateur }}</th>
                <td class="col-bugs">
                  <div class="cellule">
                    <div class="barre" aria-hidden="true"><i :style="{ scale: (j.bugs / maximum) + ' 1' }" /></div>
                    <b>{{ j.bugs }}</b>
                  </div>
                </td>
                <td v-if="gainsVisibles" class="n argent">{{ prix(j.gains_euros) }}</td>
              </tr>
            </TransitionGroup>
            <tfoot>
              <tr>
                <td />
                <th scope="row">Total</th>
                <td class="col-bugs"><div class="cellule"><span class="barre vide-barre" aria-hidden="true" /><b>{{ donnees.total_bugs }}</b></div></td>
                <td v-if="gainsVisibles" class="n argent">{{ prix(donnees.total_gains_euros) }}</td>
              </tr>
            </tfoot>
          </table>
          <p v-if="donnees && !donnees.total_bugs" class="aide muted">
            Aucun bug signalé pour l'instant : appuie sur le bouton de signalement dans le jeu.
          </p>
        </div>
      </section>
    </div>
  `,
};

ajouterStyle("ClassementView", /* css */ `
.classement { display: grid; gap: 1.25rem; grid-template-columns: minmax(0, 1fr); }
.classement .entete { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; flex-wrap: wrap; }
.classement .entete p { margin: 0.3rem 0 0; }
.classement .bascule-gains svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
.classement .bascule-gains[aria-pressed="false"] { background: var(--ink); border-color: var(--ink); color: #fff; }
.classement .bascule-gains[aria-pressed="false"]:hover:not(:disabled) { background: #33332f; border-color: #33332f; }

.classement .tuiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; }
.classement .tuile { padding: 1rem 1.15rem; display: grid; gap: 0.15rem; }
.classement .tuile small { font-size: 0.8125rem; font-weight: 500; color: var(--ink-2); }
.classement .tuile b { font-size: 1.75rem; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.classement .tuile span { font-size: 0.78rem; }
@media (prefers-reduced-motion: no-preference) {
  .classement .tuile { animation: classement-monte 0.45s var(--ease-out) both; animation-delay: calc(var(--i) * 60ms); }
}
@keyframes classement-monte { from { opacity: 0; } }

.classement .tableau { overflow-x: auto; }
.classement table { width: 100%; border-collapse: collapse; font-size: 0.9rem; position: relative; }
.classement th, .classement td { padding: 0.65rem 0.6rem; text-align: left; border-bottom: 1px solid var(--line); white-space: nowrap; }
.classement thead th { font-size: 0.8125rem; color: var(--ink-2); font-weight: 600; border-bottom-color: var(--line-strong); }
.classement tbody th.joueur { font-weight: 600; }
.classement .n { text-align: right; font-variant-numeric: tabular-nums; }
.classement .argent { color: var(--ok); font-weight: 600; }
.classement .tuile b.argent { color: var(--ok); }

.classement .col-rang { width: 3rem; }
.classement .rang {
  width: 26px; height: 26px; border-radius: 50%; display: inline-grid; place-items: center;
  font-size: 0.8125rem; font-weight: 600; font-variant-numeric: tabular-nums;
  background: var(--surface-3); color: var(--ink-2);
}
.classement .podium .rang.r1 { background: var(--ink); color: #fff; }
.classement .podium .rang.r2, .classement .podium .rang.r3 { background: var(--surface); color: var(--ink); box-shadow: inset 0 0 0 1.5px var(--ink); }

.classement .col-bugs { width: 45%; }
/* flex dans un div : un td en display flex sortirait du tableau et décalerait sa bordure */
.classement .cellule { display: flex; align-items: center; gap: 0.6rem; min-width: 150px; }
.classement .barre { flex: 1; height: 6px; border-radius: 3px; background: var(--surface-3); overflow: hidden; }
.classement .barre i { display: block; height: 100%; border-radius: 3px; background: var(--accent); transform-origin: left; transition: scale 0.8s var(--ease-out); }
.classement .vide-barre { background: transparent; }
.classement .cellule b { min-width: 2.5rem; text-align: right; font-variant-numeric: tabular-nums; }

.classement tfoot th, .classement tfoot td { font-weight: 600; border-bottom: 0; border-top: 1px solid var(--line-strong); }
.classement tr.plus { animation: classement-eclat 1.6s var(--ease-out); }
@keyframes classement-eclat { from { background-color: var(--accent-soft); } }
.classement .aide { margin: 0.9rem 0 0; font-size: 0.875rem; }
`);
