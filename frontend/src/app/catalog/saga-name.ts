// Rust str::trim and split_whitespace use Unicode White_Space, unlike JS trim and \s.
export function trimSagaName(name: string): string {
  return name.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
}

export function normalizedSagaName(name: string): string {
  return trimSagaName(name)
    .replace(/\p{White_Space}+/gu, ' ')
    .toLowerCase()
    .normalize('NFC');
}
