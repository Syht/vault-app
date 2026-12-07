package com.syht.vaultapp.service;

import com.syht.vaultapp.repository.LibraryEntryRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CatalogRatingService {

    private final LibraryEntryRepository libraryEntryRepository;

    public Optional<BigDecimal> findOverallRating(Long mediaId) {
        return libraryEntryRepository.findAveragePersonalRatingByMediaId(mediaId).map(CatalogRatingService::roundAverage);
    }

    static BigDecimal roundAverage(BigDecimal average) {
        return average == null ? null : average.setScale(2, RoundingMode.HALF_UP);
    }
}
