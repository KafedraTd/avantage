import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";
import { computeRecordSlices, type CostRecordItem } from "@/lib/finance";
import { prisma } from "@/server/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_EXCEL_BYTES = 10 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 500;

function checkZipBudget(buffer: ArrayBuffer): string | null {
  const view = new DataView(buffer);
  const len = view.byteLength;
  if (len < 22 || view.getUint32(0, true) !== 0x04034b50) {
    return "Файл должен быть корректным документом .xlsx";
  }
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  const searchStart = Math.max(0, len - 65_557);
  let eocdOffset = -1;
  for (let i = len - 22; i >= searchStart; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return "Повреждённый архив .xlsx";

  const entryCount = view.getUint16(eocdOffset + 10, true);
  if (entryCount > MAX_ZIP_ENTRIES) return "Слишком много элементов в файле Excel";

  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset + cdSize > len) return "Повреждённый архив .xlsx";

  let offset = cdOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < entryCount && offset + 46 <= cdOffset + cdSize; i += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) return "Повреждённый архив .xlsx";
    const uncompressedSize = view.getUint32(offset + 24, true);
    if (uncompressedSize === 0xffffffff) return "Неподдерживаемый формат ZIP64 в Excel";
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      return "Распакованный размер файла Excel превышает 25 МБ";
    }
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const hr = await prisma.hrEmployee.findUnique({ where: { userId: user.id }, select: { position: true } });
    const position = (hr?.position ?? "").toLowerCase();
    const canSeeProfitAndBkt = !position || position.includes("владелец") || position.includes("руководитель");

    const url = new URL(request.url);
    let idsParam = url.searchParams.get("ids") ?? "";
    if (request.method === "POST") {
      const body = await request.json().catch(() => null) as { ids?: unknown } | null;
      if (Array.isArray(body?.ids)) idsParam = body.ids.filter((id): id is string => typeof id === "string").slice(0, 500).join(",");
    }
    const ids = idsParam.split(",").map((id) => id.trim()).filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 500);

    const records = await prisma.financeCostRecord.findMany({
      where: ids.length ? { id: { in: ids } } : {},
      include: { rebillLines: true },
      orderBy: { createdAt: "desc" },
      take: 1000,
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Расчёт стоимости ДТ");

    sheet.columns = [
      { header: "Номер ДТ", key: "dtNumber", width: 26 },
      { header: "Дата выпуска", key: "dtIssueDate", width: 14 },
      { header: "Заказчик", key: "customer", width: 28 },
      { header: "Товаров", key: "goodsCount", width: 10 },
      { header: "Декларант", key: "declarantName", width: 22 },
      { header: "Номер договора", key: "contractNumber", width: 18 },
      { header: "Номер счета", key: "invoiceNumber", width: 18 },
      { header: "Номер акта", key: "actNumber", width: 18 },
      { header: "Итого, руб", key: "totalRub", width: 14 },
      { header: "Статус оплаты", key: "paymentStatus", width: 16 },
      { header: "Налог ДТ", key: "taxDt", width: 12 },
      ...(canSeeProfitAndBkt ? [
        { header: "БКТ", key: "bkt", width: 12 },
        { header: "Прибыль", key: "profit", width: 14 },
      ] : []),
      { header: "Примечание", key: "accountantNote", width: 30 },
    ];

    sheet.getRow(1).font = { bold: true };

    for (const r of records) {
      const slices = computeRecordSlices(r as unknown as CostRecordItem);
      sheet.addRow({
        dtNumber: r.dtNumber,
        dtIssueDate: r.dtIssueDate ?? "",
        customer: r.customer,
        goodsCount: r.goodsCount,
        declarantName: r.declarantName,
        contractNumber: r.contractNumber,
        invoiceNumber: r.invoiceNumber,
        actNumber: r.actNumber,
        totalRub: r.totalRub,
        paymentStatus: r.paymentStatus,
        taxDt: r.taxDt,
        bkt: slices.totalBkt,
        profit: slices.totalProfit,
        accountantNote: r.accountantNote,
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const today = new Date().toISOString().slice(0, 10);
    return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="avantage-finance-${today}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error, "Не удалось выгрузить Excel");
  }
}

function normalizeStatus(raw: string): "Оплачен" | "Не оплачен" | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s === "оплачен" || s === "оплачено" || s === "да" || s === "paid" || s === "1" || s === "+") return "Оплачен";
  if (s === "не оплачен" || s === "не оплачено" || s === "нет" || s === "unpaid" || s === "0" || s === "-") return "Не оплачен";
  return null;
}

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    // JSON body means an export request with the id selection in the body — long selections do not fit in a URL
    if ((request.headers.get("content-type") ?? "").includes("application/json")) {
      const jsonLength = Number(request.headers.get("content-length") ?? 0);
      if (Number.isFinite(jsonLength) && jsonLength > 64_000) return badRequest("Слишком большой запрос выгрузки", 413);
      return GET(request);
    }

    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_EXCEL_BYTES + 512_000) {
      return badRequest("Файл Excel должен быть не больше 10 МБ", 413);
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) return badRequest("Приложите файл .xlsx");
    if (file.size === 0 || file.size > MAX_EXCEL_BYTES) return badRequest("Файл Excel должен быть от 1 байта до 10 МБ");

    const arrayBuffer = await file.arrayBuffer();
    const zipError = checkZipBudget(arrayBuffer);
    if (zipError) return badRequest(zipError, 413);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(arrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) return badRequest("Лист в файле Excel не найден");

    const headerRow = sheet.getRow(1);
    const colMap = new Map<string, number>();
    headerRow.eachCell((cell, colNumber) => {
      const label = String(cell.value ?? "").trim().toLowerCase();
      if (label.includes("дт") && (label.includes("номер") || label === "дт")) colMap.set("dt", colNumber);
      else if (label.includes("счет") || label.includes("счёт")) colMap.set("invoice", colNumber);
      else if (label.includes("статус") || label.includes("оплат")) colMap.set("status", colNumber);
    });

    if (!colMap.has("status") || (!colMap.has("invoice") && !colMap.has("dt"))) {
      return badRequest("В заголовке Excel нужны колонки «Статус оплаты» и «Номер счета» или «Номер ДТ»");
    }

    const records = await prisma.financeCostRecord.findMany({
      select: { id: true, dtNumber: true, invoiceNumber: true, paymentStatus: true, totalRub: true },
    });
    const byInvoice = new Map<string, typeof records>();
    const byDt = new Map<string, typeof records>();
    for (const r of records) {
      const inv = r.invoiceNumber.trim().toLowerCase();
      if (inv) byInvoice.set(inv, [...(byInvoice.get(inv) ?? []), r]);
      const dt = r.dtNumber.trim().toLowerCase();
      if (dt) byDt.set(dt, [...(byDt.get(dt) ?? []), r]);
    }

    let updated = 0;
    let skipped = 0;
    const updates: { id: string; paymentStatus: "Оплачен" | "Не оплачен"; stage: string }[] = [];

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const rawStatus = String(row.getCell(colMap.get("status")!).text ?? "").trim();
      const status = normalizeStatus(rawStatus);
      if (!status) {
        skipped += 1;
        return;
      }
      const invVal = colMap.has("invoice") ? String(row.getCell(colMap.get("invoice")!).text ?? "").trim().toLowerCase() : "";
      const dtVal = colMap.has("dt") ? String(row.getCell(colMap.get("dt")!).text ?? "").trim().toLowerCase() : "";
      let matched: typeof records | undefined;
      if (dtVal) {
        const dtMatches = byDt.get(dtVal);
        if (dtMatches?.length) {
          matched = invVal
            ? dtMatches.filter((r) => {
                const recInv = r.invoiceNumber.trim().toLowerCase();
                return !recInv || recInv === invVal;
              })
            : dtMatches;
        } else if (invVal) {
          matched = (byInvoice.get(invVal) ?? []).filter((r) => !r.dtNumber.trim());
        }
      } else if (invVal) {
        matched = byInvoice.get(invVal);
      }
      if (!matched?.length) {
        skipped += 1;
        return;
      }
      for (const item of matched) {
        if (item.paymentStatus !== status) {
          updates.push({
            id: item.id,
            paymentStatus: status,
            stage: status === "Оплачен" ? "paid" : item.invoiceNumber || item.totalRub > 0 ? "invoiced" : "declarant",
          });
          updated += 1;
        }
      }
    });

    if (updates.length) {
      await prisma.$transaction(
        updates.map((u) =>
          prisma.financeCostRecord.update({
            where: { id: u.id },
            data: { paymentStatus: u.paymentStatus, stage: u.stage },
          }),
        ),
      );
    }

    return NextResponse.json({ updated, skipped });
  } catch (error) {
    return errorResponse(error, "Не удалось обработать файл Excel");
  }
}
