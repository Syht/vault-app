package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.Demographic;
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
@Table(name = "manga")
@PrimaryKeyJoinColumn(name = "media_id")
public class Manga extends Media {

    private String mangaka;

    private String illustrator;

    private Integer chaptersCount;

    private Integer volumeCount;

    @Enumerated(EnumType.STRING)
    private Demographic demographic;
}
