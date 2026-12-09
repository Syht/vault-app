package com.syht.vaultapp.web.rest;

import com.syht.vaultapp.service.CoverImageProcessor;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Type;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.RequestBodyAdviceAdapter;

@ControllerAdvice(assignableTypes = LibraryResource.class)
class PersonalCoverRequestAdvice extends RequestBodyAdviceAdapter {

    @Override
    public boolean supports(MethodParameter parameter, Type targetType, Class<? extends HttpMessageConverter<?>> converterType) {
        return parameter.getMethod() != null && "replacePersonalCover".equals(parameter.getMethod().getName());
    }

    @Override
    public HttpInputMessage beforeBodyRead(
        HttpInputMessage message,
        MethodParameter parameter,
        Type targetType,
        Class<? extends HttpMessageConverter<?>> converterType
    ) throws IOException {
        if (message.getHeaders().getContentLength() > CoverImageProcessor.MAX_INPUT_BYTES) {
            throw new HttpMessageNotReadableException("The personal cover must be at most 10 MiB", message);
        }
        // Keep the same limit for requests without a Content-Length, before buffering the image.
        InputStream limited = new FilterInputStream(message.getBody()) {
            private int remaining = CoverImageProcessor.MAX_INPUT_BYTES;

            @Override
            public int read() throws IOException {
                int value = super.read();
                if (value >= 0) {
                    count(1);
                }
                return value;
            }

            @Override
            public int read(byte[] bytes, int offset, int length) throws IOException {
                int count = super.read(bytes, offset, Math.min(length, remaining + 1));
                if (count > 0) {
                    count(count);
                }
                return count;
            }

            private void count(int count) {
                remaining -= count;
                if (remaining < 0) {
                    throw new HttpMessageNotReadableException("The personal cover must be at most 10 MiB", message);
                }
            }
        };
        return new HttpInputMessage() {
            @Override
            public InputStream getBody() {
                return limited;
            }

            @Override
            public HttpHeaders getHeaders() {
                return message.getHeaders();
            }
        };
    }
}
