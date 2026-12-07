package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.EpisodeFormat;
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
@DiscriminatorValue("SERIES")
@Table(name = "series")
@PrimaryKeyJoinColumn(name = "media_id")
public class Series extends Media {

    public Series() {
        super(MediaType.SERIES);
    }

    private Integer seasonsCount;

    private Integer episodesCount;

    private String showrunner;

    private String network;

    @Enumerated(EnumType.STRING)
    private EpisodeFormat episodeFormat;
}
