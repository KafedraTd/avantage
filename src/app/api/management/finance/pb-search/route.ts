import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, errorResponse, isResponse, rejectCrossSiteRequest, requireManagementAccess, requireUser } from "@/server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PB_BASE = "https://pb.nalog.ru";
const HEADERS = {
  "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
  "X-Requested-With": "XMLHttpRequest",
  Referer: `${PB_BASE}/search.html`,
};

async function pbPost(path: string, data: Record<string, string>): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(`${PB_BASE}/${path}`, {
      method: "POST",
      headers: HEADERS,
      body: new URLSearchParams(data).toString(),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollSearch(id: string, attempts = 4): Promise<Record<string, unknown> | null> {
  for (let i = 0; i < attempts; i += 1) {
    await sleep(900);
    const result = (await pbPost("search-proc.json", { id, method: "get-response" })) as Record<string, unknown> | null;
    if (result) return result;
  }
  return null;
}

async function pollCompany(token: string, id: string, attempts = 4): Promise<Record<string, unknown> | null> {
  for (let i = 0; i < attempts; i += 1) {
    await sleep(900);
    const result = (await pbPost("company-proc.json", { token, id, method: "get-response" })) as Record<string, unknown> | null;
    if (result) return result;
  }
  return null;
}

function ruDateToIso(value: unknown): string {
  if (typeof value !== "string") return "";
  const m = value.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    if (!(await requireManagementAccess(user.id))) return badRequest("Нет доступа к разделу управления", 403);

    const body = (await request.json().catch(() => null)) as { query?: string } | null;
    const parsed = z.string().trim().min(3).max(64).safeParse(body?.query ?? "");
    if (!parsed.success) return badRequest("Введите ИНН, КПП, ОГРН или наименование для поиска");

    const start = (await pbPost("search-proc.json", {
      mode: "search-all",
      queryAll: parsed.data,
      page: "1",
      pageSize: "10",
    })) as { id?: string; captchaRequired?: boolean } | null;

    if (!start?.id) return badRequest("Сервис «Прозрачный бизнес» не ответил, попробуйте позже", 502);
    if (start.captchaRequired) return badRequest("Сервис запросил капчу — повторите попытку позже", 502);

    const searchResult = await pollSearch(start.id);
    if (!searchResult) return badRequest("Сервис «Прозрачный бизнес» не вернул результат", 502);

    const ulRows = ((searchResult.ul as { data?: Record<string, unknown>[] })?.data ?? []) as Record<string, unknown>[];
    const ipRows = ((searchResult.ip as { data?: Record<string, unknown>[] })?.data ?? []) as Record<string, unknown>[];
    const isIp = ulRows.length === 0 && ipRows.length > 0;
    const row = ulRows[0] ?? ipRows[0];
    if (!row) return badRequest("По запросу ничего не найдено", 404);

    const total = Number((searchResult.ul as { rowCount?: number })?.rowCount ?? 0) + Number((searchResult.ip as { rowCount?: number })?.rowCount ?? 0);

    const out: Record<string, unknown> = {
      name: String(row.namec ?? row.namep ?? ""),
      kind: isIp ? "ИП" : "ЮЛ",
      inn: String(row.inn ?? ""),
      ogrn: String(row.ogrn ?? ""),
      regDate: ruDateToIso(row.dtogrn ?? row.dtreg),
      active: String(row.sulst_name_ex ?? "").toLowerCase().includes("действующ"),
      statusText: String(row.sulst_name_ex ?? ""),
      matches: total,
    };

    // Pull full company card for KPP + legal address + liquidation status
    // (search rows carry sulst_name_ex only for legal entities; for sole proprietors
    // the status is available only in the card as liquidated/pr_liq)
    const token = typeof row.token === "string" ? row.token : "";
    if (token) {
      const companyReq = (await pbPost("company-proc.json", { token, method: "get-request" })) as { id?: string; token?: string } | null;
      if (companyReq?.id) {
        const companyData = await pollCompany(companyReq.token ?? token, companyReq.id);
        const vyp = (companyData?.vyp ?? null) as Record<string, unknown> | null;
        if (typeof companyData?.liquidated === "boolean") {
          out.active = !companyData.liquidated;
          out.statusText = companyData.liquidated ? "Прекратило деятельность" : (out.statusText || "Действующее");
        }
        if (vyp) {
          if (vyp["КПП"]) out.kpp = String(vyp["КПП"]);
          const address = String(vyp["АдресРФ"] ?? vyp["Адрес"] ?? "").replace(/\s+/g, " ").trim();
          if (address) out.address = address;
          if (!out.regDate) out.regDate = ruDateToIso(vyp["ДатаОГРН"] ?? vyp["ДатаПостУч"]);
        }
      }
    }

    return NextResponse.json({ item: out });
  } catch (error) {
    return errorResponse(error, "Не удалось получить данные из «Прозрачного бизнеса»");
  }
}
