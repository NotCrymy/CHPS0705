package fr.kapture.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

/**
 * Corps (optionnel) de {@code PUT /api/sessions/{id}/coupures/{titre}}.
 * Sans durée, la coupure tient jusqu'à ce que l'opérateur la rétablisse.
 */
public record CoupureRequest(

        @Min(value = 1, message = "La durée doit être d'au moins 1 seconde.")
        @Max(value = 86400, message = "La durée ne doit pas dépasser 24 heures.")
        @JsonProperty("duree_secondes") Integer dureeSecondes

) {
}
