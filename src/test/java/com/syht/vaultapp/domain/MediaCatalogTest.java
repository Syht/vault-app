package com.syht.vaultapp.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Locale;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.ResourceLock;
import org.junit.jupiter.api.parallel.Resources;

class MediaCatalogTest {

    @Test
    void normalizesUnicodeWithoutLosingAccentsOrPunctuation() {
        String title = "\t\u00A0  L'E\u0301T\u00C9\u202F\u3000\u2014\nTOME\u20282 !\u00A0";
        String normalized = "l'\u00E9t\u00E9 \u2014 tome 2 !";

        assertThat(Media.normalizeTitle(title)).isEqualTo(normalized);
        assertThat(Media.normalizeTitle(normalized)).isEqualTo(normalized);
        assertThat(Media.normalizeTitle("\uFF26\uFF29\uFF2C\uFF2D")).isEqualTo("\uFF46\uFF49\uFF4C\uFF4D");
        assertThat(Media.normalizeTitle("\u00A0\t\u3000")).isEmpty();
        assertThat(Media.normalizeTitle(null)).isNull();
    }

    @Test
    @ResourceLock(Resources.LOCALE)
    void normalizesWithTheRootLocaleUnderATurkishDefault() {
        Locale previousLocale = Locale.getDefault();
        Locale previousDisplayLocale = Locale.getDefault(Locale.Category.DISPLAY);
        Locale previousFormatLocale = Locale.getDefault(Locale.Category.FORMAT);
        try {
            Locale.setDefault(Locale.forLanguageTag("tr-TR"));
            assertThat(Media.normalizeTitle("I \u0130")).isEqualTo("i i\u0307");
        } finally {
            Locale.setDefault(previousLocale);
            Locale.setDefault(Locale.Category.DISPLAY, previousDisplayLocale);
            Locale.setDefault(Locale.Category.FORMAT, previousFormatLocale);
        }
    }

    @Test
    void keepsTheDisplayTitleAndRecomputesTheKeyWhenItChanges() {
        var manga = new Manga();
        manga.setTitle("  Same\u00A0TITLE ");
        assertThat(manga.getTitle()).isEqualTo("  Same\u00A0TITLE ");
        assertThat(manga.getNormalizedTitle()).isEqualTo("same title");

        manga.setTitle("  Another\u202FTitle! ");
        assertThat(manga.getTitle()).isEqualTo("  Another\u202FTitle! ");
        assertThat(manga.getNormalizedTitle()).isEqualTo("another title!");
    }
}
