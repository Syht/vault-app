package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.MediaType;
import jakarta.persistence.DiscriminatorValue;
import jakarta.persistence.Entity;
import jakarta.persistence.PrimaryKeyJoinColumn;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import lombok.Getter;
import lombok.Setter;
import lombok.ToString;

@Getter
@Setter
@ToString(callSuper = true, onlyExplicitlyIncluded = true)
@Entity
@DiscriminatorValue("FILM")
@Table(name = "film")
@PrimaryKeyJoinColumn(name = "media_id")
public class Film extends Media {

    public Film() {
        super(MediaType.FILM);
    }

    private String director;

    private Integer duration;

    private BigDecimal boxOffice;

    private BigDecimal budget;

    private String saga;
}
