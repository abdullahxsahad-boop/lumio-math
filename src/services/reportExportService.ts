import ExcelJS from 'exceljs';
import { sanitizeExcelCell } from './excelBackupService';

export async function exportReportToExcel(params: {
  title: string;
  filename: string;
  headers: string[];
  rows: Array<Array<string | number | boolean>>;
}): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(params.title.slice(0, 31));

  sheet.addRow(params.headers);
  sheet.getRow(1).font = { bold: true };

  for (const row of params.rows) {
    sheet.addRow(row.map((cell) => sanitizeExcelCell(cell)));
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename;
  a.click();
  URL.revokeObjectURL(url);
}
