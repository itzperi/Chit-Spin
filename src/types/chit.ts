export type DrawRoundType = 'prize' | 'consolation_non_comers' | 'consolation_present';

export type BubbleFilterType = 'all' | 'paid' | 'not_paid' | 'present' | 'not_present';

export interface ChitMember {
  id: string;
  chitNo: string;
  name: string;
  paid: boolean;
  present: boolean;
  rawStatus: string;
  amount?: string;
  phone?: string;
  excludedManually?: boolean;
}

export interface DrawWinner {
  id: string;
  chitNo: string;
  name: string;
  paid: boolean;
  present: boolean;
  prizeCategory: DrawRoundType;
  prizeCategoryLabel: string;
  roundResult: string;
  monthKey: string;
  monthLabel: string;
  amount?: string;
  powerPercent: number;
  peakRpm: number;
  timestamp: string;
  roundNumber: number;
}

export interface RoundTargets {
  prize: number;
  consolation_non_comers: number;
  consolation_present: number;
  presentWheelLimit: number;
}

export interface MonthlyLotData {
  monthKey: string;
  members: ChitMember[];
  winners: DrawWinner[];
  roundTargets: RoundTargets;
  sourceFileName: string;
}

export interface ChitConfig {
  companyTitle: string;
  chitGroupName: string;
  soundEnabled: boolean;
}

export interface ColumnMapping {
  chitNoColIndex: number;
  nameColIndex: number;
  statusColIndex: number;
  presentColIndex: number; // -1 if none
}

export interface ExcelPreviewRow {
  rowNumber: number;
  chitNo: string;
  name: string;
  rawStatus: string;
  paid: boolean;
  present: boolean;
  isDuplicateNo: boolean;
  isBlankName: boolean;
  isInvalidStatus: boolean;
  hasIssue: boolean;
}

export interface ParsedExcelSheet {
  fileName: string;
  sheetName: string;
  headers: { index: number; letter: string; label: string }[];
  rawRows: unknown[][];
  detectedMapping: ColumnMapping;
}
