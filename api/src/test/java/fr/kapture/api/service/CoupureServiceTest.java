package fr.kapture.api.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import fr.kapture.api.dto.Coupure;
import fr.kapture.api.exception.RequeteInvalideException;

/** Couper et rétablir la récolte d'un bug. */
class CoupureServiceTest {

    private FluxService flux;
    private CoupureService service;

    @BeforeEach
    void preparer() {
        flux = mock(FluxService.class);
        service = new CoupureService(flux);
    }

    @Test
    void couperSansDureeTientJusquAuRetablissement() {
        List<Coupure> liste = service.couper(42, "BUG3", null);

        assertThat(liste).containsExactly(new Coupure("BUG3", null));
        assertThat(service.estCoupe(42, "BUG3")).isTrue();
        assertThat(service.estCoupe(42, "BUG1")).isFalse();
        assertThat(service.estCoupe(7, "BUG3")).as("une autre session n'est pas touchée").isFalse();
        verify(flux).publierAuxOverlays(eq(42), eq("coupures"), eq(liste));
    }

    @Test
    void couperAvecDureeDonneUneEcheance() {
        Instant avant = Instant.now();
        Coupure c = service.couper(42, "BUG3", 300).getFirst();

        assertThat(c.jusqua()).isAfter(avant.plusSeconds(299)).isBefore(avant.plusSeconds(301));
    }

    @Test
    void retablirRendLaRecolte() {
        service.couper(42, "BUG3", null);
        service.couper(42, "BUG1", 60);

        assertThat(service.retablir(42, "BUG3")).extracting(Coupure::titre).containsExactly("BUG1");
        assertThat(service.estCoupe(42, "BUG3")).isFalse();
    }

    @Test
    void retablirUnBugNonCoupeEstSansEffet() {
        assertThat(service.retablir(42, "BUG3")).isEmpty();
    }

    @Test
    void titreObligatoire() {
        assertThatThrownBy(() -> service.couper(42, " ", null)).isInstanceOf(RequeteInvalideException.class);
        assertThatThrownBy(() -> service.couper(42, "x".repeat(101), null)).isInstanceOf(RequeteInvalideException.class);
    }
}
