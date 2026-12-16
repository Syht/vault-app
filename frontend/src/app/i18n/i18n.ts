import { DOCUMENT } from '@angular/common';
import { computed, inject, Injectable, signal } from '@angular/core';
import type { MessageArguments } from './message-types';
import { type EnglishMessage, type MessageKey, messages, renderMessage } from './messages';

export type Language = 'en' | 'fr';

const LANGUAGE_STORAGE_KEY = 'vault.language';

@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;
  private readonly selectedLanguage = signal(this.restoreLanguage());
  private readonly pluralRules = computed(() => new Intl.PluralRules(this.selectedLanguage()));
  private readonly numberFormat = computed(() => new Intl.NumberFormat(this.selectedLanguage()));
  readonly language = this.selectedLanguage.asReadonly();

  constructor() {
    this.document.documentElement.lang = this.language();
  }

  setLanguage(language: Language): void {
    this.selectedLanguage.set(language);
    this.document.documentElement.lang = language;
    try {
      this.window?.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // The selected language remains active for the session.
    }
  }

  t<Key extends MessageKey>(key: Key, ...args: MessageArguments<EnglishMessage<Key>>): string {
    return renderMessage(
      messages[this.language()][key],
      args[0],
      this.pluralRules(),
      this.numberFormat(),
    );
  }

  private restoreLanguage(): Language {
    try {
      const saved = this.window?.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved === 'en' || saved === 'fr') return saved;
    } catch {
      // System language remains available without storage.
    }
    return this.window?.navigator.language.toLowerCase().split('-')[0] === 'fr' ? 'fr' : 'en';
  }
}
