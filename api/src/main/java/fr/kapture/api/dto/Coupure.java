package fr.kapture.api.dto;

import java.time.Instant;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Un bug dont la récolte est coupée pour une session : ses apparitions ne
 * sont plus enregistrées jusqu'à {@code jusqua}, ou jusqu'à ce que
 * l'opérateur la rétablisse si {@code jusqua} est nul.
 */
public record Coupure(

        @JsonProperty("titre") String titre,

        @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", timezone = "UTC")
        @JsonProperty("jusqua") Instant jusqua

) {
}
