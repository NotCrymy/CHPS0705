package fr.kapture.api.controller;

import java.util.List;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import fr.kapture.api.dto.Coupure;
import fr.kapture.api.dto.CoupureRequest;
import fr.kapture.api.dto.SessionEtat;
import fr.kapture.api.service.SessionService;
import jakarta.validation.Valid;

/**
 * Couper ou rétablir la récolte d'un bug pour une session. Couper et
 * rétablir répondent l'état de la session, comme {@code PUT …/variante}.
 */
@RestController
@RequestMapping("/api/sessions/{id}/coupures")
public class CoupureController {

    private final SessionService sessionService;

    public CoupureController(SessionService sessionService) {
        this.sessionService = sessionService;
    }

    /** GET /api/sessions/{id}/coupures → coupures actives. */
    @GetMapping
    public List<Coupure> lister(@PathVariable("id") Integer id) {
        return sessionService.etat(id).coupures();
    }

    /** PUT /api/sessions/{id}/coupures/{titre} → coupe la récolte (corps optionnel : durée). */
    @PutMapping("/{titre}")
    public SessionEtat couper(
            @PathVariable("id") Integer id,
            @PathVariable("titre") String titre,
            @Valid @RequestBody(required = false) CoupureRequest requete) {
        return sessionService.couperBug(id, titre, requete == null ? null : requete.dureeSecondes());
    }

    /** DELETE /api/sessions/{id}/coupures/{titre} → rétablit la récolte. */
    @DeleteMapping("/{titre}")
    public SessionEtat retablir(@PathVariable("id") Integer id, @PathVariable("titre") String titre) {
        return sessionService.retablirBug(id, titre);
    }
}
