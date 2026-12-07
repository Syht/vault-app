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
@DiscriminatorValue("BOOK")
@Table(name = "book")
@PrimaryKeyJoinColumn(name = "media_id")
public class Book extends Media {

    public Book() {
        super(MediaType.BOOK);
    }

    private String author;

    private String edition;

    private Integer pageCount;
}
