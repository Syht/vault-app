package com.syht.vaultapp.shared;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

public final class TitleNormalizer {

    private static final Pattern WHITESPACE = Pattern.compile("\\s+", Pattern.UNICODE_CHARACTER_CLASS);
    private static final Pattern EDGE_SPACE = Pattern.compile("\\A | \\z");

    private TitleNormalizer() {}

    public static String normalize(String title) {
        if (title == null) {
            return null;
        }
        String collapsed = WHITESPACE.matcher(Normalizer.normalize(title, Normalizer.Form.NFC)).replaceAll(" ");
        String lowercase = EDGE_SPACE.matcher(collapsed).replaceAll("").toLowerCase(Locale.ROOT);
        return Normalizer.normalize(lowercase, Normalizer.Form.NFC);
    }
}
