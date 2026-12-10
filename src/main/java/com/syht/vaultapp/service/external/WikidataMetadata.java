package com.syht.vaultapp.service.external;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.MissingNode;
import com.syht.vaultapp.api.model.AdaptedFrom;
import com.syht.vaultapp.api.model.AnimeDTO;
import com.syht.vaultapp.api.model.ComicsDTO;
import com.syht.vaultapp.api.model.Demographic;
import com.syht.vaultapp.api.model.FilmDTO;
import com.syht.vaultapp.api.model.MangaDTO;
import com.syht.vaultapp.api.model.MediaDTO;
import com.syht.vaultapp.api.model.MediaGenre;
import com.syht.vaultapp.api.model.MediaType;
import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Pattern;

/** Maps explicitly supported Wikibase statements to the Vault catalogue. */
final class WikidataMetadata {

    static final Pattern ITEM_ID = Pattern.compile("Q[1-9][0-9]{0,18}");
    static final String COMIC_BOOK_ALBUM = "Q2831984";
    static final String GRAPHIC_NOVEL = "Q725377";
    static final Set<String> MANGA_CLASSES = Set.of("Q8274", "Q21198342", "Q21202185");
    private static final Pattern TIME = Pattern.compile("\\+(0*[0-9]{4})-([0-9]{2})-([0-9]{2})T00:00:00Z");
    private static final Pattern DECIMAL = Pattern.compile("[+-]?[0-9]{1,10}(?:\\.[0-9]{1,9})?");
    private static final String ONE_SHOT_MANGA = "Q21202185";
    private static final String FILM_SERIES = "Q24856";
    private static final String CHAPTER = "Q1980247";
    private static final String VOLUME = "Q1238720";
    private static final String ANIMATION_STUDIO = "Q1107679";
    private static final Map<String, AdaptedFrom> ADAPTATION_SOURCES = Map.of(
        "Q747381",
        AdaptedFrom.LIGHT_NOVEL,
        "Q104213567",
        AdaptedFrom.LIGHT_NOVEL,
        "Q689445",
        AdaptedFrom.VISUAL_NOVEL,
        "Q7889",
        AdaptedFrom.VIDEO_GAME,
        "Q7978994",
        AdaptedFrom.WEBTOON
    );
    private static final Map<String, Demographic> DEMOGRAPHICS = Map.of(
        "Q231302",
        Demographic.SHONEN,
        "Q237338",
        Demographic.SEINEN,
        "Q242492",
        Demographic.SHOJO,
        "Q503106",
        Demographic.JOSEI
    );
    private static final List<String> LABEL_LANGUAGES = List.of("fr", "en", "ja", "mul");
    private static final Map<String, MediaGenre> GENRES = Map.ofEntries(
        Map.entry("Q188473", MediaGenre.ACTION),
        Map.entry("Q319221", MediaGenre.ADVENTURE),
        Map.entry("Q157443", MediaGenre.COMEDY),
        Map.entry("Q130232", MediaGenre.DRAMA),
        Map.entry("Q157394", MediaGenre.FANTASY),
        Map.entry("Q200092", MediaGenre.HORROR),
        Map.entry("Q1200678", MediaGenre.MYSTERY),
        Map.entry("Q1054574", MediaGenre.ROMANCE),
        Map.entry("Q471839", MediaGenre.SCI_FI),
        Map.entry("Q2484376", MediaGenre.THRILLER),
        Map.entry("Q172980", MediaGenre.WESTERN),
        Map.entry("Q959790", MediaGenre.CRIME),
        Map.entry("Q369747", MediaGenre.WAR),
        Map.entry("Q93204", MediaGenre.DOCUMENTARY),
        Map.entry("Q24925", MediaGenre.SCI_FI),
        Map.entry("Q1782964", MediaGenre.SCI_FI),
        Map.entry("Q104536775", MediaGenre.ROMANCE),
        Map.entry("Q15637305", MediaGenre.MYSTERY),
        Map.entry("Q15637301", MediaGenre.FANTASY),
        Map.entry("Q61942616", MediaGenre.SUPERNATURAL),
        Map.entry("Q101240934", MediaGenre.HISTORICAL),
        Map.entry("Q15712918", MediaGenre.ADVENTURE),
        Map.entry("Q12767035", MediaGenre.HORROR),
        Map.entry("Q103111961", MediaGenre.POST_APOCALYPTIC)
    );

    private WikidataMetadata() {}

    static String title(JsonNode entity) {
        String french = text(entity.path("labels").path("fr").path("value"));
        if (french != null) {
            return french;
        }
        String original = unique(unqualified(entity, "P1476"), value -> text(value.path("text")));
        return original == null ? label(entity) : original;
    }

    static String label(JsonNode entity) {
        for (String language : LABEL_LANGUAGES) {
            String value = text(entity.path("labels").path(language).path("value"));
            if (value != null) {
                return value;
            }
        }
        return null;
    }

    static Set<String> detailReferences(JsonNode entity, MediaType type) {
        Set<String> references = new LinkedHashSet<>();
        Collection<String> properties =
            switch (type) {
                case MANGA -> List.of("P50", "P110");
                case FILM -> List.of("P57", "P179");
                case ANIME -> List.of("P144");
                case COMICS -> List.of(comicWriterProperty(entity), "P110", "P6338", "P123");
                default -> List.of();
            };
        properties.forEach(property -> references.addAll(itemIds(unqualified(entity, property))));
        if (type == MediaType.ANIME) {
            references.addAll(itemIds(productionCompanies(entity)));
        }
        return references;
    }

    static MediaDTO map(JsonNode entity, MediaType type, String title, Map<String, JsonNode> referencedEntities) {
        ReleaseDate release = release(entity, type);
        MediaDTO media;
        if (type == MediaType.MANGA) {
            var manga = new MangaDTO("manga", title, null);
            manga.setMangaka(name(entity, "P50", referencedEntities));
            manga.setIllustrator(name(entity, "P110", referencedEntities));
            manga.setChaptersCount(parts(entity, CHAPTER));
            manga.setVolumeCount(parts(entity, VOLUME));
            String audience = unique(unqualified(entity, "P2360"), WikidataMetadata::entityId);
            manga.setDemographic(audience == null ? null : DEMOGRAPHICS.get(audience));
            ReleaseDate end = unique(unqualified(entity, "P582"), WikidataMetadata::calendarDate);
            if (end != null && end.date() != null && release != null && release.date() != null && !end.date().isBefore(release.date())) {
                manga.setEndDate(end.date());
            }
            media = manga;
        } else if (type == MediaType.FILM) {
            var film = new FilmDTO("film", title, null);
            film.setDirector(name(entity, "P57", referencedEntities));
            film.setDuration(unique(unqualified(entity, "P2047"), WikidataMetadata::wholeMinutes));
            String seriesId = unique(unqualified(entity, "P179"), WikidataMetadata::entityId);
            JsonNode series = seriesId == null ? null : referencedEntities.get(seriesId);
            if (series != null && itemIds(unqualified(series, "P31")).contains(FILM_SERIES)) {
                film.setSaga(label(series));
            }
            media = film;
        } else if (type == MediaType.ANIME) {
            var anime = new AnimeDTO("anime", title, null);
            anime.setStudio(studio(entity, referencedEntities));
            anime.setEpisodesCount(
                unique(unqualified(entity, "P1113"), value ->
                    "1".equals(value.path("unit").textValue()) ? positiveInteger(amount(value)) : null
                )
            );
            anime.setAdaptedFrom(adaptedFrom(entity, referencedEntities));
            media = anime;
        } else {
            var comics = new ComicsDTO("comics", title, null);
            comics.setScenarist(name(entity, comicWriterProperty(entity), referencedEntities));
            comics.setIllustrator(name(entity, "P110", referencedEntities));
            comics.setColorist(name(entity, "P6338", referencedEntities));
            comics.setPublisher(name(entity, "P123", referencedEntities));
            comics.setVolumeCount(parts(entity, VOLUME));
            media = comics;
        }
        if (type == MediaType.ANIME || type == MediaType.COMICS) {
            ReleaseDate end = unique(unqualified(entity, "P582"), WikidataMetadata::calendarDate);
            if (end != null && end.date() != null && release != null && release.date() != null && !end.date().isBefore(release.date())) {
                media.setEndDate(end.date());
            }
        }
        media.setReleaseDate(release == null ? null : release.date());
        var genres = EnumSet.noneOf(MediaGenre.class);
        for (String genreId : itemIds(unqualified(entity, "P136"))) {
            MediaGenre genre = GENRES.get(genreId);
            if (genre != null) {
                genres.add(genre);
            }
        }
        media.setGenres(genres);
        return media;
    }

    static Integer releaseYear(JsonNode entity, MediaType type) {
        ReleaseDate result = release(entity, type);
        return result == null ? null : result.year();
    }

    private static ReleaseDate release(JsonNode entity, MediaType type) {
        if (type == MediaType.FILM) {
            return unique(unqualified(entity, "P577"), WikidataMetadata::calendarDate);
        }
        var start = unqualified(entity, "P580");
        var classes = itemIds(unqualified(entity, "P31"));
        if (
            start.isEmpty() &&
            ((type == MediaType.MANGA && classes.contains(ONE_SHOT_MANGA)) ||
                (type == MediaType.COMICS && (classes.contains(COMIC_BOOK_ALBUM) || classes.contains(GRAPHIC_NOVEL))))
        ) {
            // A series publication claim can describe an individual volume.
            return unique(unqualified(entity, "P577"), WikidataMetadata::calendarDate);
        }
        return unique(start, WikidataMetadata::calendarDate);
    }

    static boolean isComicEditionOrNumberedIssue(JsonNode entity) {
        return List.of("P629", "P433", "P478").stream().anyMatch(property -> !values(entity, property, statement -> true).isEmpty());
    }

    static boolean hasOriginalComicIdentity(JsonNode entity) {
        // A named original album can belong to a cycle. Membership alone does not establish work identity.
        return (
            unique(unqualified(entity, "P1476"), value -> text(value.path("text"))) != null &&
            (!itemIds(unqualified(entity, "P58")).isEmpty() || !itemIds(unqualified(entity, "P50")).isEmpty()) &&
            (unique(unqualified(entity, "P577"), WikidataMetadata::calendarDate) != null ||
                unique(unqualified(entity, "P580"), WikidataMetadata::calendarDate) != null)
        );
    }

    private static String comicWriterProperty(JsonNode entity) {
        var classes = itemIds(unqualified(entity, "P31"));
        boolean authoredAlbum = (classes.contains(COMIC_BOOK_ALBUM) || classes.contains(GRAPHIC_NOVEL)) && hasOriginalComicIdentity(entity);
        // A work's author may supply the writing credit for an original album if no scriptwriting claim exists.
        return authoredAlbum && values(entity, "P58", statement -> true).isEmpty() ? "P50" : "P58";
    }

    private static List<JsonNode> productionCompanies(JsonNode entity) {
        var explicit = values(entity, "P272", WikidataMetadata::animationStudioRole);
        return explicit.isEmpty() ? unqualified(entity, "P272") : explicit;
    }

    private static boolean animationStudioRole(JsonNode statement) {
        var qualifiers = statement.path("qualifiers");
        if (qualifiers.size() != 1) {
            return false;
        }
        for (String property : List.of("P3831", "P2868")) {
            var role = qualifiers.path(property);
            if (role.size() == 1 && ANIMATION_STUDIO.equals(entityId(role.path(0).path("datavalue").path("value")))) {
                return true;
            }
        }
        return false;
    }

    private static String studio(JsonNode entity, Map<String, JsonNode> references) {
        var explicit = values(entity, "P272", WikidataMetadata::animationStudioRole);
        if (!explicit.isEmpty()) {
            String id = unique(explicit, WikidataMetadata::entityId);
            return id == null || !references.containsKey(id) ? null : label(references.get(id));
        }
        var known = itemIds(unqualified(entity, "P272"))
            .stream()
            .map(references::get)
            .filter(Objects::nonNull)
            .filter(company -> itemIds(unqualified(company, "P31")).contains(ANIMATION_STUDIO))
            .toList();
        return known.size() == 1 ? label(known.getFirst()) : null;
    }

    private static AdaptedFrom adaptedFrom(JsonNode entity, Map<String, JsonNode> references) {
        return unique(unqualified(entity, "P144"), value -> {
            String id = entityId(value);
            JsonNode source = id == null ? null : references.get(id);
            if (source == null) {
                return null;
            }
            var categories = EnumSet.noneOf(AdaptedFrom.class);
            for (String sourceClass : itemIds(unqualified(source, "P31"))) {
                if (MANGA_CLASSES.contains(sourceClass)) {
                    categories.add(AdaptedFrom.MANGA);
                } else if (ADAPTATION_SOURCES.containsKey(sourceClass)) {
                    categories.add(ADAPTATION_SOURCES.get(sourceClass));
                }
            }
            // A visual novel can also be classified as a video game.
            if (categories.contains(AdaptedFrom.VISUAL_NOVEL)) {
                categories.remove(AdaptedFrom.VIDEO_GAME);
            }
            return categories.size() == 1 ? categories.iterator().next() : null;
        });
    }

    private static String name(JsonNode entity, String property, Map<String, JsonNode> references) {
        String id = unique(unqualified(entity, property), WikidataMetadata::entityId);
        JsonNode reference = id == null ? null : references.get(id);
        return reference == null ? null : label(reference);
    }

    private static Integer parts(JsonNode entity, String part) {
        return unique(values(entity, "P2635", statement -> countScope(statement, part)), value -> {
            String unit = value.path("unit").textValue();
            return "1".equals(unit) || part.equals(itemUri(unit)) ? positiveInteger(amount(value)) : null;
        });
    }

    private static boolean countScope(JsonNode statement, String part) {
        JsonNode qualifiers = statement.path("qualifiers");
        if (qualifiers.isEmpty()) {
            return part.equals(itemUri(statement.path("mainsnak").path("datavalue").path("value").path("unit").textValue()));
        }
        JsonNode appliesToPart = qualifiers.path("P518");
        return (
            qualifiers.size() == 1 &&
            appliesToPart.size() == 1 &&
            part.equals(entityId(appliesToPart.path(0).path("datavalue").path("value")))
        );
    }

    private static Integer wholeMinutes(JsonNode value) {
        BigDecimal amount = amount(value);
        String unit = itemUri(value.path("unit").textValue());
        if (amount == null || unit == null) {
            return null;
        }
        try {
            return switch (unit) {
                case "Q7727" -> positiveInteger(amount);
                case "Q11574" -> positiveInteger(amount.divide(BigDecimal.valueOf(60)));
                case "Q25235" -> positiveInteger(amount.multiply(BigDecimal.valueOf(60)));
                default -> null;
            };
        } catch (ArithmeticException ignored) {
            return null;
        }
    }

    private static BigDecimal amount(JsonNode value) {
        String raw = value.path("amount").textValue();
        if (raw == null || !DECIMAL.matcher(raw).matches()) {
            return null;
        }
        BigDecimal amount = new BigDecimal(raw);
        for (String bound : List.of("lowerBound", "upperBound")) {
            String limit = value.path(bound).textValue();
            if (limit != null && (!DECIMAL.matcher(limit).matches() || amount.compareTo(new BigDecimal(limit)) != 0)) {
                return null;
            }
        }
        return amount;
    }

    private static Integer positiveInteger(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0) {
            return null;
        }
        try {
            return amount.intValueExact();
        } catch (ArithmeticException ignored) {
            return null;
        }
    }

    private static ReleaseDate calendarDate(JsonNode value) {
        String time = value.path("time").asText();
        int precision = value.path("precision").asInt(-1);
        var match = TIME.matcher(time);
        if (
            !"Q1985727".equals(itemUri(value.path("calendarmodel").textValue())) ||
            precision < 9 ||
            !match.matches() ||
            value.path("before").asInt() != 0 ||
            value.path("after").asInt() != 0 ||
            value.path("timezone").asInt() != 0
        ) {
            return null;
        }
        int year = Integer.parseInt(match.group(1));
        if (year == 0) {
            return null;
        }
        if (precision < 11) {
            return new ReleaseDate(year, null);
        }
        try {
            return new ReleaseDate(year, LocalDate.of(year, Integer.parseInt(match.group(2)), Integer.parseInt(match.group(3))));
        } catch (DateTimeException ignored) {
            return null;
        }
    }

    static List<JsonNode> unqualified(JsonNode entity, String property) {
        return values(entity, property, statement -> statement.path("qualifiers").isEmpty());
    }

    private static List<JsonNode> values(JsonNode entity, String property, Predicate<JsonNode> scope) {
        List<JsonNode> preferred = new ArrayList<>();
        List<JsonNode> normal = new ArrayList<>();
        for (JsonNode statement : entity.path("claims").path(property)) {
            if (!scope.test(statement)) {
                continue;
            }
            JsonNode snak = statement.path("mainsnak");
            JsonNode value = "value".equals(snak.path("snaktype").asText())
                ? snak.path("datavalue").path("value")
                : MissingNode.getInstance();
            switch (statement.path("rank").asText()) {
                case "preferred" -> preferred.add(value);
                case "normal" -> normal.add(value);
                default -> {
                    // Deprecated statements are excluded.
                }
            }
        }
        return preferred.isEmpty() ? normal : preferred;
    }

    static Set<String> itemIds(List<JsonNode> values) {
        Set<String> ids = new LinkedHashSet<>();
        values.stream().map(WikidataMetadata::entityId).filter(Objects::nonNull).forEach(ids::add);
        return ids;
    }

    private static String entityId(JsonNode value) {
        String id = value.path("id").textValue();
        return id != null && ITEM_ID.matcher(id).matches() ? id : null;
    }

    private static String itemUri(String url) {
        if (url == null) {
            return null;
        }
        for (String prefix : List.of("http://www.wikidata.org/entity/", "https://www.wikidata.org/entity/")) {
            if (url.startsWith(prefix)) {
                String id = url.substring(prefix.length());
                return ITEM_ID.matcher(id).matches() ? id : null;
            }
        }
        return null;
    }

    private static <T> T unique(List<JsonNode> values, Function<JsonNode, T> convert) {
        T unique = null;
        for (JsonNode value : values) {
            T converted = convert.apply(value);
            if (converted == null || (unique != null && !unique.equals(converted))) {
                return null;
            }
            unique = converted;
        }
        return unique;
    }

    private static String text(JsonNode node) {
        String value = node.textValue();
        return value != null && !value.isBlank() && value.indexOf(0) == -1 && value.codePointCount(0, value.length()) <= 255 ? value : null;
    }

    private record ReleaseDate(int year, LocalDate date) {}
}
