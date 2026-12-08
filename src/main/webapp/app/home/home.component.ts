import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faCircleCheck, faClock, faCompass, faPlus, faSwatchbook } from '@fortawesome/free-solid-svg-icons';
import { Subject, catchError, combineLatest, forkJoin, map, of, startWith, switchMap } from 'rxjs';

import { MediaCardComponent } from 'app/catalog/media-card.component';
import { MEDIA_TYPES } from 'app/config/media-types';
import { AccountService } from 'app/core/auth/account.service';
import { LibraryEntry, LibrarySummary } from 'app/library/library.model';
import { LibraryService } from 'app/library/library.service';

type DashboardState =
  | { status: 'idle' | 'loading' | 'error' }
  | { status: 'ready'; summary: LibrarySummary; entries: readonly LibraryEntry[] };

const IN_PROGRESS_QUERY = { title: '', mediaType: null, progressState: 'IN_PROGRESS', page: 0, size: 3 } as const;

@Component({
  standalone: true,
  selector: 'jhi-home',
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
  imports: [DecimalPipe, FontAwesomeModule, MediaCardComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class HomeComponent {
  protected readonly account;
  protected readonly collectionIcon = faSwatchbook;
  protected readonly inProgressIcon = faClock;
  protected readonly finishedIcon = faCircleCheck;
  protected readonly addIcon = faPlus;
  protected readonly catalogIcon = faCompass;
  protected readonly inProgressFilter = { progressState: 'IN_PROGRESS' };
  protected readonly finishedFilter = { progressState: 'FINISHED' };
  protected readonly journeyQuery = { from: 'library', progressState: 'IN_PROGRESS' };

  protected readonly dashboard;
  protected readonly distribution = computed(() => {
    const state = this.dashboard();
    if (state.status !== 'ready') {
      return [];
    }

    const types = MEDIA_TYPES.map(type => ({ ...type, count: state.summary.byMediaType[type.value] })).sort(
      (first, second) => second.count - first.count,
    );
    const maximum = types[0].count;
    return types.map(type => ({ ...type, width: maximum > 0 ? (type.count / maximum) * 100 : 0 }));
  });

  private readonly refresh = new Subject<void>();

  constructor() {
    const accounts = inject(AccountService);
    const library = inject(LibraryService);
    this.account = accounts.trackCurrentAccount();
    this.dashboard = toSignal(
      combineLatest([accounts.getAuthenticationState(), this.refresh.pipe(startWith(undefined))]).pipe(
        switchMap(([account]) =>
          account
            ? library.afterPendingMutations().pipe(
                switchMap(() => forkJoin({ summary: library.summary(), journey: library.list(IN_PROGRESS_QUERY) })),
                map(({ summary, journey }): DashboardState => ({ status: 'ready', summary, entries: journey.entries })),
                startWith<DashboardState>({ status: 'loading' }),
                catchError(() => of<DashboardState>({ status: 'error' })),
              )
            : of<DashboardState>({ status: 'idle' }),
        ),
      ),
      { initialValue: { status: 'idle' } as DashboardState },
    );
  }

  protected retry(): void {
    this.refresh.next();
  }
}
