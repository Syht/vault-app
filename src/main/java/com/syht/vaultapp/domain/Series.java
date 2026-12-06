package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.EpisodeFormat;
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
@Table(name = "series")
@PrimaryKeyJoinColumn(name = "media_id")
public class Series extends Media {

    private Integer seasonsCount;

    private Integer episodesCount;

    private String showrunner;

    private String network;

    @Enumerated(EnumType.STRING)
    private EpisodeFormat episodeFormat;
}
