export interface PriceRefreshResult {
  /** Kiek kainų ir kursų pasikeitė. */
  updated: number;
  /** Vartotojui skirti paaiškinimai, ko gauti nepavyko. */
  problems: string[];
}
