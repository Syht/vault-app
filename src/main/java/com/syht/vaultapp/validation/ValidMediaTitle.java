package com.syht.vaultapp.validation;

import com.syht.vaultapp.shared.TitleNormalizer;
import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Target({ ElementType.FIELD, ElementType.PARAMETER, ElementType.ANNOTATION_TYPE })
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = ValidMediaTitle.Validator.class)
public @interface ValidMediaTitle {
    String message() default "Title must contain a non-whitespace character";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<ValidMediaTitle, String> {

        @Override
        public boolean isValid(String value, ConstraintValidatorContext context) {
            String normalized = TitleNormalizer.normalize(value);
            return normalized != null && !normalized.isEmpty();
        }
    }
}
