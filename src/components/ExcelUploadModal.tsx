import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type { ChitMember, ColumnMapping, ParsedExcelSheet } from '../types/chit';
import {
  downloadSampleExcel,
  parseExcelFile,
  previewRowsToMembers,
  validateExcelRows,
} from '../utils/excelParser';

interface ExcelUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportMembers: (members: ChitMember[], fileName: string) => void;
}

export const ExcelUploadModal: React.FC<ExcelUploadModalProps> = ({
  isOpen,
  onClose,
  onImportMembers,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedSheet, setParsedSheet] = useState<ParsedExcelSheet | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({
    chitNoColIndex: 0,
    nameColIndex: 2,
    statusColIndex: 16,
    presentColIndex: -1,
  });
  const [showIssuesOnly, setShowIssuesOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const validation = useMemo(() => {
    if (!parsedSheet) return null;
    return validateExcelRows(parsedSheet.rawRows, mapping);
  }, [parsedSheet, mapping]);

  const displayedPreviewRows = useMemo(() => {
    if (!validation) return [];
    const list = showIssuesOnly
      ? validation.previewRows.filter((r) => r.hasIssue)
      : validation.previewRows;
    return list.slice(0, 60);
  }, [validation, showIssuesOnly]);

  if (!isOpen) return null;

  const handleFile = async (file: File) => {
    setError(null);
    try {
      const sheet = await parseExcelFile(file);
      setParsedSheet(sheet);
      setMapping(sheet.detectedMapping);
      setShowIssuesOnly(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read this Excel file.');
    }
  };

  const handleConfirmUpload = () => {
    if (!parsedSheet || !validation || validation.previewRows.length === 0) return;
    const members = previewRowsToMembers(validation.previewRows);
    onImportMembers(members, parsedSheet.fileName);
    setParsedSheet(null);
    onClose();
  };

  const totalIssues = validation
    ? validation.duplicateCount + validation.blankNameCount + validation.invalidStatusCount
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-upload-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
            <div>
              <h2 id="excel-upload-title" className="font-display text-lg font-bold text-slate-900">
                Upload Chit Excel Sheet (Columns A, C, Q)
              </h2>
              <p className="text-xs text-slate-500">
                Col A: RD / Chit No · Col C: Member Name · Col Q: Paid / Not Paid
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Close Excel uploader"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFile(file);
            }}
            className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
              isDragging
                ? 'border-emerald-600 bg-emerald-50/60'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
            }`}
          >
            <Upload className="w-8 h-8 text-emerald-700 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-800">
              {parsedSheet
                ? `Loaded: ${parsedSheet.fileName} (${parsedSheet.rawRows.length} records)`
                : 'Drop your .xlsx, .xls, or .csv sheet here'}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Automatically maps Column A (RD/Chit No), Column C (Member Name), and Column Q (Paid or Not Paid).
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 mt-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                {parsedSheet ? 'Choose Another File' : 'Select Excel File'}
              </button>
              <button
                type="button"
                onClick={downloadSampleExcel}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download 1,400-Row Sample (A/C/Q)
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = '';
              }}
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {error}
            </div>
          )}

          {/* Column Mapping & Validation Preview */}
          {parsedSheet && validation && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    RD / Chit Number (Default Col A)
                  </label>
                  <select
                    value={mapping.chitNoColIndex}
                    onChange={(e) =>
                      setMapping({ ...mapping, chitNoColIndex: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                  >
                    {parsedSheet.headers.map((h) => (
                      <option key={h.index} value={h.index}>
                        Col {h.letter} — {h.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Member Name (Default Col C)
                  </label>
                  <select
                    value={mapping.nameColIndex}
                    onChange={(e) =>
                      setMapping({ ...mapping, nameColIndex: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                  >
                    {parsedSheet.headers.map((h) => (
                      <option key={h.index} value={h.index}>
                        Col {h.letter} — {h.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Paid / Not Paid (Default Col Q)
                  </label>
                  <select
                    value={mapping.statusColIndex}
                    onChange={(e) =>
                      setMapping({ ...mapping, statusColIndex: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                  >
                    {parsedSheet.headers.map((h) => (
                      <option key={h.index} value={h.index}>
                        Col {h.letter} — {h.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Attendance Column (Optional)
                  </label>
                  <select
                    value={mapping.presentColIndex}
                    onChange={(e) =>
                      setMapping({ ...mapping, presentColIndex: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                  >
                    <option value={-1}>(None — Mark Present Later)</option>
                    {parsedSheet.headers.map((h) => (
                      <option key={h.index} value={h.index}>
                        Col {h.letter} — {h.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Validation Diagnostics Summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                  <span className="font-semibold text-slate-900">
                    Total Rows: {validation.previewRows.length}
                  </span>
                  <span className="font-semibold text-emerald-700">
                    Paid: {validation.paidCount}
                  </span>
                  <span className="font-semibold text-slate-600">
                    Not Paid: {validation.unpaidCount}
                  </span>
                  <span className={validation.duplicateCount > 0 ? 'font-bold text-amber-700' : 'text-slate-500'}>
                    Duplicates: {validation.duplicateCount}
                  </span>
                  <span className={validation.blankNameCount > 0 ? 'font-bold text-amber-700' : 'text-slate-500'}>
                    Blank Names: {validation.blankNameCount}
                  </span>
                  <span className={validation.invalidStatusCount > 0 ? 'font-bold text-rose-700' : 'text-slate-500'}>
                    Invalid Paid/Unpaid: {validation.invalidStatusCount}
                  </span>
                </div>

                {totalIssues > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowIssuesOnly((v) => !v)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      showIssuesOnly
                        ? 'bg-amber-600 text-white'
                        : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                    }`}
                  >
                    {showIssuesOnly ? 'Show All Rows' : `Highlight Issues Only (${validation.previewRows.filter((r) => r.hasIssue).length})`}
                  </button>
                )}
              </div>

              {/* Validation Preview Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Row</th>
                        <th className="py-2.5 px-3 font-semibold">Col A (RD/Chit No)</th>
                        <th className="py-2.5 px-3 font-semibold">Col C (Member Name)</th>
                        <th className="py-2.5 px-3 font-semibold">Col Q (Paid / Not Paid)</th>
                        <th className="py-2.5 px-3 font-semibold">Validation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {displayedPreviewRows.map((r) => (
                        <tr
                          key={r.rowNumber}
                          className={
                            r.hasIssue
                              ? 'bg-amber-50/80'
                              : 'hover:bg-slate-50/60'
                          }
                        >
                          <td className="py-2 px-3 font-mono text-slate-400 tabular-nums">
                            {r.rowNumber}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-900 tabular-nums">
                            {r.chitNo}
                            {r.isDuplicateNo && (
                              <span className="ml-2 text-[11px] font-sans font-semibold text-amber-800">
                                (Duplicate)
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {r.isBlankName ? (
                              <span className="text-amber-800 font-semibold italic">
                                Blank Name
                              </span>
                            ) : (
                              <span className="text-slate-800">{r.name}</span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={
                                r.isInvalidStatus
                                  ? 'font-bold text-rose-700'
                                  : r.paid
                                  ? 'font-semibold text-emerald-700'
                                  : 'text-slate-600'
                              }
                            >
                              {r.rawStatus}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            {r.hasIssue ? (
                              <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                                {[
                                  r.isDuplicateNo ? 'Duplicate No' : '',
                                  r.isBlankName ? 'Blank Name' : '',
                                  r.isInvalidStatus ? 'Invalid Status' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {r.paid ? 'Valid · Paid' : 'Valid · Not Paid'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {validation.previewRows.length > displayedPreviewRows.length && (
                  <div className="px-3 py-2 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500 tabular-nums">
                    Previewing first {displayedPreviewRows.length} rows of {validation.previewRows.length} total rows. All {validation.previewRows.length} records will be allotted in background batches.
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!parsedSheet || !validation || validation.previewRows.length === 0}
            onClick={handleConfirmUpload}
            className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Load {validation ? validation.previewRows.length : 0} Rows to Admin (Review &amp; Save Next)
          </button>
        </div>
      </div>
    </div>
  );
};
