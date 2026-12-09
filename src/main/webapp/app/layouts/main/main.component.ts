import { Component, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { AccountService } from 'app/core/auth/account.service';
import { ThemeService } from 'app/core/theme/theme.service';

@Component({
  standalone: true,
  selector: 'jhi-main',
  templateUrl: './main.component.html',
  imports: [RouterOutlet],
  styleUrl: './main.component.scss',
})
export default class MainComponent implements OnInit {
  private readonly accountService = inject(AccountService);

  constructor() {
    inject(ThemeService);
  }

  ngOnInit(): void {
    // try to log in automatically
    this.accountService.identity().subscribe();
  }

  protected skipToMain(event: Event, mainContent: HTMLElement): void {
    event.preventDefault();
    mainContent.focus();
  }
}
