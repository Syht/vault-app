package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.api.model.MediaType;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.util.UriUtils;

final class CatalogResponses {

    private CatalogResponses() {}

    static void validatePageOffset(int page, int size) {
        if ((long) page * size > Integer.MAX_VALUE) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Page offset is out of range");
        }
    }

    static MediaType parseMediaType(String mediaType) {
        if (mediaType == null) {
            return null;
        }
        try {
            return MediaType.fromValue(mediaType);
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid media type");
        }
    }

    static <T> ResponseEntity<List<T>> page(Page<T> page) {
        ResponseEntity.BodyBuilder response = ResponseEntity.ok().header("X-Total-Count", Long.toString(page.getTotalElements()));
        if (page.getTotalPages() > 0) {
            response.header(HttpHeaders.LINK, paginationLinks(page));
        }
        return response.body(page.getContent());
    }

    private static String paginationLinks(Page<?> page) {
        UriComponentsBuilder request = ServletUriComponentsBuilder.fromCurrentRequestUri();
        var attributes = (ServletRequestAttributes) RequestContextHolder.currentRequestAttributes();
        attributes
            .getRequest()
            .getParameterMap()
            .forEach((name, values) -> {
                if (!name.equals("page") && !name.equals("size")) {
                    for (String value : values) {
                        request.queryParam(UriUtils.encode(name, StandardCharsets.UTF_8), UriUtils.encode(value, StandardCharsets.UTF_8));
                    }
                }
            });
        List<String> links = new ArrayList<>(4);
        int size = page.getSize();
        if (page.getNumber() < page.getTotalPages() - 1) {
            links.add(pageLink(request, page.getNumber() + 1, size, "next"));
        }
        if (page.hasPrevious()) {
            links.add(pageLink(request, page.getNumber() - 1, size, "prev"));
        }
        links.add(pageLink(request, page.getTotalPages() - 1, size, "last"));
        links.add(pageLink(request, 0, size, "first"));
        return String.join(", ", links);
    }

    private static String pageLink(UriComponentsBuilder request, int page, int size, String relation) {
        String uri = request.cloneBuilder().replaceQueryParam("page", page).replaceQueryParam("size", size).build(true).toUriString();
        return "<" + uri.replace(",", "%2C").replace(";", "%3B") + ">; rel=\"" + relation + "\"";
    }
}
