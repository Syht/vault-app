package com.syht.vaultapp.domain;

import com.syht.vaultapp.api.model.MediaType;
import jakarta.persistence.DiscriminatorValue;
import jakarta.persistence.Entity;
import jakarta.persistence.PrimaryKeyJoinColumn;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import lombok.ToString;

@Getter
@Setter
@ToString(callSuper = true, onlyExplicitlyIncluded = true)
@Entity
@DiscriminatorValue("COMICS")
@Table(name = "comics")
@PrimaryKeyJoinColumn(name = "media_id")
public class Comics extends Media {

    public Comics() {
        super(MediaType.COMICS);
    }

    private String scenarist;

    private Integer volumeCount;

    private String illustrator;

    private String colorist;

    private String publisher;
}
