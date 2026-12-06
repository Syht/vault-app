package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.AdaptedFrom;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.PrimaryKeyJoinColumn;
import jakarta.persistence.Table;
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
@Table(name = "anime")
@PrimaryKeyJoinColumn(name = "media_id")
public class Anime extends Media {

    private String studio;

    private Integer episodesCount;

    @Enumerated(EnumType.STRING)
    private AdaptedFrom adaptedFrom;
}
