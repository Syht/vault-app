import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-contributor-input',
  template: `
    <div class="contributors">
      @for (name of names(); track $index) {
        <span class="chip"
          >{{ name }}
          <button
            type="button"
            class="icon-button"
            [disabled]="disabled()"
            [attr.aria-label]="removeLabel() + ' ' + name"
            (click)="remove($index, entry)"
          >
            ×
          </button></span
        >
      }
      <div class="entry">
        <input
          #entry
          [id]="inputId()"
          [value]="draft()"
          [disabled]="disabled()"
          [attr.aria-invalid]="invalid() ? true : null"
          [attr.aria-describedby]="invalid() ? inputId() + '-error' : null"
          (input)="draftChange.emit($any($event.target).value)"
          (keydown.enter)="$event.preventDefault(); add(entry)"
        />
        <button
          type="button"
          class="secondary"
          [disabled]="disabled() || !draft().trim()"
          (click)="add(entry)"
        >
          {{ addLabel() }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .contributors {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      min-width: 0;
      border-radius: var(--radius);
      padding-inline-start: 0.6rem;
      background: var(--active-surface);
      color: var(--accent);
      overflow-wrap: anywhere;
      font-size: 0.85rem;
    }
    .chip button {
      font-size: 1rem;
    }
    .entry {
      display: flex;
      gap: 0.4rem;
      width: 100%;
      margin-block-start: 0.28rem;
    }
    .entry input {
      flex: 1;
      min-width: 0;
      min-height: 2.75rem;
      padding-inline: 0.65rem;
      border: 1px solid var(--border);
      border-radius: 0.48rem;
      background: var(--background);
      color: var(--text);
    }
    .entry button {
      border: 1px solid var(--border);
      padding-inline: 0.55rem;
    }
  `,
})
export class ContributorInput {
  readonly value = input('');
  readonly inputId = input.required<string>();
  readonly disabled = input(false);
  readonly invalid = input(false);
  readonly addLabel = input.required<string>();
  readonly removeLabel = input.required<string>();
  readonly valueChange = output<string>();
  readonly draft = input('');
  readonly draftChange = output<string>();
  protected names(): string[] {
    return this.value() ? this.value().split('\n') : [];
  }
  protected add(entry: HTMLInputElement): void {
    const name = this.draft().trim();
    if (!name || this.disabled()) return;
    this.draftChange.emit('');
    this.valueChange.emit([...this.names(), name].join('\n'));
    entry.focus();
  }
  protected remove(index: number, entry: HTMLInputElement): void {
    this.valueChange.emit(
      this.names()
        .filter((_, i) => i !== index)
        .join('\n'),
    );
    entry.focus();
  }
}
