package com.syht.vaultapp.launcher;

import java.util.regex.Pattern;

/** Validates the readiness document while retaining only its root status. */
final class ReadinessJson {

    private static final int MAX_NESTING = 32;
    private static final Pattern STRING = Pattern.compile("\"(?:[^\"\\\\\\x00-\\x1f]++|\\\\(?:[\"\\\\/bfnrt]|u[0-9a-fA-F]{4}))*+\"");
    private static final Pattern NUMBER = Pattern.compile("-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?");

    private final String body;
    private int index;
    private boolean statusSeen;
    private boolean up;

    private ReadinessJson(String body) {
        this.body = body;
    }

    static boolean isUp(String body) {
        var reader = new ReadinessJson(body);
        try {
            reader.space();
            reader.object(0);
            reader.space();
            return reader.index == body.length() && reader.up;
        } catch (InvalidDocument ex) {
            return false;
        }
    }

    private void object(int depth) throws InvalidDocument {
        expect('{');
        space();
        if (consume('}')) {
            return;
        }
        do {
            space();
            boolean status = readString(depth == 0, "status");
            space();
            expect(':');
            space();
            if (status) {
                if (statusSeen) {
                    throw new InvalidDocument();
                }
                statusSeen = true;
                if (next() == '"') {
                    up = readString(true, "UP");
                } else {
                    value(depth + 1);
                }
            } else {
                value(depth + 1);
            }
            space();
        } while (consume(','));
        expect('}');
    }

    private void array(int depth) throws InvalidDocument {
        expect('[');
        space();
        if (consume(']')) {
            return;
        }
        do {
            space();
            value(depth + 1);
            space();
        } while (consume(','));
        expect(']');
    }

    private void value(int depth) throws InvalidDocument {
        if (depth > MAX_NESTING) {
            throw new InvalidDocument();
        }
        switch (next()) {
            case '{' -> object(depth);
            case '[' -> array(depth);
            case '"' -> readString(false, "");
            case 't' -> literal("true");
            case 'f' -> literal("false");
            case 'n' -> literal("null");
            default -> tokenEnd(NUMBER);
        }
    }

    private boolean readString(boolean compare, String expected) throws InvalidDocument {
        int start = index + 1;
        tokenEnd(STRING);
        if (!compare) {
            return false;
        }
        // Only Unicode escapes can encode an ASCII letter in one of the expected words.
        int letter = 0;
        for (int i = start; i < index - 1; i++) {
            char character = body.charAt(i);
            if (character == '\\') {
                if (body.charAt(++i) != 'u') {
                    return false;
                }
                character = (char) Integer.parseInt(body, i + 1, i + 5, 16);
                i += 4;
            }
            if (letter == expected.length() || character != expected.charAt(letter++)) {
                return false;
            }
        }
        return letter == expected.length();
    }

    private void tokenEnd(Pattern pattern) throws InvalidDocument {
        var token = pattern.matcher(body).region(index, body.length());
        if (!token.lookingAt()) {
            throw new InvalidDocument();
        }
        index = token.end();
    }

    private void literal(String literal) throws InvalidDocument {
        if (!body.startsWith(literal, index)) {
            throw new InvalidDocument();
        }
        index += literal.length();
    }

    private void space() {
        while (next() == ' ' || next() == '\t' || next() == '\r' || next() == '\n') {
            index++;
        }
    }

    private char next() {
        return index < body.length() ? body.charAt(index) : '\0';
    }

    private boolean consume(char expected) {
        if (next() == expected) {
            index++;
            return true;
        }
        return false;
    }

    private void expect(char expected) throws InvalidDocument {
        if (!consume(expected)) {
            throw new InvalidDocument();
        }
    }

    private static final class InvalidDocument extends Exception {}
}
