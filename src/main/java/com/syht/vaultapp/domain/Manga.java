package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.Demographic;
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
@DiscriminatorValue("MANGA")
@Table(name = "manga")
@PrimaryKeyJoinColumn(name = "media_id")
public class Manga extends Media {

    public Manga() {
        super(MediaType.MANGA);
    }

    private String mangaka;

    private String illustrator;

    private Integer chaptersCount;

    private Integer volumeCount;

    @Enumerated(EnumType.STRING)
    private Demographic demographic;
}
