import ExcelJS from "npm:exceljs@4.4.0";

export const BACKUP_FORMAT_VERSION = "1.0";
export const BACKUP_SYSTEM_NAME = "LUMIO_EXCEL_BACKUP";

const FORBIDDEN_COLUMNS = new Set([
  "pin",
  "pin_hash",
  "pinhash",
  "password",
  "password_hash",
  "access_token",
  "refresh_token",
  "api_key",
  "service_role_key",
  "secret",
  "auth_user_id",
]);

export function sanitizeCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") return value;
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export async function buildExcelFromTables(params: {
  backupId: string;
  backupType: "full" | "academic_year" | "safety";
  schoolId: string;
  academicYearId?: string | null;
  tables: Record<string, Array<Record<string, unknown>>>;
}): Promise<{ bytes: Uint8Array; tableCounts: Record<string, number> }> {
  const workbook = new ExcelJS.Workbook();
  const createdAtIso = new Date().toISOString();
  const metaSheet = workbook.addWorksheet("Backup_Metadata");

  const tableCounts: Record<string, number> = {};
  for (const [sheetName, rows] of Object.entries(params.tables)) {
    const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
    const headers = rows.length > 0
      ? Object.keys(rows[0]).filter((k) => !FORBIDDEN_COLUMNS.has(k.toLowerCase()))
      : [];

    if (headers.length > 0) {
      sheet.addRow(headers);
      sheet.getRow(1).font = { bold: true };
      for (const row of rows) {
        sheet.addRow(headers.map((h) => sanitizeCell(row[h])));
      }
    }
    tableCounts[sheetName] = rows.length;
  }

  metaSheet.addRow(["key", "value"]);
  metaSheet.getRow(1).font = { bold: true };
  metaSheet.addRow(["system", BACKUP_SYSTEM_NAME]);
  metaSheet.addRow(["format_version", BACKUP_FORMAT_VERSION]);
  metaSheet.addRow(["backup_id", params.backupId]);
  metaSheet.addRow(["created_at_iso", createdAtIso]);
  metaSheet.addRow(["timezone", "Asia/Bangkok"]);
  metaSheet.addRow(["backup_type", params.backupType]);
  metaSheet.addRow(["school_id", params.schoolId]);
  metaSheet.addRow(["academic_year_id", params.academicYearId ?? "ALL"]);
  metaSheet.addRow(["table_counts", JSON.stringify(tableCounts)]);

  const raw = await workbook.xlsx.writeBuffer();
  return { bytes: new Uint8Array(raw), tableCounts };
}
