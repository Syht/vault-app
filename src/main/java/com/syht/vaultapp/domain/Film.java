package com.syht.vaultapp.domain;

import jakarta.persistence.Entity;
import jakarta.persistence.PrimaryKeyJoinColumn;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;

@Getter
@Setter
@ToString(callSuper = true, onlyExplicitlyIncluded = true)
@NoArgsConstructor
@EqualsAndHashCode(callSuper = true)
@Entity
@Table(name = "film")
@PrimaryKeyJoinColumn(name = "media_id")
public class Film extends Media {

    private String director;

    private Integer duration;

    private BigDecimal boxOffice;

    private BigDecimal budget;

    private String saga;
}
