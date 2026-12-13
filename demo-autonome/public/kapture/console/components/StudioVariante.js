import { computed, ref, watch } from "vue";
import ReportButton from "@/components/ReportButton.js";
import { ANIMATIONS, CONFIG_NEUTRE, INTENTIONS, POSITIONS, TAILLES } from "@/shared/constants.js";
import { ajouterStyle } from "@/shared/style.js";

/*
 * Choix d'une variante du catalogue ou réglage d'une configuration personnalisée,
 * avec aperçu en direct sur une scène de jeu factice.
 * Reprise de front/src/console/components/StudioVariante.vue.
 */

/** Copie profonde : structuredClone échoue sur les proxys réactifs de Vue. */
const copie = (c) => JSON.parse(JSON.stringify(c));

export default {
  name: "StudioVariante",
  components: { ReportButton },
  props: {
    variantes: { type: Array, required: true },
    courante: { type: Object, default: null },
    varianteCouranteId: { type: Number, default: null },
    occupe: { type: Boolean, default: false },
    /** Masque la scène d'aperçu (quand le vrai jeu est affiché à côté). */
    sansApercu: { type: Boolean, default: false },
  },
  emits: ["appliquer"],

  setup(props, { emit }) {
    const brouillon = ref(copie(props.courante ?? CONFIG_NEUTRE));
    const choisie = ref(props.varianteCouranteId);

    // Nouvelle session sélectionnée ou variante changée ailleurs : on se recale.
    watch(() => [props.courante, props.varianteCouranteId], ([c, id]) => {
      brouillon.value = copie(c ?? CONFIG_NEUTRE);
      choisie.value = id;
    });

    function choisir(v) {
      choisie.value = v.id;
      brouillon.value = copie(v.config);
    }

    /** Le brouillon correspond-il exactement à une variante du catalogue ? */
    const correspondance = computed(() => {
      const v = props.variantes.find((x) => x.id === choisie.value);
      return v && JSON.stringify(v.config) === JSON.stringify(brouillon.value) ? v : null;
    });

    const modifie = computed(() =>
      JSON.stringify(brouillon.value) !== JSON.stringify(props.courante) || (correspondance.value?.id ?? null) !== props.varianteCouranteId);

    function appliquer() {
      emit("appliquer", correspondance.value ? { variante_id: correspondance.value.id } : { config: copie(brouillon.value) });
    }

    const demoCompteur = ref(3);

    return {
      ANIMATIONS, INTENTIONS, POSITIONS, TAILLES,
      brouillon, choisir, correspondance, modifie, appliquer, demoCompteur,
    };
  },

  template: /* html */ `
    <div class="studio">
      <div class="catalogue" role="radiogroup" aria-label="Variantes du catalogue">
        <button
          v-for="(v, i) in variantes"
          :key="v.id"
          type="button"
          role="radio"
          class="preset"
          :class="{ actif: correspondance?.id === v.id, courante: varianteCouranteId === v.id }"
          :aria-checked="correspondance?.id === v.id"
          :style="{ '--i': i }"
          @click="choisir(v)"
        >
          <span class="mini">
            <ReportButton v-if="v.config.visible" :config="{ ...v.config, taille: 'S', libelle: '', position: 'bas-droite' }" :compteur="2" apercu />
            <span v-else class="masque" aria-hidden="true">⌀</span>
          </span>
          <span class="nom">{{ v.nom }}</span>
          <span class="chip" :class="INTENTIONS[v.intention].ton">{{ INTENTIONS[v.intention].label }}</span>
          <span v-if="varianteCouranteId === v.id" class="en-cours">en cours</span>
        </button>
      </div>

      <div class="atelier" :class="{ seul: sansApercu }">
        <div v-if="!sansApercu" class="scene" :class="'pos-' + brouillon.position" aria-label="Aperçu en jeu">
          <div class="decor" aria-hidden="true"><i /><i /><i /><span class="perso" /></div>
          <Transition name="apercu" mode="out-in">
            <div v-if="brouillon.visible" :key="brouillon.position" class="ancre">
              <ReportButton :config="brouillon" :compteur="demoCompteur" apercu />
            </div>
            <p v-else class="cache">Bouton masqué : le joueur ne peut pas signaler.</p>
          </Transition>
          <span class="etiquette">Aperçu</span>
        </div>

        <div class="reglages">
          <label class="switch">
            <input v-model="brouillon.visible" type="checkbox">
            <span class="piste" aria-hidden="true" />
            Bouton visible
          </label>

          <div class="duo">
            <label class="field"><span>Couleur</span>
              <input v-model="brouillon.couleur" type="color">
            </label>
            <label class="field"><span>Opacité · {{ Math.round(brouillon.opacite * 100) }} %</span>
              <input v-model.number="brouillon.opacite" type="range" min="0.1" max="1" step="0.05">
            </label>
          </div>

          <div class="field">
            <span>Taille</span>
            <div class="segments">
              <button v-for="t in TAILLES" :key="t.value" type="button" :class="{ on: brouillon.taille === t.value }" @click="brouillon.taille = t.value">{{ t.value }}</button>
            </div>
          </div>

          <label class="field"><span>Libellé ({{ brouillon.libelle.length }}/40, vide = icône seule)</span>
            <input v-model="brouillon.libelle" maxlength="40" placeholder="Signaler un bug">
          </label>

          <div class="duo">
            <label class="field"><span>Animation</span>
              <select v-model="brouillon.animation">
                <option v-for="a in ANIMATIONS" :key="a.value" :value="a.value">{{ a.label }}</option>
              </select>
            </label>
            <label class="field"><span>Position</span>
              <select v-model="brouillon.position">
                <option v-for="p in POSITIONS" :key="p.value" :value="p.value">{{ p.label }}</option>
              </select>
            </label>
          </div>

          <div class="duo">
            <label class="field"><span>Badge</span>
              <select v-model="brouillon.badge.mode">
                <option value="aucun">Aucun</option>
                <option value="texte">Texte</option>
                <option value="compteur">Compteur de bugs non signalés</option>
              </select>
            </label>
            <label v-if="brouillon.badge.mode === 'texte'" class="field"><span>Texte du badge</span>
              <input v-model="brouillon.badge.texte" maxlength="3" placeholder="!">
            </label>
            <label v-else-if="brouillon.badge.mode === 'compteur'" class="field"><span>Aperçu : {{ demoCompteur }} bug(s)</span>
              <input v-model.number="demoCompteur" type="range" min="0" max="12">
            </label>
          </div>

          <div class="action">
            <span class="muted">{{ correspondance ? 'Variante « ' + correspondance.nom + ' »' : "Configuration personnalisée" }}</span>
            <button type="button" class="btn btn-primary" :disabled="!modifie || occupe" @click="appliquer">
              {{ occupe ? "Envoi…" : modifie ? "Appliquer en jeu" : "Déjà appliquée" }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
};

ajouterStyle("StudioVariante", /* css */ `
.studio .catalogue { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 0.6rem; margin-bottom: 1rem; }
.studio .preset {
  position: relative; display: grid; justify-items: start; gap: 0.35rem;
  padding: 0.75rem; border-radius: var(--radius-sm); cursor: pointer; text-align: left;
  font: inherit; color: var(--ink);
  background: var(--surface); border: 1px solid var(--line);
  transition: border-color 0.15s, background-color 0.15s;
}
.studio .preset:hover { border-color: var(--line-strong); background: var(--bg-2); }
.studio .preset.actif { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.studio .mini { height: 46px; display: flex; align-items: center; padding-left: 4px; }
.studio .masque { font-size: 1.4rem; color: var(--muted); }
.studio .nom { font-weight: 600; }
.studio .en-cours { position: absolute; top: 0.6rem; right: 0.65rem; font-size: 0.75rem; font-weight: 500; color: var(--accent); }
@media (prefers-reduced-motion: no-preference) {
  .studio .preset { animation: studio-apparait 0.4s var(--ease-out) both; animation-delay: calc(var(--i) * 40ms); }
}
@keyframes studio-apparait { from { opacity: 0; } }

.studio { container-type: inline-size; }
.studio .atelier { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 1rem; }
.studio .atelier.seul { grid-template-columns: 1fr; }
@container (max-width: 640px) { .studio .atelier { grid-template-columns: 1fr; } }

.studio .scene {
  position: relative; min-height: 300px; border-radius: var(--radius-sm); overflow: hidden;
  background: #2b2d31;
}
.studio .decor i { position: absolute; background: #44474e; }
.studio .decor i:nth-child(1) { left: 18%; top: 15%; width: 10px; height: 45%; }
.studio .decor i:nth-child(2) { left: 40%; top: 62%; width: 35%; height: 10px; }
.studio .decor i:nth-child(3) { left: 72%; top: 18%; width: 10px; height: 30%; }
.studio .decor { position: absolute; inset: 0; background-image: linear-gradient(rgb(255 255 255 / 0.04) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.04) 1px, transparent 1px); background-size: 28px 28px; }
.studio .perso { position: absolute; left: 30%; top: 45%; width: 18px; height: 18px; border-radius: 50%; background: #e5c07b; }
.studio .ancre { position: absolute; }
.studio .pos-bas-droite .ancre { right: 18px; bottom: 18px; }
.studio .pos-bas-gauche .ancre { left: 18px; bottom: 18px; }
.studio .pos-haut-droite .ancre { right: 18px; top: 18px; }
.studio .pos-haut-gauche .ancre { left: 18px; top: 18px; }
.studio .cache { position: absolute; inset: auto 0 1rem; margin: 0; text-align: center; font-size: 0.8125rem; color: #c9cbd0; }
.studio .etiquette { position: absolute; left: 50%; top: 10px; translate: -50% 0; font-size: 0.6875rem; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; color: #c9cbd0; }
.studio .apercu-enter-active { transition: opacity 0.3s, scale 0.45s cubic-bezier(0.34, 1.56, 0.64, 1); }
.studio .apercu-leave-active { transition: opacity 0.15s, scale 0.15s; }
.studio .apercu-enter-from, .studio .apercu-leave-to { opacity: 0; scale: 0.5; }

.studio .reglages { display: grid; gap: 0.85rem; align-content: start; }
.studio .duo { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
.studio .segments { display: flex; border-radius: var(--radius-sm); border: 1px solid var(--line-strong); overflow: hidden; }
.studio .segments button {
  flex: 1; font: inherit; font-weight: 500; padding: 0.4rem; border: 0; cursor: pointer;
  background: var(--surface); color: var(--ink-2); transition: background-color 0.15s, color 0.15s;
}
.studio .segments button + button { border-left: 1px solid var(--line); }
.studio .segments button:hover:not(.on) { background: var(--surface-2); }
.studio .segments button.on { background: var(--ink); color: #fff; }

.studio .switch { position: relative; display: flex; align-items: center; gap: 0.6rem; font-weight: 500; cursor: pointer; width: fit-content; }
/* Case cachée ancrée dans son libellé (sinon width: 100% de console.css l'étirait sur toute la page) */
.studio .switch input { position: absolute; opacity: 0; inset: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; }
.studio .piste { width: 36px; height: 20px; border-radius: 999px; background: #c9c8c2; position: relative; transition: background-color 0.2s; }
.studio .piste::after { content: ""; position: absolute; left: 3px; top: 3px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: translate 0.25s var(--ease-out); }
.studio .switch input:checked + .piste { background: var(--ink); }
.studio .switch input:checked + .piste::after { translate: 16px 0; }
.studio .switch input:focus-visible + .piste { outline: 2px solid var(--accent); outline-offset: 2px; }

.studio .action { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding-top: 0.75rem; border-top: 1px solid var(--line); font-size: 0.8125rem; }
`);
