package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.AdaptedFrom;
import com.syht.vaultapp.api.model.MediaType;
import jakarta.persistence.DiscriminatorValue;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.PrimaryKeyJoinColumn;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import lombok.ToString;

@Getter
@Setter
@ToString(callSuper = true, onlyExplicitlyIncluded = true)
@Entity
@DiscriminatorValue("ANIME")
@Table(name = "anime")
@PrimaryKeyJoinColumn(name = "media_id")
public class Anime extends Media {

    public Anime() {
        super(MediaType.ANIME);
    }

    private String studio;

    private Integer episodesCount;

    @Enumerated(EnumType.STRING)
    private AdaptedFrom adaptedFrom;
}
