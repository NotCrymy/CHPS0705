package fr.kapture.api.service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Service;

import fr.kapture.api.dto.Coupure;
import fr.kapture.api.exception.RequeteInvalideException;

/**
 * Coupure de la récolte d'un bug, session par session (CR de la séance 3 :
 * « mécanisme de désactivation temporaire des requêtes » pour les bugs à
 * forte fréquence de déclenchement).
 *
 * <p>Tant qu'un bug est coupé, l'overlay n'envoie plus ses apparitions et
 * l'API les ignore si elles arrivent quand même. Les coupures sont gardées
 * en mémoire, comme les variantes assignées : elles sont perdues au
 * redémarrage de l'API.</p>
 */
@Service
public class CoupureService {

    /** Instant stocké pour une coupure sans fin. */
    private static final Instant SANS_FIN = Instant.MAX;

    private final FluxService flux;
    private final Map<Integer, Map<String, Instant>> coupures = new ConcurrentHashMap<>();

    public CoupureService(FluxService flux) {
        this.flux = flux;
    }

    /** Coupe la récolte d'un bug, pour une durée ou sans fin ({@code dureeSecondes} nul). */
    public List<Coupure> couper(Integer idSession, String titre, Integer dureeSecondes) {
        String t = valider(titre);
        Instant jusqua = dureeSecondes == null ? SANS_FIN : maintenant().plusSeconds(dureeSecondes);
        coupures.computeIfAbsent(idSession, k -> new ConcurrentHashMap<>()).put(t, jusqua);
        return publier(idSession);
    }

    /** Rétablit la récolte d'un bug. Sans effet s'il n'était pas coupé. */
    public List<Coupure> retablir(Integer idSession, String titre) {
        String t = valider(titre);
        Map<String, Instant> parSession = coupures.get(idSession);
        if (parSession != null) {
            parSession.remove(t);
        }
        return publier(idSession);
    }

    /** Coupures encore actives de la session, triées par titre. Les coupures échues sont retirées. */
    public List<Coupure> actives(Integer idSession) {
        Map<String, Instant> parSession = coupures.get(idSession);
        if (parSession == null) {
            return List.of();
        }
        Instant t = maintenant();
        parSession.values().removeIf(jusqua -> !jusqua.isAfter(t));
        return parSession.entrySet().stream()
                .map(e -> new Coupure(e.getKey(), SANS_FIN.equals(e.getValue()) ? null : e.getValue()))
                .sorted(Comparator.comparing(Coupure::titre))
                .toList();
    }

    /** Vrai si la récolte de ce bug est coupée en ce moment pour la session. */
    public boolean estCoupe(Integer idSession, String titre) {
        return titre != null && actives(idSession).stream().anyMatch(c -> c.titre().equals(titre.trim()));
    }

    /** Pousse la liste des coupures actives aux overlays de la session (événement {@code coupures}). */
    public List<Coupure> publier(Integer idSession) {
        List<Coupure> liste = actives(idSession);
        flux.publierAuxOverlays(idSession, "coupures", liste);
        return liste;
    }

    private static String valider(String titre) {
        if (titre == null || titre.isBlank()) {
            throw new RequeteInvalideException("Le titre du bug est obligatoire.");
        }
        if (titre.length() > 100) {
            throw new RequeteInvalideException("Le titre ne doit pas dépasser 100 caractères.");
        }
        return titre.trim();
    }

    private static Instant maintenant() {
        return Instant.now().truncatedTo(ChronoUnit.MILLIS);
    }
}
