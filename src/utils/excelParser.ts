import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ChitMember,
  ColumnMapping,
  DrawWinner,
  ExcelPreviewRow,
  ParsedExcelSheet,
  RoundTargets,
} from '../types/chit';

const PAID_EXACT_VALUES = new Set([
  'paid',
  'yes',
  'y',
  'true',
  '1',
  'completed',
  'done',
  'received',
  'cleared',
  'ok',
  'p',
  'settled',
  'verified',
  '✓',
  '✔',
]);

const UNPAID_EXACT_VALUES = new Set([
  'unpaid',
  'un paid',
  'not paid',
  'notpaid',
  'un-paid',
  'not done',
  'not received',
  'not cleared',
  'no',
  'n',
  'false',
  '0',
  '-',
  'nil',
  'none',
  'pending',
  'due',
  'overdue',
  'np',
  'x',
  'unsettled',
]);

const PRESENT_EXACT_VALUES = new Set([
  'present',
  'yes',
  'y',
  'true',
  '1',
  'p',
  'here',
  'attended',
  'comer',
]);

export function indexToColLetter(idx: number): string {
  let n = idx;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

export function evaluatePaidStatusStrict(rawVal: unknown): {
  paid: boolean;
  rawStatus: string;
  isInvalidStatus: boolean;
} {
  const rawString = String(rawVal ?? '').trim();
  const normalized = rawString.toLowerCase().replace(/\s+/g, ' ');

  if (!normalized) {
    return { paid: false, rawStatus: '(Blank)', isInvalidStatus: true };
  }
  if (UNPAID_EXACT_VALUES.has(normalized)) {
    return { paid: false, rawStatus: rawString, isInvalidStatus: false };
  }
  if (PAID_EXACT_VALUES.has(normalized)) {
    return { paid: true, rawStatus: rawString, isInvalidStatus: false };
  }
  if (
    normalized.includes('unpaid') ||
    normalized.includes('not paid') ||
    normalized.includes('pending') ||
    normalized.includes('overdue') ||
    normalized.includes('due')
  ) {
    return { paid: false, rawStatus: rawString, isInvalidStatus: false };
  }
  if (
    normalized.includes('paid') ||
    normalized.includes('received') ||
    normalized.includes('cleared') ||
    normalized.includes('settled')
  ) {
    return { paid: true, rawStatus: rawString, isInvalidStatus: false };
  }

  return { paid: false, rawStatus: rawString, isInvalidStatus: true };
}

export function evaluatePresentStatus(rawVal: unknown): boolean {
  const normalized = String(rawVal ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return false;
  if (normalized.includes('not present') || normalized.includes('absent') || normalized.includes('non-comer')) {
    return false;
  }
  if (PRESENT_EXACT_VALUES.has(normalized) || normalized.includes('present')) {
    return true;
  }
  return false;
}

export async function parseExcelFile(file: File): Promise<ParsedExcelSheet> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('The uploaded workbook has no readable sheets.');
  }

  const worksheet = workbook.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: '' });

  if (rawMatrix.length === 0) {
    throw new Error('The uploaded sheet is empty.');
  }

  // Detect header row within first 5 rows
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(rawMatrix.length, 5); i++) {
    const row = rawMatrix[i] || [];
    const nonEmpty = row.filter((c) => String(c ?? '').trim() !== '').length;
    if (nonEmpty >= 2) {
      headerRowIndex = i;
      break;
    }
  }

  const headerRow = rawMatrix[headerRowIndex] || [];
  let maxCols = headerRow.length;
  for (let r = headerRowIndex + 1; r < Math.min(rawMatrix.length, headerRowIndex + 50); r++) {
    if ((rawMatrix[r] || []).length > maxCols) {
      maxCols = (rawMatrix[r] || []).length;
    }
  }
  maxCols = Math.max(maxCols, 17); // Ensure at least Col A..Q are selectable

  const headers = Array.from({ length: maxCols }, (_, idx) => {
    const letter = indexToColLetter(idx);
    const label = String(headerRow[idx] ?? '').trim() || `Column ${letter}`;
    return { index: idx, letter, label };
  });

  const dataRows = rawMatrix
    .slice(headerRowIndex + 1)
    .filter((row) => (row || []).some((cell) => String(cell ?? '').trim() !== ''));

  if (dataRows.length === 0) {
    throw new Error('No member rows found below the header row.');
  }

  // Strictly default to Column A (0 = RD/Chit No), Column C (2 = Member Name), Column Q (16 = Paid/Not Paid)
  // If sheet has fewer than 17 columns, fall back to a detected status header so smaller sheets also work.
  const hasColQ = dataRows.some((r) => String(r[16] ?? '').trim() !== '') || String(headerRow[16] ?? '').trim() !== '';
  let statusColIndex = 16; // Col Q
  if (!hasColQ) {
    const found = headers.find((h) =>
      /paid|status|payment/i.test(h.label)
    );
    if (found) statusColIndex = found.index;
  }

  const presentColHeader = headers.find((h) =>
    /present|attend|comer/i.test(h.label)
  );

  return {
    fileName: file.name,
    sheetName,
    headers,
    rawRows: dataRows,
    detectedMapping: {
      chitNoColIndex: 0, // Column A
      nameColIndex: headers.length > 2 ? 2 : Math.min(1, headers.length - 1), // Column C
      statusColIndex, // Column Q
      presentColIndex: presentColHeader ? presentColHeader.index : -1,
    },
  };
}

export function validateExcelRows(
  rawRows: unknown[][],
  mapping: ColumnMapping
): {
  previewRows: ExcelPreviewRow[];
  duplicateCount: number;
  blankNameCount: number;
  invalidStatusCount: number;
  paidCount: number;
  unpaidCount: number;
} {
  const numberCounts = new Map<string, number>();

  rawRows.forEach((row) => {
    const no = String(row[mapping.chitNoColIndex] ?? '').trim();
    if (no) {
      const key = no.toLowerCase();
      numberCounts.set(key, (numberCounts.get(key) || 0) + 1);
    }
  });

  let duplicateCount = 0;
  let blankNameCount = 0;
  let invalidStatusCount = 0;
  let paidCount = 0;
  let unpaidCount = 0;

  const previewRows: ExcelPreviewRow[] = rawRows.map((row, idx) => {
    const chitNo = String(row[mapping.chitNoColIndex] ?? '').trim();
    const name = String(row[mapping.nameColIndex] ?? '').trim();
    const statusEval = evaluatePaidStatusStrict(row[mapping.statusColIndex]);
    const present =
      mapping.presentColIndex >= 0
        ? evaluatePresentStatus(row[mapping.presentColIndex])
        : false;

    const isDuplicateNo = chitNo ? (numberCounts.get(chitNo.toLowerCase()) || 0) > 1 : true;
    const isBlankName = name.length === 0;
    const isInvalidStatus = statusEval.isInvalidStatus;
    const hasIssue = isDuplicateNo || isBlankName || isInvalidStatus;

    if (isDuplicateNo) duplicateCount++;
    if (isBlankName) blankNameCount++;
    if (isInvalidStatus) invalidStatusCount++;
    if (statusEval.paid) paidCount++;
    else unpaidCount++;

    return {
      rowNumber: idx + 1,
      chitNo: chitNo || `ROW-${idx + 1}`,
      name,
      rawStatus: statusEval.rawStatus,
      paid: statusEval.paid,
      present,
      isDuplicateNo,
      isBlankName,
      isInvalidStatus,
      hasIssue,
    };
  });

  return {
    previewRows,
    duplicateCount,
    blankNameCount,
    invalidStatusCount,
    paidCount,
    unpaidCount,
  };
}

export function previewRowsToMembers(previewRows: ExcelPreviewRow[]): ChitMember[] {
  return previewRows.map((row, idx) => ({
    id: `imp-${row.chitNo}-${idx}-${Date.now().toString(36)}`,
    chitNo: row.chitNo,
    name: row.name || `Member ${row.chitNo}`,
    paid: row.paid,
    present: row.present,
    rawStatus: row.rawStatus,
    excludedManually: false,
  }));
}

export function downloadSampleExcel() {
  const names = [
    'Arun Kumar', 'Priya Nair', 'Karthik Rajan', 'Meenakshi S', 'Vijay Anand',
    'Deepa Lakshmi', 'Suresh Babu', 'Kavitha Devi', 'Ramesh Iyer', 'Anitha Menon',
    'Prakash Rao', 'Nandini K', 'Ganesh Murthy', 'Swathi Varma', 'Harish Krishnan',
    'Revathi Mohan', 'Bala Subramanian', 'Divya Bharathi', 'Manoj Kumar', 'Shalini Patel',
  ];

  // Build explicit 18-column A..R matrix so Col A = RD/Chit No, Col C = Member Name, Col Q = Paid/Not Paid
  const header = [
    'RD / Chit No', // A (0)
    'Group',        // B (1)
    'Member Name',  // C (2)
    'Plan',         // D (3)
    'Slot 5', 'Slot 6', 'Slot 7', 'Slot 8', 'Slot 9', 'Slot 10',
    'Slot 11', 'Slot 12', 'Slot 13', 'Slot 14', 'Slot 15', 'Slot 16',
    'Paid / Not Paid', // Q (16)
    'Attendance',      // R (17)
  ];

  const rows: string[][] = [header];
  for (let i = 1; i <= 1400; i++) {
    const isUnpaid = i % 7 === 0 || i % 23 === 0;
    const paidText = isUnpaid ? (i % 14 === 0 ? 'Pending' : 'Not Paid') : 'Paid';
    const isPresent = !isUnpaid && i % 17 === 0;
    rows.push([
      String(i),
      'Group A',
      names[(i - 1) % names.length],
      '₹10,000',
      '', '', '', '', '', '', '', '', '', '', '', '',
      paidText,
      isPresent ? 'Present' : 'Not Present',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Chit Members');
  XLSX.writeFile(wb, 'finance_1400_members_A_C_Q.xlsx');
}

export function getRoundSummaryCounts(winners: DrawWinner[], targets: RoundTargets) {
  const prizeCount = winners.filter((w) => w.prizeCategory === 'prize').length;
  const nonComerCount = winners.filter((w) => w.prizeCategory === 'consolation_non_comers').length;
  const presentCount = winners.filter((w) => w.prizeCategory === 'consolation_present').length;
  const totalCount = winners.length;

  return {
    prizeCount,
    nonComerCount,
    presentCount,
    totalCount,
    targets,
  };
}

export function exportMonthlyReportExcel(
  winners: DrawWinner[],
  monthLabel: string,
  targets: RoundTargets
) {
  const counts = getRoundSummaryCounts(winners, targets);
  const reportRows = winners.map((w) => ({
    'Month / Lot Date': w.monthLabel,
    'Member Number': w.chitNo,
    'Member Name': w.name,
    'Paid Status': w.paid ? 'Paid' : 'Not Paid',
    'Present / Non-Present Status': w.present ? 'Present' : 'Not Present',
    'Prize Category': w.prizeCategoryLabel,
    'Round Result': w.roundResult,
    'Drawn At': new Date(w.timestamp).toLocaleString(),
  }));

  const summaryRows = [
    { Metric: 'Month / Lot Date', Count: monthLabel },
    { Metric: 'Prize winners', Count: counts.prizeCount },
    { Metric: 'Consolation — non-comers', Count: counts.nonComerCount },
    { Metric: 'Consolation — present members', Count: counts.presentCount },
    { Metric: 'Total winners', Count: counts.totalCount },
  ];

  const wb = XLSX.utils.book_new();
  const wsWinners = XLSX.utils.json_to_sheet(reportRows);
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsWinners, 'Monthly Winners Report');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  const safeMonth = monthLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  XLSX.writeFile(wb, `finance_winners_${safeMonth}.xlsx`);
}

export function exportMonthlyReportCsv(winners: DrawWinner[], monthLabel: string) {
  const headers = [
    'Month / Lot Date',
    'Member Number',
    'Member Name',
    'Paid Status',
    'Present / Non-Present Status',
    'Prize Category',
    'Round Result',
    'Drawn At',
  ];

  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const lines = [
    headers.map(escapeCsv).join(','),
    ...winners.map((w) =>
      [
        w.monthLabel,
        w.chitNo,
        w.name,
        w.paid ? 'Paid' : 'Not Paid',
        w.present ? 'Present' : 'Not Present',
        w.prizeCategoryLabel,
        w.roundResult,
        new Date(w.timestamp).toLocaleString(),
      ]
        .map((v) => escapeCsv(String(v)))
        .join(',')
    ),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeMonth = monthLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  a.href = url;
  a.download = `finance_winners_${safeMonth}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportMonthlyReportPdf(
  winners: DrawWinner[],
  monthLabel: string,
  targets: RoundTargets
) {
  const counts = getRoundSummaryCounts(winners, targets);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(18);
  doc.setTextColor(6, 78, 59);
  doc.text('Chakkaravarthy · Maharaaja · Prince Finance — Monthly Winners Report', 40, 44);

  doc.setFontSize(11);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Lot Month: ${monthLabel}   |   Prize winners: ${counts.prizeCount}   |   Consolation — non-comers: ${counts.nonComerCount}   |   Consolation — present members: ${counts.presentCount}   |   Total winners: ${counts.totalCount}`,
    40,
    66
  );

  autoTable(doc, {
    startY: 84,
    head: [
      [
        'Month / Lot Date',
        'Member No',
        'Member Name',
        'Paid Status',
        'Attendance',
        'Prize Category',
        'Round Result',
      ],
    ],
    body: winners.map((w) => [
      w.monthLabel,
      w.chitNo,
      w.name,
      w.paid ? 'Paid' : 'Not Paid',
      w.present ? 'Present' : 'Not Present',
      w.prizeCategoryLabel,
      w.roundResult,
    ]),
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [6, 78, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const safeMonth = monthLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  doc.save(`finance_winners_${safeMonth}.pdf`);
}
