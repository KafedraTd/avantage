"use client";

import * as Popover from "@radix-ui/react-popover";
import { DragEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Info, Download, ExternalLink, FileSpreadsheet, FileText, BarChart3, Kanban, MessageCircle, Paperclip, Plus, RefreshCw, Search, Table2, Trash2, Upload } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { ChatPanel } from "@/components/chat-panel";
import { FinanceCharts } from "@/components/finance-charts";
import { PayrollTab } from "./payroll-tab";
import { ExpensesTab } from "./expenses-tab";
import { LoadingScreen } from "@/components/loading-screen";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { useRequireAuth } from "@/lib/use-auth";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { counterpartyColorRows } from "@/lib/color";
import {
  CUSTOMS_CONTROL_OPTIONS,
  FINANCE_STAGES,
  computeRecordSlices,
  formatMoney,
  sumFinanceSlices,
  type ContractItem,
  type CostRecordItem,
  type CounterpartyItem,
  type ExecutorItem,
  type FinanceStage,
  type RebillLineItem,
  type ServiceItem,
  formatDateRu,
} from "@/lib/finance";

type TabKey = "cost" | "payroll" | "expenses" | "dictionaries";
type DictTab = "counterparties" | "contracts" | "services" | "executors";
type ViewMode = "kanban" | "table" | "charts";

const DICT_TABS: DictTab[] = ["counterparties", "contracts", "services", "executors"];

function initialDictTab(): DictTab {
  if (typeof window === "undefined") return "counterparties";
  const param = new URLSearchParams(window.location.search).get("dict") as DictTab | null;
  return param && DICT_TABS.includes(param) ? param : "counterparties";
}

function emptyRecord(): Partial<CostRecordItem> {
  return {
    stage: "declarant",
    dtNumber: "",
    dtIssueDate: "",
    customer: "",
    customerId: null,
    goodsCount: 1,
    customsControl: "",
    clientManager: "",
    declarantName: "",
    declarantNote: "",
    contractId: null,
    contractNumber: "",
    contractDate: "",
    invoiceNumber: "",
    invoiceDate: null,
    actNumber: "",
    mainSheetPrice: 0,
    extraGoodsQty: 0,
    extraGoodsPrice: 0,
    totalRub: 0,
    paymentStatus: "Не оплачен",
    accountantNote: "",
    taxDt: 0,
    bktPaid: 0,
    bktUnpaid: 0,
    rebillLines: [],
  };
}

function emptyRebillLine(): RebillLineItem {
  return {
    serviceName: "",
    incomingInvoice: "",
    incomingAmount: 0,
    outgoingInvoice: "",
    outgoingAmount: 0,
    paymentStatus: "Не оплачен",
    note: "",
    taxService: 0,
  };
}

export default function ManagementFinancePage() {
  const { user, loading } = useRequireAuth();
  const [tab, setTab] = useState<TabKey>(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("dict") ? "dictionaries" : "cost");
  const [dictTab, setDictTab] = useState<DictTab>(initialDictTab);
  const [viewMode, setViewMode] = useState<ViewMode>("kanban");

  const [records, setRecords] = useState<CostRecordItem[]>([]);
  const [counterparties, setCounterparties] = useState<CounterpartyItem[]>([]);
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [executors, setExecutors] = useState<ExecutorItem[]>([]);
  const [employees, setEmployees] = useState<{ id: string; fullName: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "Оплачен" | "Не оплачен">("all");
  const [markFilter, setMarkFilter] = useState<string[]>([]);
  const [customerFilter, setCustomerFilter] = useState<string[]>([]);
  const [contractFilterArr, setContractFilterArr] = useState<string[]>([]);
  const [groupMode, setGroupMode] = useState<string>("none");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [executorFilter, setExecutorFilter] = useState<string[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropStage, setDropStage] = useState<FinanceStage | null>(null);

  const [editingRecord, setEditingRecord] = useState<Partial<CostRecordItem> | null>(null);
  const [chatTarget, setChatTarget] = useState<{ taskId: string; projectId: string; dtNumber: string } | null>(null);
  const [chatProject, setChatProject] = useState<{ custom_lists?: { id: string; name: string; items: string[] }[]; pin_label_options?: string[] } | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const profilesById = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const openTaskChat = useCallback((rec: CostRecordItem) => {
    if (!rec.taskId) return;
    setChatTarget({ taskId: rec.taskId, projectId: rec.projectId ?? "", dtNumber: rec.dtNumber });
    if (profiles.length === 0) {
      void fetch("/api/profiles").then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as { profiles?: Profile[] };
        setProfiles(data.profiles ?? []);
      }).catch(() => null);
    }
    if (rec.projectId) {
      void fetch(`/api/projects/${rec.projectId}`).then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as { project?: { custom_lists?: { id: string; name: string; items: string[] }[]; pin_label_options?: string[] } };
        setChatProject(data.project ?? null);
      }).catch(() => null);
    }
  }, [profiles.length]);
  const excelInputRef = useRef<HTMLInputElement>(null);

  // Dictionary forms
  const emptyCpForm = {
    id: "", name: "", kind: "ЮЛ" as "ЮЛ" | "ИП" | "ФЛ", inn: "", kpp: "", ogrn: "", address: "", email: "",
    regDate: "", site: "", color: "", active: true, persons: [] as { fullName: string; position: string; phone: string; email: string }[],
    contacts: "", note: "",
  };
  const [cpForm, setCpForm] = useState(emptyCpForm);
  const [contractForm, setContractForm] = useState({
    id: "",
    executor: "",
    executorId: "",
    executorTouched: false,
    customer: "",
    customerId: "",
    customerRepresentative: "",
    customerInn: "",
    customerKpp: "",
    contractNumber: "",
    contractDate: "",
    rateDt: 0,
    rateExtra: 0,
    brokerProcessing: false,
    dtExpenses: 0,
    scanFileId: "" as string | null,
    scanName: "" as string | null,
  });
  const [serviceForm, setServiceForm] = useState({ id: "", name: "", price: 0, note: "" });
  const emptyExForm = { id: "", name: "", isDefault: false, note: "" };
  const [exForm, setExForm] = useState(emptyExForm);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    try {
      const [recRes, dictRes] = await Promise.all([
        fetch("/api/management/finance/records", { cache: "no-store" }),
        fetch("/api/management/finance/dictionaries", { cache: "no-store" }),
      ]);
      if (recRes.status === 403 || dictRes.status === 403) {
        setForbidden(true);
        setError(null);
        return;
      }
      setForbidden(false);
      if (recRes.ok) {
        const d = await recRes.json();
        setRecords(d.records ?? []);
      } else {
        setError("Не удалось загрузить расчёты стоимости");
      }
      if (dictRes.ok) {
        const d = await dictRes.json();
        setCounterparties(d.counterparties ?? []);
        setContracts(d.contracts ?? []);
        setServices(d.services ?? []);
        setExecutors(d.executors ?? []);
      }
      void fetch("/api/management/hr", { cache: "no-store" }).then(async (r) => {
        if (!r.ok) return;
        const d = await r.json() as { employees?: { id: string; fullName: string }[] };
        setEmployees(d.employees ?? []);
      }).catch(() => null);
      if (recRes.ok && dictRes.ok) setError(null);
    } catch {
      setError("Не удалось загрузить данные финансового модуля");
    } finally {
      setBusy(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const def = executors.find((x) => x.isDefault);
    if (!def) return;
    setContractForm((cur) => (cur.id || cur.executorTouched ? cur : { ...cur, executorId: def.id, executor: def.name }));
  }, [executors]);


  function executorOf(rec: CostRecordItem): string {
    if (!rec.contractId) return "";
    return contracts.find((c) => c.id === rec.contractId)?.executor ?? "";
  }

  function executorMatches(rec: CostRecordItem, filterId: string): boolean {
    if (!rec.contractId) return false;
    const contract = contracts.find((c) => c.id === rec.contractId);
    if (!contract) return false;
    // when the contract is linked to an existing directory entry, match strictly by id —
    // otherwise a same-named sibling entry would claim these costs too
    if (contract.executorId && executors.some((x) => x.id === contract.executorId)) {
      return contract.executorId === filterId;
    }
    // no link or a dangling one (deleted/recreated entry, legacy contract): fall back to the saved name
    const filterName = executors.find((x) => x.id === filterId)?.name;
    return Boolean(filterName) && contract.executor === filterName;
  }

  function marksForRecord(rec: CostRecordItem) {
    const marks = rec.taskMarks ?? [];
    return marks.filter((m) => {
      if (!m.dtNumber) return true;
      if (!rec.dtNumber) return false;
      return m.dtNumber === rec.dtNumber || rec.dtNumber.endsWith(m.dtNumber) || m.dtNumber.endsWith(rec.dtNumber);
    });
  }

  function releaseDateOf(rec: CostRecordItem): string | null {
    const mid = rec.dtNumber.split("/")[1] ?? "";
    if (!/^\d{6}$/.test(mid)) return null;
    return `20${mid.slice(4, 6)}-${mid.slice(2, 4)}-${mid.slice(0, 2)}`;
  }

  const customerOptions = useMemo(() => [...new Set(records.map((r) => r.customer).filter(Boolean))].sort(), [records]);

  const markOptions = useMemo(() => {
    const titles = new Set<string>();
    for (const rec of records) for (const m of rec.taskMarks ?? []) if (m.title) titles.add(m.title);
    return [...titles].sort();
  }, [records]);

  // Hierarchical grouping tree: ДАТА ДТ, then per-list/per-service mark titles that carry dates
  const groupTree = useMemo(() => {
    const customLists = new Map<string, Set<string>>();
    const serviceTitles = new Set<string>();
    for (const rec of records) {
      for (const m of rec.taskMarks ?? []) {
        if (!m.markDate) continue;
        if (m.listKind === "services") serviceTitles.add(m.title);
        else {
          const key = m.listName || "Перечень";
          if (!customLists.has(key)) customLists.set(key, new Set());
          customLists.get(key)!.add(m.title);
        }
      }
    }
    return {
      customLists: [...customLists.entries()].map(([name, titles]) => ({ name, titles: [...titles].sort((a, b) => a.localeCompare(b, "ru")) })).sort((a, b) => a.name.localeCompare(b.name, "ru")),
      serviceTitles: [...serviceTitles].sort((a, b) => a.localeCompare(b, "ru")),
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== "all" && r.paymentStatus !== statusFilter) return false;
      if (executorFilter.length && !executorFilter.some((x) => executorMatches(r, x))) return false;
      if (customerFilter.length && !customerFilter.includes(r.customer)) return false;
      if (contractFilterArr.length && !contractFilterArr.includes(r.contractNumber)) return false;
      if (markFilter.length && !markFilter.some((t) => marksForRecord(r).some((m) => m.title === t))) return false;
      if (!q) return true;
      return [r.dtNumber, r.customer, r.invoiceNumber, r.actNumber, r.declarantName, r.contractNumber, r.declarantNote, r.accountantNote]
        .some((v) => (v ?? "").toLowerCase().includes(q));
    });
  }, [records, search, statusFilter, executorFilter, markFilter, customerFilter, contractFilterArr, contracts, executors]);

  const totals = useMemo(() => sumFinanceSlices(filteredRecords), [filteredRecords]);

  type TableRowItem = { type: "group"; key: string; label: string; ids: string[] } | { type: "row"; rec: CostRecordItem };
  const tableRows = useMemo<TableRowItem[]>(() => {
    if (groupMode === "none") return filteredRecords.map((rec) => ({ type: "row", rec }));
    const groups = new Map<string, CostRecordItem[]>();
    // groupMode encoding: "release-<gran>" | "m|<listName or Услуги>|<title>|<gran>"
    const markSel = groupMode.startsWith("m|") ? groupMode.split("|").slice(1) : null;
    // how many distinct DT numbers each task has (for the shared-mark fallback rule)
    const dtCountByTask = new Map<string, Set<string>>();
    for (const rec of records) {
      if (!rec.taskId) continue;
      if (!dtCountByTask.has(rec.taskId)) dtCountByTask.set(rec.taskId, new Set());
      dtCountByTask.get(rec.taskId)!.add(rec.dtNumber);
    }
    const dateOf = (rec: CostRecordItem): string | null => {
      if (groupMode.startsWith("release")) return releaseDateOf(rec);
      if (markSel) {
        const [kind, rawList, rawTitle] = markSel;
        const listName = decodeURIComponent(rawList ?? "");
        const title = decodeURIComponent(rawTitle ?? "");
        const matches = (m: { title: string; listKind: string; listName: string }) =>
          m.title === title && (kind === "services" ? m.listKind === "services" : m.listKind !== "services" && (m.listName || "Перечень") === listName);
        const marks = marksForRecord(rec);
        const dtMatch = (m: { dtNumber?: string }) => { const d = m.dtNumber ?? ""; return Boolean(d) && (d === rec.dtNumber || rec.dtNumber.endsWith(d) || d.endsWith(rec.dtNumber)); };
        // priority 1: the mark dated specifically for this DT number
        const own = marks.find((m) => matches(m) && dtMatch(m) && m.markDate);
        if (own) return own.markDate ?? null;
        // priority 2: the task-level (shared) mark date — only when the task has a single DT number
        const dtCount = rec.taskId ? (dtCountByTask.get(rec.taskId)?.size ?? 0) : 0;
        if (dtCount <= 1) {
          const shared = marks.find((m) => matches(m) && !(m.dtNumber ?? "") && m.markDate);
          return shared?.markDate ?? null;
        }
        return null;
      }
      return null;
    };
    const labelOf = (iso: string | null): string => {
      if (!iso) return "Без даты";
      const [y, mo, d] = iso.split("-");
      if (groupMode.endsWith("day")) return `${d}.${mo}.${y}`;
      if (groupMode.endsWith("month")) return `${mo}.${y}`;
      return y;
    };
    const sortKeys = new Map<string, string>();
    for (const rec of filteredRecords) {
      const iso = dateOf(rec);
      const key = labelOf(iso);
      if (!sortKeys.has(key)) sortKeys.set(key, iso ?? "9999");
      const list = groups.get(key) ?? [];
      list.push(rec);
      groups.set(key, list);
    }
    const sortedKeys = [...groups.keys()].sort((a, b) => (sortKeys.get(a) ?? "9999").localeCompare(sortKeys.get(b) ?? "9999"));
    const rows: TableRowItem[] = [];
    for (const key of sortedKeys) {
      const list = groups.get(key) ?? [];
      rows.push({ type: "group", key, label: key, ids: list.map((r) => r.id) });
      for (const rec of list) rows.push({ type: "row", rec });
    }
    return rows;
  }, [filteredRecords, groupMode]);

  const toggleSelect = (id: string) => {
    setSelectedIds((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const exportExcel = async () => {
    try {
      const response = selectedIds.size
        ? await fetch("/api/management/finance/excel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...selectedIds] }) })
        : await fetch("/api/management/finance/excel");
      if (!response.ok) throw new Error("export failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `avantage-finance-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Не удалось выгрузить Excel");
    }
  };

  const toggleSelectGroup = (ids: string[]) => {
    setSelectedIds((cur) => {
      const next = new Set(cur);
      const allIn = ids.every((id) => next.has(id));
      if (allIn) ids.forEach((id) => next.delete(id)); else ids.forEach((id) => next.add(id));
      return next;
    });
  };

  async function syncFromTasks() {
    setNotice(null);
    setError(null);
    const res = await fetch("/api/management/finance/sync-tasks", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Не удалось синхронизировать ДТ из задач");
      return;
    }
    setNotice(data.imported > 0 ? `Импортировано ДТ из задач: ${data.imported}` : "Новых ДТ на задачах не найдено");
    await loadAll();
  }

  async function importExcel(file: File) {
    setNotice(null);
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/management/finance/excel", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Не удалось импортировать Excel");
      return;
    }
    setNotice(`Excel обработан: обновлено статусов — ${data.updated ?? 0}, пропущено строк — ${data.skipped ?? 0}`);
    await loadAll();
  }

  async function moveStage(recordId: string, stage: FinanceStage) {
    setRecords((prev) =>
      prev.map((r) =>
        r.id === recordId
          ? { ...r, stage, paymentStatus: stage === "paid" ? "Оплачен" : "Не оплачен" }
          : r,
      ),
    );
    const res = await fetch("/api/management/finance/records", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: recordId, data: { stage } }),
    });
    if (!res.ok) {
      setError("Не удалось изменить стадию записи");
      await loadAll();
    } else {
      const data = await res.json();
      if (data.record) {
        setRecords((prev) => prev.map((r) => (r.id === recordId ? data.record : r)));
      }
    }
  }

  async function saveRecord(event: FormEvent) {
    event.preventDefault();
    if (!editingRecord) return;
    setError(null);
    const payload = {
      dtNumber: editingRecord.dtNumber ?? "",
      dtIssueDate: editingRecord.dtIssueDate || null,
      customer: editingRecord.customer ?? "",
      customerId: editingRecord.customerId || null,
      goodsCount: Number(editingRecord.goodsCount || 0),
      customsControl: editingRecord.customsControl ?? "",
      clientManager: editingRecord.clientManager ?? "",
      declarantName: editingRecord.declarantName ?? "",
      declarantNote: editingRecord.declarantNote ?? "",
      contractId: editingRecord.contractId || null,
      contractNumber: editingRecord.contractNumber ?? "",
      contractDate: editingRecord.contractDate || null,
      invoiceNumber: editingRecord.invoiceNumber ?? "",
      invoiceDate: editingRecord.invoiceDate ?? null,
      actNumber: editingRecord.actNumber ?? "",
      mainSheetPrice: Number(editingRecord.mainSheetPrice || 0),
      extraGoodsQty: Number(editingRecord.extraGoodsQty || 0),
      extraGoodsPrice: Number(editingRecord.extraGoodsPrice || 0),
      totalRub: Number(editingRecord.totalRub || 0),
      paymentStatus: editingRecord.paymentStatus ?? "Не оплачен",
      accountantNote: editingRecord.accountantNote ?? "",
      taxDt: Number(editingRecord.taxDt || 0),
      bktPaid: Number(editingRecord.bktPaid || 0),
      bktUnpaid: Number(editingRecord.bktUnpaid || 0),
      rebillLines: (editingRecord.rebillLines ?? []).map((line) => ({
        serviceName: line.serviceName ?? "",
        incomingInvoice: line.incomingInvoice ?? "",
        incomingAmount: Number(line.incomingAmount || 0),
        outgoingInvoice: line.outgoingInvoice ?? "",
        outgoingAmount: Number(line.outgoingAmount || 0),
        paymentStatus: line.paymentStatus ?? "Не оплачен",
        note: line.note ?? "",
        taxService: Number(line.taxService || 0),
        markId: line.markId ?? null,
        kind: line.kind ?? "",
        source: line.source ?? "",
      })),
    };

    const isUpdate = Boolean(editingRecord.id);
    const res = await fetch("/api/management/finance/records", {
      method: isUpdate ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(isUpdate ? { id: editingRecord.id, data: payload } : payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Не удалось сохранить расчёт");
      return;
    }
    setEditingRecord(null);
    await loadAll();
  }

  async function deleteRecord(id: string) {
    if (!window.confirm("Удалить запись расчёта стоимости?")) return;
    const res = await fetch("/api/management/finance/records", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setEditingRecord(null);
      setRecords((prev) => prev.filter((r) => r.id !== id));
    }
  }

  function withAutoTax<T extends { totalRub?: number; taxDt?: number }>(rec: T): T {
    return { ...rec, taxDt: Math.round(Number(rec.totalRub || 0) * 0.08 * 100) / 100 };
  }

  function applyContractToEditing(contractId: string) {
    const contract = contracts.find((c) => c.id === contractId);
    setEditingRecord((cur) => {
      if (!cur) return cur;
      if (!contract) return { ...cur, contractId: null };
      const goods = Number(cur.goodsCount || 1);
      const extraQty = Math.max(0, goods - 1);
      const mainPrice = contract.rateDt;
      const extraPrice = contract.rateExtra;
      return withAutoTax({
        ...cur,
        contractId: contract.id,
        contractNumber: contract.contractNumber,
        contractDate: contract.contractDate ?? "",
        mainSheetPrice: mainPrice,
        extraGoodsQty: extraQty,
        extraGoodsPrice: extraPrice,
        totalRub: mainPrice + extraQty * extraPrice,
      });
    });
  }

  function updatePriceField(field: "mainSheetPrice" | "extraGoodsQty" | "extraGoodsPrice", value: number) {
    setEditingRecord((cur) => {
      if (!cur) return cur;
      const next = { ...cur, [field]: value };
      next.totalRub = Number(next.mainSheetPrice || 0) + Number(next.extraGoodsQty || 0) * Number(next.extraGoodsPrice || 0);
      return withAutoTax(next);
    });
  }

  function applyCustomerToEditing(customerId: string) {
    const cp = counterparties.find((c) => c.id === customerId);
    setEditingRecord((cur) => {
      if (!cur) return cur;
      if (!cp) return { ...cur, customerId: null, clientManager: "", contractId: null };
      const firstPerson = (cp.persons ?? [])[0]?.fullName ?? "";
      const customerContracts = contracts.filter((c) => c.customerId === cp.id || c.customer === cp.name);
      const keepContract = cur.contractId && customerContracts.some((c) => c.id === cur.contractId);
      const next = {
        ...cur,
        customerId: cp.id,
        customer: cp.name,
        clientManager: firstPerson,
        contractId: keepContract ? cur.contractId : null,
      };
      return next;
    });
    // single contract with this customer — auto-apply its rates
    if (cp) {
      const customerContracts = contracts.filter((c) => c.customerId === cp.id || c.customer === cp.name);
      if (customerContracts.length === 1) applyContractToEditing(customerContracts[0].id);
    }
  }

  async function saveDictionary(kind: "counterparty" | "contract" | "service" | "executor", event: FormEvent) {
    event.preventDefault();
    setError(null);
    let id = "";
    let data: Record<string, unknown> = {};
    if (kind === "counterparty") {
      id = cpForm.id;
      data = {
        name: cpForm.name, kind: cpForm.kind, inn: cpForm.inn, kpp: cpForm.kpp, ogrn: cpForm.ogrn,
        address: cpForm.address, email: cpForm.email, regDate: cpForm.regDate, site: cpForm.site,
        color: cpForm.color, active: cpForm.active, persons: cpForm.persons.filter((person) => person.fullName.trim()),
        contacts: cpForm.contacts, note: cpForm.note,
      };
    } else if (kind === "executor") {
      id = exForm.id;
      data = { name: exForm.name, isDefault: exForm.isDefault, note: exForm.note };
    } else if (kind === "contract") {
      id = contractForm.id;
      data = {
        executor: contractForm.executor,
        executorId: contractForm.executorId || null,
        customerRepresentative: contractForm.customerRepresentative,
        customer: contractForm.customer,
        customerId: contractForm.customerId || null,
        customerInn: contractForm.customerInn,
        customerKpp: contractForm.customerKpp,
        contractNumber: contractForm.contractNumber,
        contractDate: contractForm.contractDate || null,
        rateDt: Number(contractForm.rateDt || 0),
        rateExtra: Number(contractForm.rateExtra || 0),
        brokerProcessing: contractForm.brokerProcessing,
        dtExpenses: Number(contractForm.dtExpenses || 0),
        scanFileId: contractForm.scanFileId || null,
        scanName: contractForm.scanName || null,
      };
    } else {
      id = serviceForm.id;
      data = { name: serviceForm.name, price: Number(serviceForm.price || 0), note: serviceForm.note };
    }

    const res = await fetch("/api/management/finance/dictionaries", {
      method: id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(id ? { kind, id, data } : { kind, data }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(out.error ?? "Не удалось сохранить запись справочника");
      return;
    }
    if (kind === "counterparty") setCpForm(emptyCpForm);
    if (kind === "contract") setContractForm({ id: "", executor: "", executorId: "", executorTouched: false, customer: "", customerRepresentative: "", customerId: "", customerInn: "", customerKpp: "", contractNumber: "", contractDate: "", rateDt: 0, rateExtra: 0, brokerProcessing: false, dtExpenses: 0, scanFileId: null, scanName: null });
    if (kind === "service") setServiceForm({ id: "", name: "", price: 0, note: "" });
    if (kind === "executor") setExForm(emptyExForm);
    await loadAll();
  }

  async function deleteDictionary(kind: "counterparty" | "contract" | "service" | "executor", id: string) {
    if (!window.confirm("Удалить запись?")) return;
    const res = await fetch("/api/management/finance/dictionaries", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, id }),
    });
    if (res.ok) await loadAll();
  }

  const [pbQuery, setPbQuery] = useState("");
  const [pbBusy, setPbBusy] = useState(false);

  async function pbLookup() {
    if (!pbQuery.trim() || pbBusy) return;
    setPbBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/management/finance/pb-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: pbQuery.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Не удалось найти организацию");
        return;
      }
      const item = data.item ?? {};
      setCpForm((cur) => ({
        ...cur,
        name: item.name || cur.name,
        kind: item.kind || cur.kind,
        inn: item.inn || cur.inn,
        kpp: item.kind === "ЮЛ" ? item.kpp || cur.kpp : "",
        ogrn: item.ogrn || cur.ogrn,
        regDate: item.regDate || cur.regDate,
        address: item.address || cur.address,
        active: item.active !== false,
      }));
      setNotice(`Данные загружены из «Прозрачного бизнеса»: ${item.name}${item.statusText ? ` — ${item.statusText}` : ""}${item.matches > 1 ? ` (найдено совпадений: ${item.matches}, взято первое)` : ""}`);
    } catch {
      setError("Сервис «Прозрачный бизнес» недоступен");
    } finally {
      setPbBusy(false);
    }
  }

  async function uploadContractScan(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("scope", "company");
    const res = await fetch("/api/files", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Не удалось загрузить скан договора");
      return;
    }
    setContractForm((cur) => ({ ...cur, scanFileId: data.id, scanName: data.name }));
  }

  // auto-apply the contract when it is the only one with this customer
  useEffect(() => {
    if (!editingRecord || editingRecord.contractId) return;
    const customerId = editingRecord.customerId;
    const customerName = editingRecord.customer;
    if (!customerId && !customerName) return;
    const matches = contracts.filter((c) => (customerId && c.customerId === customerId) || (customerName && c.customer === customerName));
    if (matches.length === 1) applyContractToEditing(matches[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingRecord?.id, editingRecord?.customerId, editingRecord?.customer]);

  const hrPosition = ((user as { hr_position?: string } | null)?.hr_position ?? "").toLowerCase();
  const isOwnerOrUnknown = !hrPosition || hrPosition.includes("владелец");
  const canSeeDeclarantBlock = isOwnerOrUnknown || hrPosition.includes("декларант") || hrPosition.includes("бухгалтер") || hrPosition.includes("руководитель");
  const canSeeAccountantBlock = isOwnerOrUnknown || hrPosition.includes("бухгалтер") || hrPosition.includes("руководитель");
  const canSeeProfitAndBkt = isOwnerOrUnknown || hrPosition.includes("руководитель");

  if (loading || !user) return <LoadingScreen />;

  const editingSlices = editingRecord
    ? computeRecordSlices({
        totalRub: Number(editingRecord.totalRub || 0),
        paymentStatus: (editingRecord.paymentStatus ?? "Не оплачен") as "Оплачен" | "Не оплачен",
        taxDt: Number(editingRecord.taxDt || 0),
        bktPaid: Number(editingRecord.bktPaid || 0),
        bktUnpaid: Number(editingRecord.bktUnpaid || 0),
        rebillLines: editingRecord.rebillLines ?? [],
      })
    : null;

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-[1600px] p-4 md:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Управление</p>
            <h1 className="text-2xl font-bold text-slate-900">Финансы — управленческий учёт</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-white p-1">
              <button type="button" onClick={() => setTab("cost")} className={cn("cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition", tab === "cost" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
                Расчёт стоимости (ДТ)
              </button>
              <button type="button" onClick={() => setTab("payroll")} className={cn("cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition", tab === "payroll" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
                Зарплата сотрудникам
              </button>
              <button type="button" onClick={() => setTab("expenses")} className={cn("cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition", tab === "expenses" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
                Расходы
              </button>
              <button type="button" onClick={() => setTab("dictionaries")} className={cn("cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition", tab === "dictionaries" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
                Справочники
              </button>
            </div>
          </div>
        </div>

        {notice && (
          <div className="mb-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer text-xs underline">Скрыть</button>
          </div>
        )}
        {error && (
          <div className="mb-3 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer text-xs underline">Скрыть</button>
          </div>
        )}

        {forbidden ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            <p className="font-semibold">Нет доступа к разделу «Финансы»</p>
            <p className="mt-1 text-amber-800">Раздел «Управление» открыт только для руководителей и администраторов компании.</p>
          </div>
        ) : tab === "payroll" ? (
          <PayrollTab executors={executors} employees={employees} />
        ) : tab === "expenses" ? (
          <ExpensesTab counterparties={counterparties} />
        ) : tab === "cost" ? (
          <>
            {/* Director Finance Summary Bar (paid / unpaid) */}
            <div className="mb-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="grid grid-cols-2 gap-2 border-b border-emerald-100 bg-emerald-50/70 px-4 py-2.5 text-xs sm:grid-cols-4 lg:grid-cols-9">
                <div className="font-semibold text-emerald-800">Оплачено</div>
                <div><span className="text-slate-500">ДТ:</span> <span className="font-semibold text-slate-900">{formatMoney(totals.paid.dt)} ₽</span></div>
                <div><span className="text-slate-500">Услуги исх.:</span> <span className="font-semibold">{formatMoney(totals.paid.servicesOut)} ₽</span></div>
                <div><span className="text-slate-500">Услуги вх.:</span> <span className="font-semibold">{formatMoney(totals.paid.servicesIn)} ₽</span></div>
                <div><span className="text-slate-500">Налог ДТ:</span> <span className="font-semibold">{formatMoney(totals.paid.taxDt)} ₽</span></div>
                <div><span className="text-slate-500">Налог усл.:</span> <span className="font-semibold">{formatMoney(totals.paid.taxServices)} ₽</span></div>
                {canSeeProfitAndBkt && <div><span className="text-slate-500">БКТ:</span> <span className="font-semibold">{formatMoney(totals.paid.bkt)} ₽</span></div>}
                <div><span className="text-slate-500">Прочие:</span> <span className="font-semibold">{formatMoney(totals.paid.other)} ₽</span></div>
                {canSeeProfitAndBkt && <div><span className="text-emerald-700">Прибыль:</span> <span className="font-bold text-emerald-800">{formatMoney(totals.paid.profit)} ₽</span></div>}
              </div>
              <div className="grid grid-cols-2 gap-2 bg-rose-50/60 px-4 py-2.5 text-xs sm:grid-cols-4 lg:grid-cols-9">
                <div className="font-semibold text-rose-800">Не оплачено</div>
                <div><span className="text-slate-500">ДТ:</span> <span className="font-semibold text-slate-900">{formatMoney(totals.unpaid.dt)} ₽</span></div>
                <div><span className="text-slate-500">Услуги исх.:</span> <span className="font-semibold">{formatMoney(totals.unpaid.servicesOut)} ₽</span></div>
                <div><span className="text-slate-500">Услуги вх.:</span> <span className="font-semibold">{formatMoney(totals.unpaid.servicesIn)} ₽</span></div>
                <div><span className="text-slate-500">Налог ДТ:</span> <span className="font-semibold">{formatMoney(totals.unpaid.taxDt)} ₽</span></div>
                <div><span className="text-slate-500">Налог усл.:</span> <span className="font-semibold">{formatMoney(totals.unpaid.taxServices)} ₽</span></div>
                {canSeeProfitAndBkt && <div><span className="text-slate-500">БКТ:</span> <span className="font-semibold">{formatMoney(totals.unpaid.bkt)} ₽</span></div>}
                <div><span className="text-slate-500">Прочие:</span> <span className="font-semibold">{formatMoney(totals.unpaid.other)} ₽</span></div>
                {canSeeProfitAndBkt && <div><span className="text-rose-700">Прибыль:</span> <span className="font-bold text-rose-800">{formatMoney(totals.unpaid.profit)} ₽</span></div>}
              </div>
            </div>

            {/* Toolbar */}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Button onClick={() => setEditingRecord(emptyRecord())}>
                <Plus className="mr-1.5 h-4 w-4" /> Новая ДТ
              </Button>
              <Button variant="outline" onClick={() => void syncFromTasks()} title="Импортировать ДТ из стикеров на карточках задач">
                <RefreshCw className="mr-1.5 h-4 w-4" /> Подтянуть ДТ из задач
              </Button>
              <button
                type="button"
                onClick={() => void exportExcel()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                title={selectedIds.size ? `Выгрузить выбранные строки (${selectedIds.size})` : "Выгрузить все записи"}
              >
                <Download className="h-4 w-4 text-emerald-600" /> Экспорт Excel{selectedIds.size ? ` (${selectedIds.size})` : ""}
              </button>
              <Button variant="outline" onClick={() => excelInputRef.current?.click()}>
                <Upload className="mr-1.5 h-4 w-4 text-blue-600" /> Импорт оплат Excel
              </Button>
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void importExcel(file);
                }}
              />

            </div>

            {/* Filters row — single line, scrollable horizontally on narrow screens */}
            <div className="mb-4 flex flex-wrap items-center gap-2 pb-1">
              <div className="relative w-56 shrink-0">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по ДТ, заказчику, счёту..." className="h-9 pl-8" />
              </div>

              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="h-9 shrink-0 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-700">
                <option value="all">Все статусы</option>
                <option value="Не оплачен">Не оплачен</option>
                <option value="Оплачен">Оплачен</option>
              </select>

              <MultiFilter label="Все исполнители" title="Фильтр по исполнителю (из договора записи) — можно выбрать несколько" options={executors.map((x) => ({ value: x.id, label: x.name }))} selected={executorFilter} onChange={setExecutorFilter} />

              <MultiFilter label="Все заказчики" title="Фильтр по заказчику — можно выбрать несколько" options={customerOptions.map((c) => ({ value: c, label: c }))} selected={customerFilter} onChange={setCustomerFilter} />
              <MultiFilter label="Все договоры" title="Фильтр по договору — можно выбрать несколько" options={[...new Set(contracts.map((c) => c.contractNumber).filter(Boolean))].map((n) => ({ value: n, label: `Дог. ${n}` }))} selected={contractFilterArr} onChange={setContractFilterArr} />

              <MultiFilter label="Все метки" title="Фильтр по меткам из перечней — можно выбрать несколько" options={markOptions.map((t) => ({ value: t, label: t }))} selected={markFilter} onChange={setMarkFilter} />

              <div className="flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5">
                <button type="button" onClick={() => setViewMode("kanban")} className={cn("flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium", viewMode === "kanban" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
                  <Kanban className="h-3.5 w-3.5" /> Канбан
                </button>
                <button type="button" onClick={() => setViewMode("table")} className={cn("flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium", viewMode === "table" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
                  <Table2 className="h-3.5 w-3.5" /> Таблица
                </button>
                {canSeeProfitAndBkt && (
                  <button type="button" onClick={() => setViewMode("charts")} className={cn("flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium", viewMode === "charts" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
                    <BarChart3 className="h-3.5 w-3.5" /> Диаграммы
                  </button>
                )}
              </div>
              {(viewMode === "table" || viewMode === "charts") && (
                <GroupByDropdown value={groupMode} onChange={setGroupMode} tree={groupTree} />
              )}
            </div>

            {viewMode === "charts" && canSeeProfitAndBkt ? (
              <FinanceCharts records={filteredRecords} />
            ) : viewMode === "kanban" ? (
              <div className="grid gap-4 md:grid-cols-3">
                {FINANCE_STAGES.map((stage) => {
                  const stageRecords = filteredRecords.filter((r) => r.stage === stage.id);
                  const stageSum = stageRecords.reduce((acc, r) => acc + Number(r.totalRub || 0), 0);
                  return (
                    <div
                      key={stage.id}
                      onDragOver={(e: DragEvent) => {
                        e.preventDefault();
                        setDropStage(stage.id);
                      }}
                      onDragLeave={() => setDropStage(null)}
                      onDrop={(e: DragEvent) => {
                        e.preventDefault();
                        setDropStage(null);
                        const id = e.dataTransfer.getData("text/plain") || draggingId;
                        if (id) void moveStage(id, stage.id);
                        setDraggingId(null);
                      }}
                      className={cn(
                        "flex min-h-[calc(100vh-16rem)] flex-col rounded-xl border border-slate-200 bg-slate-100/70 p-3 transition",
                        dropStage === stage.id && "ring-2 ring-blue-400 bg-blue-50/40",
                      )}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stage.accent }} />
                          <h2 className="text-sm font-semibold text-slate-800">{stage.title}</h2>
                          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-500">{stageRecords.length}</span>
                        </div>
                        <span className="text-xs font-semibold text-slate-600">{formatMoney(stageSum)} ₽</span>
                      </div>

                      <div className="space-y-2.5">
                        {stageRecords.map((rec) => {
                          const slices = computeRecordSlices(rec);
                          return (
                            <div
                              key={rec.id}
                              draggable
                              onDragStart={(e) => {
                                setDraggingId(rec.id);
                                e.dataTransfer.setData("text/plain", rec.id);
                              }}
                              onDragEnd={() => {
                                setDraggingId(null);
                                setDropStage(null);
                              }}
                              onClick={() => setEditingRecord({ ...rec, declarantName: rec.declarantName || rec.declarantSuggestion || "", contractId: rec.contractId || rec.contractSuggestion || null, rebillLines: rec.rebillLines.map((l) => ({ ...l })) })}
                              className="cursor-pointer rounded-xl border border-slate-200 bg-white p-3 shadow-xs transition hover:border-blue-300 hover:shadow-md"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-mono text-xs font-semibold text-slate-900">{rec.dtNumber || "Без номера ДТ"}</span>
                                <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", rec.paymentStatus === "Оплачен" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700")}>
                                  {rec.paymentStatus}
                                </span>
                              </div>
                              <p className="mt-1 text-sm font-medium text-slate-800">{rec.customer || "Заказчик не указан"}</p>
                              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                <span className="rounded bg-slate-100 px-1.5 py-0.5">Тов.: {rec.goodsCount}</span>
                                {rec.contractNumber && <span className="rounded bg-teal-50 px-1.5 py-0.5 text-teal-700">Дог. {rec.contractNumber}</span>}
                                {rec.invoiceNumber && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700">Счёт №{rec.invoiceNumber}</span>}
                                {rec.declarantName && <span className="rounded bg-slate-100 px-1.5 py-0.5">{rec.declarantName}</span>}
                                {executorOf(rec) && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800" title={`Исполнитель по договору: ${executorOf(rec)}`}>{executorOf(rec)}</span>}
                                {rec.taskId && rec.projectId && (
                                  <Link
                                    href={`/projects/${rec.projectId}?task=${rec.taskId}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700 hover:underline"
                                  >
                                    Задача <ExternalLink className="h-2.5 w-2.5" />
                                  </Link>
                                )}
                                {rec.taskId && (
                                  <button
                                    type="button"
                                    aria-label="Открыть чат задачи"
                                    title="Чат задачи"
                                    onClick={(e) => { e.stopPropagation(); openTaskChat(rec); }}
                                    className="inline-flex cursor-pointer items-center rounded bg-teal-50 px-1.5 py-0.5 text-teal-700 hover:bg-teal-100"
                                  >
                                    <MessageCircle className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                              <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                                <span className="font-semibold text-slate-900">Итого: {formatMoney(rec.totalRub)} ₽</span>
                                {canSeeProfitAndBkt && (
                                  <span className={cn("font-semibold", slices.totalProfit >= 0 ? "text-emerald-700" : "text-rose-700")}>
                                    Прибыль: {formatMoney(slices.totalProfit)} ₽
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {stageRecords.length === 0 && (
                          <div className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400">
                            Перетащите карточку ДТ сюда
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Номер ДТ</th>
                      <th className="px-3 py-2.5">Заказчик</th>
                      <th className="px-3 py-2.5 text-center">Тов.</th>
                      <th className="px-3 py-2.5">Декларант</th>
                      <th className="px-3 py-2.5">Договор / Счёт</th>
                      <th className="px-3 py-2.5 text-right">Итого, ₽</th>
                      {canSeeProfitAndBkt && <th className="px-3 py-2.5 text-right">БКТ, ₽</th>}
                      {canSeeProfitAndBkt && <th className="px-3 py-2.5 text-right">Прибыль, ₽</th>}
                      <th className="px-3 py-2.5">Статус</th>
                      <th className="px-3 py-2.5">Задача</th>
                      <th className="px-3 py-2.5 text-center" title="Выбор строк для выгрузки в Excel">
                        <input
                          type="checkbox"
                          aria-label="Выбрать все строки"
                          className="cursor-pointer accent-blue-600"
                          checked={filteredRecords.length > 0 && filteredRecords.every((r) => selectedIds.has(r.id))}
                          onChange={() => toggleSelectGroup(filteredRecords.map((r) => r.id))}
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tableRows.map((item) => {
                      if (item.type === "group") {
                        const allIn = item.ids.every((id) => selectedIds.has(id));
                        return (
                          <tr key={`group-${item.key}`} className="bg-slate-100/80">
                            <td colSpan={10} className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                              {item.label} · {item.ids.length} шт.
                            </td>
                            <td className="px-3 py-1.5 text-center">
                              <input
                                type="checkbox"
                                aria-label={`Выбрать группу ${item.label}`}
                                className="cursor-pointer accent-blue-600"
                                checked={allIn}
                                onClick={(e) => e.stopPropagation()}
                                onChange={() => toggleSelectGroup(item.ids)}
                              />
                            </td>
                          </tr>
                        );
                      }
                      const rec = item.rec;
                      const slices = computeRecordSlices(rec);
                      return (
                        <tr
                          key={rec.id}
                          onClick={() => setEditingRecord({ ...rec, declarantName: rec.declarantName || rec.declarantSuggestion || "", contractId: rec.contractId || rec.contractSuggestion || null, rebillLines: rec.rebillLines.map((l) => ({ ...l })) })}
                          className={cn("cursor-pointer transition hover:bg-blue-50/40", selectedIds.has(rec.id) && "bg-blue-50/70")}
                        >
                          <td className="px-3 py-2.5 font-mono font-medium text-slate-900">{rec.dtNumber || "—"}</td>
                          <td className="px-3 py-2.5 font-medium text-slate-800">{rec.customer || "—"}</td>
                          <td className="px-3 py-2.5 text-center">{rec.goodsCount}</td>
                          <td className="px-3 py-2.5 text-slate-600">{rec.declarantName || "—"}</td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {rec.contractNumber ? `Дог. ${rec.contractNumber}` : ""}
                            {rec.invoiceNumber ? ` · Сч. ${rec.invoiceNumber}` : ""}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold">{formatMoney(rec.totalRub)}</td>
                          {canSeeProfitAndBkt && <td className="px-3 py-2.5 text-right text-slate-600">{formatMoney(slices.totalBkt)}</td>}
                          {canSeeProfitAndBkt && (
                            <td className={cn("px-3 py-2.5 text-right font-semibold", slices.totalProfit >= 0 ? "text-emerald-700" : "text-rose-700")}>
                              {formatMoney(slices.totalProfit)}
                            </td>
                          )}
                          <td className="px-3 py-2.5">
                            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", rec.paymentStatus === "Оплачен" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700")}>
                              {rec.paymentStatus}
                            </span>
                          </td>
                          <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                            {rec.taskId && rec.projectId ? (
                              <span className="inline-flex items-center gap-2">
                                <Link href={`/projects/${rec.projectId}?task=${rec.taskId}`} className="inline-flex items-center gap-1 text-blue-600 hover:underline">
                                  Открыть <ExternalLink className="h-3 w-3" />
                                </Link>
                                <button type="button" aria-label="Чат задачи" title="Чат задачи" onClick={() => openTaskChat(rec)} className="cursor-pointer text-teal-600 hover:text-teal-800">
                                  <MessageCircle className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            ) : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Выбрать ДТ ${rec.dtNumber}`}
                              className="cursor-pointer accent-blue-600"
                              checked={selectedIds.has(rec.id)}
                              onChange={() => toggleSelect(rec.id)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                    {filteredRecords.length === 0 && (
                      <tr>
                        <td colSpan={11} className="px-4 py-10 text-center text-sm text-slate-400">
                          {busy ? "Загрузка..." : "Записей пока нет — создайте ДТ вручную или нажмите «Подтянуть ДТ из задач»"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {filteredRecords.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-semibold">
                        <td colSpan={canSeeProfitAndBkt ? 11 : 9} className="px-3 py-2.5 text-slate-700">
                          Итого по выборке — Итого, ₽: <b>{formatMoney(filteredRecords.reduce((a, r) => a + r.totalRub, 0))}</b>
                          {canSeeProfitAndBkt && <>
                            {" · "}БКТ, ₽: <b>{formatMoney(filteredRecords.reduce((a, r) => a + computeRecordSlices(r).totalBkt, 0))}</b>
                            {" · "}Прибыль, ₽: <b className={filteredRecords.reduce((a, r) => a + computeRecordSlices(r).totalProfit, 0) >= 0 ? "text-emerald-700" : "text-rose-700"}>{formatMoney(filteredRecords.reduce((a, r) => a + computeRecordSlices(r).totalProfit, 0))}</b>
                          </>}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </>
        ) : (
          /* Dictionaries Tab */
          <div className="space-y-4">
            <div className="flex gap-2">
              {([
                ["counterparties", `Контрагенты (${counterparties.length})`],
                ["contracts", `Договоры (${contracts.length})`],
                ["services", `Услуги (${services.length})`],
                ["executors", `Исполнители (${executors.length})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDictTab(key)}
                  className={cn("cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium transition", dictTab === key ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}
                >
                  {label}
                </button>
              ))}
            </div>

            {dictTab === "counterparties" && (
              <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
                <form onSubmit={(e) => void saveDictionary("counterparty", e)} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-semibold text-slate-900">{cpForm.id ? "Редактировать контрагента" : "Новый контрагент"}</h3>
                  <div>
                    <Label>Автозаполнение из «Прозрачного бизнеса»</Label>
                    <div className="flex gap-1.5">
                      <Input value={pbQuery} onChange={(e) => setPbQuery(e.target.value)} placeholder="ИНН, КПП, ОГРН или название" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void pbLookup(); } }} />
                      <Button type="button" variant="outline" size="sm" onClick={() => void pbLookup()} disabled={pbBusy || !pbQuery.trim()} title="Найти и заполнить карточку" className="shrink-0 px-2.5">
                        <Search className="h-4 w-4" />
                      </Button>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{pbBusy ? "Запрос к pb.nalog.ru..." : "Заполнит наименование, ИНН, КПП, ОГРН, дату регистрации, адрес и статус."}</p>
                  </div>
                  <div><Label>Наименование *</Label><Input required value={cpForm.name} onChange={(e) => setCpForm({ ...cpForm, name: e.target.value })} placeholder="ООО «Ромашка»" /></div>
                  <div>
                    <Label>Тип контрагента</Label>
                    <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      {(["ЮЛ", "ИП", "ФЛ"] as const).map((kind) => (
                        <button key={kind} type="button" onClick={() => setCpForm({ ...cpForm, kind, kpp: kind === "ЮЛ" ? cpForm.kpp : "" })}
                          className={cn("flex-1 cursor-pointer rounded-md px-2 py-1 text-xs font-medium", cpForm.kind === kind ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100")}
                          title={kind === "ЮЛ" ? "Юридическое лицо" : kind === "ИП" ? "Индивидуальный предприниматель" : "Физическое лицо"}>
                          {kind}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label>ИНН</Label><Input value={cpForm.inn} onChange={(e) => setCpForm({ ...cpForm, inn: e.target.value })} placeholder={cpForm.kind === "ЮЛ" ? "10 цифр" : "12 цифр"} /></div>
                    {cpForm.kind === "ЮЛ"
                      ? <div><Label>КПП</Label><Input value={cpForm.kpp} onChange={(e) => setCpForm({ ...cpForm, kpp: e.target.value })} placeholder="9 цифр" /></div>
                      : cpForm.kind === "ИП"
                        ? <div><Label>Дата регистр.</Label><Input type="date" value={cpForm.regDate} onChange={(e) => setCpForm({ ...cpForm, regDate: e.target.value })} /></div>
                        : <div />}
                  </div>
                  {cpForm.kind !== "ФЛ" && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label>{cpForm.kind === "ИП" ? "ОГРНИП (15 цифр)" : "ОГРН (13 цифр)"}</Label>
                        <Input value={cpForm.ogrn} onChange={(e) => setCpForm({ ...cpForm, ogrn: e.target.value.replace(/\D/g, "").slice(0, 15) })} inputMode="numeric" placeholder={cpForm.kind === "ИП" ? "15 цифр" : "13 цифр"} />
                      </div>
                      {cpForm.kind === "ЮЛ" && <div><Label>Дата регистр.</Label><Input type="date" value={cpForm.regDate} onChange={(e) => setCpForm({ ...cpForm, regDate: e.target.value })} /></div>}
                    </div>
                  )}
                  <div><Label>Адрес</Label><Input value={cpForm.address} onChange={(e) => setCpForm({ ...cpForm, address: e.target.value })} placeholder="Юридический/Фактический адрес" /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label>Email</Label><Input type="email" value={cpForm.email} onChange={(e) => setCpForm({ ...cpForm, email: e.target.value })} placeholder="info@romashka.ru" /></div>
                    <div><Label>Сайт</Label><Input value={cpForm.site} onChange={(e) => setCpForm({ ...cpForm, site: e.target.value })} placeholder="example.ru" /></div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={cpForm.active} onChange={(e) => setCpForm({ ...cpForm, active: e.target.checked })} className="h-4 w-4 rounded border-slate-300" />
                    Действующая организация
                  </label>
                  <div>
                    <Label>Цвет контрагента</Label>
                    <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 p-2">
                      <button type="button" onClick={() => setCpForm({ ...cpForm, color: "" })} title="Без цвета"
                        className={cn("h-6 w-6 cursor-pointer rounded-full border border-slate-300 bg-white text-center text-[10px] leading-5 text-slate-400", !cpForm.color && "ring-2 ring-blue-500")}>✕</button>
                      {counterpartyColorRows.flat().map((color) => (
                        <button key={color} type="button" onClick={() => setCpForm({ ...cpForm, color })} title={color}
                          className={cn("h-6 w-6 cursor-pointer rounded-full border border-black/10", cpForm.color === color && "ring-2 ring-blue-500 ring-offset-1")}
                          style={{ backgroundColor: color }} />
                      ))}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">Задачи с этим заказчиком будут перекрашиваться в выбранный цвет.</p>
                  </div>
                  <div>
                    <Label>Представители контрагента</Label>
                    <div className="space-y-2">
                      {cpForm.persons.map((person, idx) => (
                        <div key={idx} className="rounded-lg border border-slate-200 p-2">
                          <div className="mb-1 flex items-center justify-between">
                            <span className="text-[10px] font-semibold uppercase text-slate-400">Представитель {idx + 1}</span>
                            <button type="button" onClick={() => setCpForm({ ...cpForm, persons: cpForm.persons.filter((_, i) => i !== idx) })} className="cursor-pointer text-rose-500 hover:text-rose-700" title="Убрать представителя">×</button>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <Input value={person.fullName} onChange={(e) => setCpForm({ ...cpForm, persons: cpForm.persons.map((pp, i) => i === idx ? { ...pp, fullName: e.target.value } : pp) })} placeholder="ФИО" className="h-7 text-xs" />
                            <Input value={person.position} onChange={(e) => setCpForm({ ...cpForm, persons: cpForm.persons.map((pp, i) => i === idx ? { ...pp, position: e.target.value } : pp) })} placeholder="Должность" className="h-7 text-xs" />
                            <Input value={person.phone} onChange={(e) => setCpForm({ ...cpForm, persons: cpForm.persons.map((pp, i) => i === idx ? { ...pp, phone: e.target.value } : pp) })} placeholder="Телефон" className="h-7 text-xs" />
                            <Input value={person.email} onChange={(e) => setCpForm({ ...cpForm, persons: cpForm.persons.map((pp, i) => i === idx ? { ...pp, email: e.target.value } : pp) })} placeholder="Email" className="h-7 text-xs" />
                          </div>
                        </div>
                      ))}
                      <Button type="button" variant="outline" size="sm" onClick={() => setCpForm({ ...cpForm, persons: [...cpForm.persons, { fullName: "", position: "", phone: "", email: "" }] })}>+ Добавить представителя</Button>
                    </div>
                  </div>
                  <div><Label>Телефон контрагента</Label><Input value={cpForm.contacts} onChange={(e) => setCpForm({ ...cpForm, contacts: e.target.value })} /></div>
                  <div><Label>Примечание</Label><Input value={cpForm.note} onChange={(e) => setCpForm({ ...cpForm, note: e.target.value })} /></div>
                  <div className="flex gap-2">
                    <Button type="submit" className="flex-1">{cpForm.id ? "Сохранить" : "Добавить"}</Button>
                    {cpForm.id && <Button type="button" variant="outline" onClick={() => setCpForm(emptyCpForm)}>Отмена</Button>}
                  </div>
                </form>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
                      <tr><th className="px-3 py-2">Наименование</th><th className="px-3 py-2">ИНН / КПП</th><th className="px-3 py-2">Контакты</th><th className="px-3 py-2 w-20" /></tr>
                    </thead>
                    <tbody className="divide-y">
                      {counterparties.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium text-slate-900">
                            <div className="flex items-center gap-1.5">
                              {c.color ? <span className="h-3 w-3 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: c.color }} title={`Цвет ${c.color}`} /> : null}
                              <span>{c.name}</span>
                              {c.kind && c.kind !== "ЮЛ" ? <span className="rounded bg-slate-100 px-1 text-[9px] font-semibold text-slate-500">{c.kind}</span> : null}
                              {c.active === false ? <span className="rounded bg-rose-100 px-1 text-[9px] font-semibold text-rose-600" title="Организация ликвидирована или прекратила деятельность">не действует</span> : null}
                            </div>
                            {(c.persons ?? []).length > 0 && (
                              <span className="mt-0.5 block text-[10px] font-normal text-slate-400">
                                {(c.persons ?? []).map((pp) => pp.fullName).filter(Boolean).join(", ")}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600">
                            {c.inn}{c.kpp ? ` / ${c.kpp}` : ""}
                            {c.ogrn ? <span className="block text-[10px] text-slate-400" title={c.kind === "ИП" ? "ОГРНИП" : "ОГРН"}>ОГРН {c.ogrn}</span> : null}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {[c.contacts, c.email].filter(Boolean).join(" · ") || "—"}
                            {(c.persons ?? []).filter((pp) => pp.phone || pp.email).map((pp, i) => (
                              <span key={i} className="block text-[10px] text-slate-400" title={pp.position || undefined}>{pp.fullName}: {[pp.phone, pp.email].filter(Boolean).join(" · ")}</span>
                            ))}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button type="button" onClick={() => setCpForm({
                              id: c.id, name: c.name, kind: c.kind ?? "ЮЛ", inn: c.inn, kpp: c.kpp, ogrn: c.ogrn ?? "",
                              address: c.address ?? "", email: c.email ?? "", regDate: c.regDate ?? "", site: c.site ?? "",
                              color: c.color ?? "", active: c.active ?? true, persons: (c.persons ?? []).map((pp) => ({ fullName: pp.fullName ?? "", position: pp.position ?? "", phone: pp.phone ?? "", email: pp.email ?? "" })),
                              contacts: c.contacts, note: c.note,
                            })} className="mr-2 cursor-pointer text-blue-600 hover:underline">Изм.</button>
                            <button type="button" onClick={() => void deleteDictionary("counterparty", c.id)} className="cursor-pointer text-rose-600 hover:underline">Удал.</button>
                          </td>
                        </tr>
                      ))}
                      {counterparties.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">Контрагентов пока нет</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {dictTab === "contracts" && (
              <div className="grid gap-4 lg:grid-cols-[400px_1fr]">
                <form onSubmit={(e) => void saveDictionary("contract", e)} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-semibold text-slate-900">{contractForm.id ? "Редактировать договор" : "Новый договор"}</h3>
                  <div>
                    <Label>Исполнитель (из справочника)</Label>
                    <select
                      value={contractForm.executorId}
                      onChange={(e) => {
                        const ex = executors.find((x) => x.id === e.target.value);
                        setContractForm({ ...contractForm, executorId: e.target.value, executor: ex ? ex.name : "", executorTouched: true });
                      }}
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm"
                    >
                      <option value="">— не выбран —</option>
                      {executors.map((x) => <option key={x.id} value={x.id}>{x.name}{x.isDefault ? " (по умолчанию)" : ""}</option>)}
                    </select>
                  </div>
                  <div>
                    <Label>Заказчик (из справочника)</Label>
                    <select
                      value={contractForm.customerId}
                      onChange={(e) => {
                        const cp = counterparties.find((c) => c.id === e.target.value);
                        const firstPerson = (cp?.persons ?? []).find((pp) => pp.fullName.trim());
                        setContractForm({
                          ...contractForm,
                          customerId: e.target.value,
                          customer: cp ? cp.name : contractForm.customer,
                          customerInn: cp ? cp.inn : contractForm.customerInn,
                          customerKpp: cp ? cp.kpp : contractForm.customerKpp,
                          customerRepresentative: firstPerson ? firstPerson.fullName : "",
                        });
                      }}
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm"
                    >
                      <option value="">— выбрать или ввести вручную —</option>
                      {counterparties.map((c) => <option key={c.id} value={c.id}>{c.name} {c.inn ? `(ИНН ${c.inn})` : ""}</option>)}
                    </select>
                  </div>
                  {contractForm.customerId && (() => {
                    const cp = counterparties.find((c) => c.id === contractForm.customerId);
                    const persons = (cp?.persons ?? []).filter((pp) => pp.fullName.trim());
                    return (
                      <div>
                        <Label>Представитель Заказчика</Label>
                        <select
                          value={contractForm.customerRepresentative}
                          onChange={(e) => setContractForm({ ...contractForm, customerRepresentative: e.target.value })}
                          className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm"
                        >
                          <option value="">{persons.length ? "— не выбран —" : "Нет менеджера"}</option>
                          {persons.map((pp) => <option key={pp.fullName} value={pp.fullName}>{pp.fullName}{pp.position ? ` (${pp.position})` : ""}</option>)}
                          {contractForm.customerRepresentative && !persons.some((pp) => pp.fullName === contractForm.customerRepresentative) && (
                            <option value={contractForm.customerRepresentative}>{contractForm.customerRepresentative} (не в списке)</option>
                          )}
                        </select>
                      </div>
                    );
                  })()}
                  <div><Label>Заказчик (текст)</Label><Input value={contractForm.customer} onChange={(e) => setContractForm({ ...contractForm, customer: e.target.value })} /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label>Номер договора</Label><Input value={contractForm.contractNumber} onChange={(e) => setContractForm({ ...contractForm, contractNumber: e.target.value })} /></div>
                    <div><Label>Дата договора</Label><Input type="date" value={contractForm.contractDate} onChange={(e) => setContractForm({ ...contractForm, contractDate: e.target.value })} /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label>Ставка за ДТ, ₽</Label><Input type="number" min={0} value={contractForm.rateDt} onChange={(e) => setContractForm({ ...contractForm, rateDt: Number(e.target.value || 0) })} /></div>
                    <div><Label>Ставка доп. тов., ₽</Label><Input type="number" min={0} value={contractForm.rateExtra} onChange={(e) => setContractForm({ ...contractForm, rateExtra: Number(e.target.value || 0) })} /></div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <Paperclip className="h-3.5 w-3.5" /> {contractForm.scanName ? `Скан: ${contractForm.scanName}` : "Прикрепить скан договора"}
                      <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadContractScan(f); }} />
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" className="flex-1">{contractForm.id ? "Сохранить" : "Добавить"}</Button>
                    {contractForm.id && <Button type="button" variant="outline" onClick={() => setContractForm({ id: "", executor: "", executorId: "", executorTouched: false, customer: "", customerRepresentative: "", customerId: "", customerInn: "", customerKpp: "", contractNumber: "", contractDate: "", rateDt: 0, rateExtra: 0, brokerProcessing: false, dtExpenses: 0, scanFileId: null, scanName: null })}>Отмена</Button>}
                  </div>
                </form>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
                      <tr><th className="px-3 py-2">Заказчик</th><th className="px-3 py-2">№ / Дата</th><th className="px-3 py-2 text-right">Ставка ДТ</th><th className="px-3 py-2 text-right">Доп. тов.</th><th className="px-3 py-2">Скан</th><th className="px-3 py-2 w-20" /></tr>
                    </thead>
                    <tbody className="divide-y">
                      {contracts.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium text-slate-900">{c.customer || "—"}</td>
                          <td className="px-3 py-2">{c.contractNumber || "—"}{c.contractDate ? ` от ${formatDateRu(c.contractDate)}` : ""}</td>
                          <td className="px-3 py-2 text-right font-semibold">{formatMoney(c.rateDt)} ₽</td>
                          <td className="px-3 py-2 text-right">{formatMoney(c.rateExtra)} ₽</td>
                          <td className="px-3 py-2">
                            {c.scanFileId ? <a href={`/api/files/${c.scanFileId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline"><FileText className="h-3.5 w-3.5" /> Скан</a> : "—"}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button type="button" onClick={() => {
                              const savedRep = (c as { customerRepresentative?: string }).customerRepresentative ?? "";
                              setContractForm({ id: c.id, executor: c.executor, executorId: c.executorId ?? "", executorTouched: true, customer: c.customer, customerRepresentative: savedRep, customerId: c.customerId ?? "", customerInn: c.customerInn, customerKpp: c.customerKpp, contractNumber: c.contractNumber, contractDate: c.contractDate ?? "", rateDt: c.rateDt, rateExtra: c.rateExtra, brokerProcessing: c.brokerProcessing, dtExpenses: c.dtExpenses, scanFileId: c.scanFileId, scanName: c.scanName });
                            }} className="mr-2 cursor-pointer text-blue-600 hover:underline">Изм.</button>
                            <button type="button" onClick={() => void deleteDictionary("contract", c.id)} className="cursor-pointer text-rose-600 hover:underline">Удал.</button>
                          </td>
                        </tr>
                      ))}
                      {contracts.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Договоров пока нет</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {dictTab === "services" && (
              <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
                <form onSubmit={(e) => void saveDictionary("service", e)} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-semibold text-slate-900">{serviceForm.id ? "Редактировать услугу" : "Новая услуга"}</h3>
                  <div><Label>Наименование *</Label><Input required value={serviceForm.name} onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })} placeholder="СВХ / Досмотр / Хранение" /></div>
                  <div><Label>Цена по умолчанию, ₽</Label><Input type="number" step="0.01" min={0} value={serviceForm.price} onChange={(e) => setServiceForm({ ...serviceForm, price: Number(e.target.value || 0) })} /></div>
                  <div><Label>Примечание</Label><Input value={serviceForm.note} onChange={(e) => setServiceForm({ ...serviceForm, note: e.target.value })} /></div>
                  <div className="flex gap-2">
                    <Button type="submit" className="flex-1">{serviceForm.id ? "Сохранить" : "Добавить"}</Button>
                    {serviceForm.id && <Button type="button" variant="outline" onClick={() => setServiceForm({ id: "", name: "", price: 0, note: "" })}>Отмена</Button>}
                  </div>
                </form>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
                      <tr><th className="px-3 py-2">Наименование</th><th className="px-3 py-2 text-right">Цена, ₽</th><th className="px-3 py-2">Примечание</th><th className="px-3 py-2 w-20" /></tr>
                    </thead>
                    <tbody className="divide-y">
                      {services.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium text-slate-900">{s.name}</td>
                          <td className="px-3 py-2 text-right font-semibold">{formatMoney(s.price)} ₽</td>
                          <td className="px-3 py-2 text-slate-600">{s.note || "—"}</td>
                          <td className="px-3 py-2 text-right">
                            <button type="button" onClick={() => setServiceForm({ id: s.id, name: s.name, price: s.price, note: s.note })} className="mr-2 cursor-pointer text-blue-600 hover:underline">Изм.</button>
                            <button type="button" onClick={() => void deleteDictionary("service", s.id)} className="cursor-pointer text-rose-600 hover:underline">Удал.</button>
                          </td>
                        </tr>
                      ))}
                      {services.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">Услуг пока нет</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {dictTab === "executors" && (
              <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
                <form onSubmit={(e) => void saveDictionary("executor", e)} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-semibold text-slate-900">{exForm.id ? "Редактировать исполнителя" : "Новый исполнитель"}</h3>
                  <div><Label>Наименование *</Label><Input required value={exForm.name} onChange={(e) => setExForm({ ...exForm, name: e.target.value })} placeholder="ООО «Наша компания»" /></div>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={exForm.isDefault} onChange={(e) => setExForm({ ...exForm, isDefault: e.target.checked })} className="h-4 w-4 rounded border-slate-300" />
                    Исполнитель по умолчанию в новых договорах
                  </label>
                  <div><Label>Примечание</Label><Input value={exForm.note} onChange={(e) => setExForm({ ...exForm, note: e.target.value })} /></div>
                  <div className="flex gap-2">
                    <Button type="submit" className="flex-1">{exForm.id ? "Сохранить" : "Добавить"}</Button>
                    {exForm.id && <Button type="button" variant="outline" onClick={() => setExForm(emptyExForm)}>Отмена</Button>}
                  </div>
                </form>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
                      <tr><th className="px-3 py-2">Наименование</th><th className="px-3 py-2">По умолчанию</th><th className="px-3 py-2">Примечание</th><th className="px-3 py-2 w-20" /></tr>
                    </thead>
                    <tbody className="divide-y">
                      {executors.map((x) => (
                        <tr key={x.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium text-slate-900">{x.name}</td>
                          <td className="px-3 py-2">{x.isDefault ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Да</span> : "—"}</td>
                          <td className="px-3 py-2 text-slate-600">{x.note || "—"}</td>
                          <td className="px-3 py-2 text-right">
                            <button type="button" onClick={() => setExForm({ id: x.id, name: x.name, isDefault: x.isDefault, note: x.note })} className="mr-2 cursor-pointer text-blue-600 hover:underline">Изм.</button>
                            <button type="button" onClick={() => void deleteDictionary("executor", x.id)} className="cursor-pointer text-rose-600 hover:underline">Удал.</button>
                          </td>
                        </tr>
                      ))}
                      {executors.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">Исполнителей пока нет</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Cost Record Editor Dialog */}
      <Dialog open={Boolean(editingRecord)} onOpenChange={(open) => { if (!open) setEditingRecord(null); }}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingRecord?.id ? `Расчёт стоимости — ${editingRecord.dtNumber || "ДТ"}` : "Новая запись расчёта стоимости"}</DialogTitle>
            <DialogDescription>Данные декларанта, расчёт бухгалтера, перевыставление услуг и итоговая прибыль.</DialogDescription>
          </DialogHeader>
          {editingRecord && (
            <form onSubmit={saveRecord} className="space-y-4 text-sm">
              {/* Declarant section */}
              {canSeeDeclarantBlock && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Данные декларанта —
                  <select
                    aria-label="Декларант"
                    value={editingRecord.declarantName ?? ""}
                    onChange={(e) => setEditingRecord({ ...editingRecord, declarantName: e.target.value })}
                    className="h-7 max-w-[13rem] cursor-pointer rounded-md border border-teal-200 bg-teal-50 px-1.5 text-xs font-bold normal-case tracking-normal text-teal-700"
                  >
                    <option value="">— не выбран —</option>
                    {employees.map((emp) => <option key={emp.id} value={emp.fullName}>{emp.fullName}</option>)}
                    {editingRecord.declarantName && !employees.some((emp) => emp.fullName === editingRecord.declarantName) ? <option value={editingRecord.declarantName}>{editingRecord.declarantName}</option> : null}
                  </select>
                </p>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)_minmax(0,1fr)]">
                  <div><Label>Номер ДТ</Label><Input value={editingRecord.dtNumber ?? ""} onChange={(e) => setEditingRecord({ ...editingRecord, dtNumber: e.target.value })} placeholder="10013160/081226/0001234" /></div>
                  <div>
                    <Label>Товаров</Label>
                    <Input
                      type="number"
                      min={0}
                      max={999}
                      className="w-16 px-2"
                      value={editingRecord.goodsCount ?? 0}
                      onChange={(e) => {
                        const nextGoods = Math.min(999, Number(e.target.value || 0));
                        setEditingRecord((cur) => {
                          if (!cur) return cur;
                          if (cur.paymentStatus !== "Оплачен" && (cur.contractId || Number(cur.extraGoodsPrice || 0) > 0)) {
                            const extraQty = Math.max(0, nextGoods - 1);
                            const mainPrice = Number(cur.mainSheetPrice || 0);
                            const extraPrice = Number(cur.extraGoodsPrice || 0);
                            return { ...cur, goodsCount: nextGoods, extraGoodsQty: extraQty, totalRub: mainPrice + extraQty * extraPrice };
                          }
                          return { ...cur, goodsCount: nextGoods };
                        });
                      }}
                    />
                  </div>
                  <div>
                    <Label>Заказчик</Label>
                    <select
                      value={editingRecord.customerId ?? ""}
                      onChange={(e) => applyCustomerToEditing(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
                    >
                      <option value="">— выбрать контрагента —</option>
                      {counterparties.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      {editingRecord.customerId && !counterparties.some((c) => c.id === editingRecord.customerId) && editingRecord.customer ? <option value={editingRecord.customerId}>{editingRecord.customer}</option> : null}
                    </select>
                  </div>
                  <div><Label>Менеджер Заказчика</Label><Input value={editingRecord.clientManager ?? ""} onChange={(e) => setEditingRecord({ ...editingRecord, clientManager: e.target.value })} /></div>
                </div>
                <div className="mt-3">
                  <Label>Примечание декларанта</Label><Input value={editingRecord.declarantNote ?? ""} onChange={(e) => setEditingRecord({ ...editingRecord, declarantNote: e.target.value })} />
                </div>
              </div>
              )}

              {/* Accountant section */}
              {canSeeAccountantBlock && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Данные бухгалтера</p>
                <div className="grid gap-3 sm:grid-cols-6">
                  <div className="sm:col-span-2">
                    <Label>Договор (подставит ставки)</Label>
                    <div className="flex items-center gap-1">
                      <div className="min-w-0 flex-1">
                        <Select value={editingRecord.contractId ?? ""} onValueChange={(value) => applyContractToEditing(value)}>
                          <SelectTrigger aria-label="Договор" className="h-9 w-full truncate [&>span]:block [&>span]:truncate [&_.contract-rates]:hidden [&_.contract-customer]:hidden">
                            <SelectValue placeholder="— выбрать договор —" />
                          </SelectTrigger>
                          <SelectContent>
                            {contracts.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                <span className="flex flex-col items-start gap-0.5 py-0.5">
                                  <span>№{c.contractNumber}{c.contractDate ? ` от ${formatDateRu(c.contractDate)}` : ""}<span className="contract-rates"> · {c.rateDt}/{c.rateExtra} ₽</span></span>
                                  <span className="contract-customer text-[10px] text-slate-400">{c.customer}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {editingRecord.contractId && (() => {
                        const selected = contracts.find((c) => c.id === editingRecord.contractId);
                        if (!selected) return null;
                        return (
                          <Popover.Root>
                            <Popover.Trigger type="button" aria-label="Данные договора" title="Наведите или нажмите — данные договора" className="shrink-0 cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                              <Info className="h-4 w-4" />
                            </Popover.Trigger>
                            <Popover.Portal>
                              <Popover.Content sideOffset={6} align="end" collisionPadding={10} onOpenAutoFocus={(e) => e.preventDefault()} className="z-50 w-72 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-xl">
                                <p className="mb-1.5 font-semibold text-slate-800">Договор №{selected.contractNumber}{selected.contractDate ? ` от ${formatDateRu(selected.contractDate)}` : ""}</p>
                                <dl className="space-y-1 text-slate-600">
                                  <div className="flex justify-between gap-2"><dt className="text-slate-400">Исполнитель</dt><dd className="text-right font-medium">{selected.executor || "—"}</dd></div>
                                  <div className="flex justify-between gap-2"><dt className="text-slate-400">Заказчик</dt><dd className="text-right font-medium">{selected.customer || "—"}</dd></div>
                                  {selected.customerInn && <div className="flex justify-between gap-2"><dt className="text-slate-400">ИНН</dt><dd className="font-mono">{selected.customerInn}</dd></div>}
                                  {selected.customerKpp && <div className="flex justify-between gap-2"><dt className="text-slate-400">КПП</dt><dd className="font-mono">{selected.customerKpp}</dd></div>}
                                  <div className="flex justify-between gap-2"><dt className="text-slate-400">Ставка за ДТ</dt><dd>{formatMoney(selected.rateDt)} ₽</dd></div>
                                  <div className="flex justify-between gap-2"><dt className="text-slate-400">Ставка доп. тов.</dt><dd>{formatMoney(selected.rateExtra)} ₽</dd></div>
                                  <div className="flex justify-between gap-2"><dt className="text-slate-400">Брокерская обработка</dt><dd>{selected.brokerProcessing ? "да" : "нет"}</dd></div>
                                  {selected.scanName && <div className="flex justify-between gap-2"><dt className="text-slate-400">Скан</dt><dd className="truncate">{selected.scanName}</dd></div>}
                                </dl>
                              </Popover.Content>
                            </Popover.Portal>
                          </Popover.Root>
                        );
                      })()}
                    </div>
                  </div>
                  <div><Label>Номер счёта</Label><Input autoFocus value={editingRecord.invoiceNumber ?? ""} onChange={(e) => setEditingRecord({ ...editingRecord, invoiceNumber: e.target.value })} /></div>
                  <div><Label>Дата счёта</Label><Input type="date" value={editingRecord.invoiceDate ?? ""} onChange={(e) => setEditingRecord({ ...editingRecord, invoiceDate: e.target.value || null })} className="date-compact w-full max-w-[10.5rem] px-2" /></div>
                  <div><Label>Номер акта</Label><Input value={editingRecord.actNumber ?? ""} onChange={(e) => setEditingRecord({ ...editingRecord, actNumber: e.target.value })} /></div>
                  <div>
                    <Label>Статус оплаты</Label>
                    <select value={editingRecord.paymentStatus ?? "Не оплачен"} onChange={(e) => setEditingRecord({ ...editingRecord, paymentStatus: e.target.value as "Оплачен" | "Не оплачен" })} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
                      <option value="Не оплачен">Не оплачен</option>
                      <option value="Оплачен">Оплачен</option>
                    </select>
                  </div>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-5">
                  <div><Label>Осн. лист, ₽</Label><MoneyInput value={editingRecord.mainSheetPrice ?? 0} onChange={(value) => updatePriceField("mainSheetPrice", value)} ariaLabel="Основной лист, руб." /></div>
                  <div><Label>Доп. товар, шт</Label><Input type="number" min={0} value={editingRecord.extraGoodsQty ?? 0} onChange={(e) => updatePriceField("extraGoodsQty", Number(e.target.value || 0))} /></div>
                  <div><Label>Доп. товар, ₽</Label><MoneyInput value={editingRecord.extraGoodsPrice ?? 0} onChange={(value) => updatePriceField("extraGoodsPrice", value)} ariaLabel="Цена доп. товара, руб." /></div>
                  <div><Label>Итого за ДТ, ₽</Label><MoneyInput value={editingRecord.totalRub ?? 0} onChange={(value) => setEditingRecord((cur) => cur ? withAutoTax({ ...cur, totalRub: value }) : cur)} ariaLabel="Итого за ДТ, руб." className="font-semibold" /></div>
                  <div><Label>Налог за ДТ, ₽ (8%)</Label><MoneyInput value={editingRecord.taxDt ?? 0} onChange={(value) => setEditingRecord((cur) => cur ? { ...cur, taxDt: value } : cur)} ariaLabel="Налог за ДТ, руб." /></div>
                </div>
                <div className="mt-3">
                  <Label>Примечание бухгалтера</Label><Input value={editingRecord.accountantNote ?? ""} onChange={(e) => setEditingRecord({ ...editingRecord, accountantNote: e.target.value })} />
                </div>

              {/* Rebill lines */}
              <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Перевыставление услуг</p>
                  <Button type="button" size="sm" variant="outline" onClick={() => setEditingRecord({ ...editingRecord, rebillLines: [...(editingRecord.rebillLines ?? []), emptyRebillLine()] })}>
                    <Plus className="mr-1 h-3.5 w-3.5" /> Добавить услугу
                  </Button>
                </div>
                {(editingRecord.rebillLines ?? []).length > 0 && (
                  <div className="hidden gap-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:grid sm:grid-cols-6">
                    <span title="Название услуги из справочника (или новая — добавится в справочник при сохранении)">Услуга</span>
                    <span title="Сколько услуга стоила вам (расход брокера), руб.">Вх. сумма</span>
                    <span title="Сколько выставляете заказчику за эту услугу, руб.">Исх. сумма</span>
                    <span title="Налог с перевыставленной услуги, руб.">Налог усл.</span>
                    <span title="Оплатил ли заказчик эту услугу">Статус</span>
                    <span />
                  </div>
                )}
                <div className="space-y-2">
                  {(editingRecord.rebillLines ?? []).map((line, idx) => (
                    <div key={idx} className="grid gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2 sm:grid-cols-6">
                      <ServiceCombobox
                        value={line.serviceName}
                        services={services}
                        onChange={(value) => {
                          const lines = [...(editingRecord.rebillLines ?? [])];
                          lines[idx] = { ...lines[idx], serviceName: value };
                          setEditingRecord({ ...editingRecord, rebillLines: lines });
                        }}
                      />
                      <MoneyInput
                        placeholder="Вх. сумма"
                        ariaLabel="Входящая сумма"
                        value={line.incomingAmount}
                        onChange={(value) => {
                          const lines = [...(editingRecord.rebillLines ?? [])];
                          lines[idx] = { ...lines[idx], incomingAmount: value };
                          setEditingRecord({ ...editingRecord, rebillLines: lines });
                        }}
                      />
                      <MoneyInput
                        placeholder="Исх. сумма"
                        ariaLabel="Исходящая сумма"
                        value={line.outgoingAmount}
                        onChange={(value) => {
                          const lines = [...(editingRecord.rebillLines ?? [])];
                          lines[idx] = { ...lines[idx], outgoingAmount: value, taxService: Math.round(value * 0.08 * 100) / 100 };
                          setEditingRecord({ ...editingRecord, rebillLines: lines });
                        }}
                      />
                      <MoneyInput
                        placeholder="Налог усл."
                        ariaLabel="Налог услуги"
                        value={line.taxService}
                        onChange={(value) => {
                          const lines = [...(editingRecord.rebillLines ?? [])];
                          lines[idx] = { ...lines[idx], taxService: value };
                          setEditingRecord({ ...editingRecord, rebillLines: lines });
                        }}
                      />
                      <select
                        value={line.paymentStatus}
                        onChange={(e) => {
                          const lines = [...(editingRecord.rebillLines ?? [])];
                          lines[idx] = { ...lines[idx], paymentStatus: e.target.value as "Оплачен" | "Не оплачен" };
                          setEditingRecord({ ...editingRecord, rebillLines: lines });
                        }}
                        className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs"
                      >
                        <option value="Не оплачен">Не оплачен</option>
                        <option value="Оплачен">Оплачен</option>
                      </select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-rose-600"
                        onClick={() => setEditingRecord({ ...editingRecord, rebillLines: (editingRecord.rebillLines ?? []).filter((_, i) => i !== idx) })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                  {(editingRecord.rebillLines ?? []).length === 0 && (
                    <p className="text-xs text-slate-400">Дополнительных услуг к перевыставлению нет</p>
                  )}
                </div>
              </div>
              </div>
              )}

              {canSeeProfitAndBkt && editingSlices && (
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Итого по ДТ</p>
                  <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] items-baseline gap-x-4 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <span /><span className="text-right">Расход, ₽</span><span className="text-right">Доход, ₽</span>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] items-baseline gap-x-4 text-xs text-slate-700">
                    <span>Итого за ДТ</span><span /><span className="text-right font-medium">{formatMoney(Number(editingRecord.totalRub || 0))}</span>
                  </div>
                  {(editingRecord.rebillLines ?? []).map((line, idx) => (
                    <div key={idx} className="grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] items-baseline gap-x-4 text-xs text-slate-700">
                      <span className="min-w-0 truncate">{line.serviceName || "Услуга"}{line.kind === "custom" ? " (прочие)" : ""}</span>
                      <span className="text-right">{formatMoney(Number(line.incomingAmount || 0))}</span>
                      <span className="text-right font-medium">{formatMoney(Number(line.outgoingAmount || 0))}</span>
                    </div>
                  ))}
                  <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] items-center gap-x-4 text-xs text-slate-700">
                    <span>Расход БКТ</span>
                    <BktEditor
                      value={editingRecord.paymentStatus === "Оплачен" ? Number(editingRecord.bktPaid || 0) : Number(editingRecord.bktUnpaid || 0)}
                      onSave={(value) => setEditingRecord((cur) => cur ? { ...cur, ...(cur.paymentStatus === "Оплачен" ? { bktPaid: value } : { bktUnpaid: value }) } : cur)}
                    />
                    <span />
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] items-baseline gap-x-4 text-xs text-slate-700">
                    <span>Налог за ДТ</span><span className="text-right">{formatMoney(Number(editingRecord.taxDt || 0))}</span><span />
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] items-baseline gap-x-4 text-xs text-slate-700">
                    <span>Налоги за услуги</span><span className="text-right">{formatMoney((editingRecord.rebillLines ?? []).reduce((sum, line) => sum + Number(line.taxService || 0), 0))}</span><span />
                  </div>
                  <div className="mt-1 grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] items-baseline gap-x-4 border-t border-slate-200 pt-1.5 text-xs">
                    <span className="font-semibold text-slate-800">Прибыль по ДТ</span>
                    <span />
                    <span className={cn("text-right text-sm font-bold", editingSlices.totalProfit >= 0 ? "text-emerald-700" : "text-rose-700")}>{formatMoney(editingSlices.totalProfit)} ₽</span>
                  </div>
                </div>
              )}

              {editingSlices && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs">
                  <span>Оплачено прибыль: <strong className="text-emerald-800">{formatMoney(editingSlices.paid.profit)} ₽</strong></span>
                  <span>Не оплачено прибыль: <strong className="text-rose-700">{formatMoney(editingSlices.unpaid.profit)} ₽</strong></span>
                  <span>Итого прибыль по ДТ: <strong className="text-slate-900">{formatMoney(editingSlices.totalProfit)} ₽</strong></span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                {editingRecord.id ? (
                  <Button type="button" variant="destructive" onClick={() => void deleteRecord(editingRecord.id!)}>
                    <Trash2 className="mr-1.5 h-4 w-4" /> Удалить
                  </Button>
                ) : <div />}
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setEditingRecord(null)}>Отмена</Button>
                  <Button type="submit"><FileSpreadsheet className="mr-1.5 h-4 w-4" /> Сохранить</Button>
                </div>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
          {chatTarget && (
        <ChatPanel
          key={`task-${chatTarget.taskId}`}
          open={Boolean(chatTarget)}
          endpoint={`/api/tasks/${chatTarget.taskId}/comments`}
          title={`Чат задачи · ДТ ${chatTarget.dtNumber || "без номера"}`}
          subtitle="Чат задачи"
          emptyText="Здесь пока пусто. Напишите сообщение в чат"
          profilesById={profilesById}
          currentUserId={user?.id}
          localProjectId={chatTarget.projectId || undefined}
          target={{ kind: "task", taskId: chatTarget.taskId, projectId: chatTarget.projectId || undefined }}
          pinLabelOptions={chatProject?.pin_label_options ?? []}
          customLists={chatProject?.custom_lists ?? []}
          onClose={() => setChatTarget(null)}
        />
      )}
</AppShell>
  );
}


function ServiceCombobox({ value, services, onChange }: { value: string; services: ServiceItem[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const filtered = services.filter((svc) => svc.name.toLowerCase().includes(value.trim().toLowerCase()));

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div ref={rootRef} className="relative">
      <Input
        placeholder="Услуга"
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
      />
      {open && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-44 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          {filtered.map((svc) => (
            <button
              key={svc.id}
              type="button"
              className="flex w-full cursor-pointer items-center justify-between px-2 py-1 text-left text-xs hover:bg-blue-50"
              onClick={() => {
                onChange(svc.name);
                setOpen(false);
              }}
            >
              <span className="truncate">{svc.name}</span>
              {svc.price > 0 && <span className="ml-2 shrink-0 text-slate-400">{svc.price}</span>}
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="px-2 py-1 text-[11px] text-slate-400">{value.trim() ? "Новая услуга — добавится в справочник при сохранении" : "Справочник услуг пуст"}</p>
          )}
        </div>
      )}
    </div>
  );
}

function BktEditor({ value, onSave }: { value: number; onSave: (value: number) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => { if (open) setDraft(value); }, [open, value]);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger type="button" aria-label="Изменить расход БКТ" title="Нажмите, чтобы ввести расход БКТ" className="cursor-pointer text-right font-medium text-rose-600 hover:underline">
        {value ? formatMoney(value) : "0"}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={6} align="end" collisionPadding={10} className="z-50 w-56 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
          <p className="mb-2 text-xs font-semibold text-slate-700">Расход БКТ, ₽</p>
          <MoneyInput ariaLabel="Расход БКТ, руб." value={draft} onChange={setDraft} />
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)} className="h-7 px-2 text-xs">Отмена</Button>
            <Button type="button" size="sm" className="h-7 px-3 text-xs" onClick={() => { onSave(draft); setOpen(false); }}>Ок</Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function MultiFilter({ label, title, options, selected, onChange }: { label: string; title: string; options: { value: string; label: string }[]; selected: string[]; onChange: (next: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || dropRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const toggle = (value: string) => {
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  };

  const buttonText = selected.length === 0 ? label : selected.length === 1 ? (options.find((o) => o.value === selected[0])?.label ?? label) : `${label.replace(/^Все /, "")}: ${selected.length}`;

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          if (!open && ref.current) {
            const rect = ref.current.getBoundingClientRect();
            setPos({ top: rect.bottom + 4, left: rect.left });
          }
          setOpen((v) => !v);
        }}
        title={title}
        className={cn("flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-sm", selected.length ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700")}
      >
        <span className="max-w-40 truncate">{buttonText}</span>
        <span className="text-[10px] text-slate-400">▾</span>
      </button>
      {open && pos && createPortal(
        <div ref={dropRef} style={{ position: "fixed", top: pos.top, left: pos.left, zIndex: 1000 }} className="max-h-72 w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
          {selected.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="mb-1 w-full cursor-pointer rounded px-2 py-1 text-left text-xs text-blue-600 hover:bg-blue-50">Сбросить выбор</button>
          )}
          {options.length === 0 && <p className="px-2 py-2 text-xs text-slate-400">Нет вариантов</p>}
          {options.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50" title={o.label}>
              <input type="checkbox" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} className="h-3.5 w-3.5 accent-blue-600" />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

const GRAN_LABELS: Record<string, string> = { day: "по дням", month: "по месяцам", year: "по годам" };

function groupModeLabel(value: string): string {
  if (value === "none") return "Без группировки";
  if (value.startsWith("release-")) return `Дата ДТ: ${GRAN_LABELS[value.slice(8)] ?? value}`;
  if (value.startsWith("m|")) {
    const parts = value.split("|").slice(1);
    const listLabel = parts[0] === "services" ? "Услуги" : decodeURIComponent(parts[1] ?? "");
    return `${listLabel} › ${decodeURIComponent(parts[2] ?? "")}: ${GRAN_LABELS[parts[3]] ?? ""}`;
  }
  return "Без группировки";
}

function GroupByDropdown({ value, onChange, tree }: { value: string; onChange: (v: string) => void; tree: { customLists: { name: string; titles: string[] }[]; serviceTitles: string[] } }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || dropRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const toggleSection = (key: string) => {
    setCollapsed((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const pick = (v: string) => { onChange(v); setOpen(false); };

  const leafBtn = (v: string, text: string, depth: number) => (
    <button
      key={v}
      type="button"
      onClick={() => pick(v)}
      className={cn("block w-full cursor-pointer rounded px-2 py-1 text-left text-xs hover:bg-slate-100", value === v ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-600")}
      style={{ paddingLeft: `${depth * 12 + 8}px` }}
    >
      {text}
    </button>
  );

  const sectionHead = (key: string, text: string, depth: number, bold = false) => (
    <button
      key={key}
      type="button"
      onClick={() => toggleSection(key)}
      className={cn("flex w-full cursor-pointer items-center gap-1 rounded px-2 py-1 text-left hover:bg-slate-100", bold ? "text-xs font-semibold text-slate-800" : "text-xs text-slate-700")}
      style={{ paddingLeft: `${depth * 12 + 8}px` }}
    >
      <span className="text-[9px] text-slate-400">{collapsed.has(key) ? "▸" : "▾"}</span>
      <span className="truncate">{text}</span>
    </button>
  );

  const grans = ["day", "month", "year"] as const;

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          if (!open && ref.current) {
            const rect = ref.current.getBoundingClientRect();
            setPos({ top: rect.bottom + 4, left: rect.left });
          }
          setOpen((v) => !v);
        }}
        title="Группировка строк таблицы по датам"
        className={cn("flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-sm", value !== "none" ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700")}
      >
        <span className="max-w-56 truncate">{groupModeLabel(value)}</span>
        <span className="text-[10px] text-slate-400">▾</span>
      </button>
      {open && pos && createPortal(
        <div ref={dropRef} style={{ position: "fixed", top: pos.top, left: pos.left, zIndex: 1000 }} className="max-h-96 w-80 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
          <button type="button" onClick={() => pick("none")} className={cn("block w-full cursor-pointer rounded px-2 py-1.5 text-left text-xs hover:bg-slate-100", value === "none" ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-700")}>Без группировки</button>
          {sectionHead("sec-dt", "ДАТА ДТ", 0, true)}
          {!collapsed.has("sec-dt") && grans.map((g) => leafBtn(`release-${g}`, GRAN_LABELS[g], 1))}
          {tree.customLists.map((list) => {
            const key = `sec-list-${list.name}`;
            return (
              <div key={list.name}>
                {sectionHead(key, list.name, 0, true)}
                {!collapsed.has(key) && list.titles.map((title) => {
                  const tKey = `${key}|${title}`;
                  return (
                    <div key={title}>
                      {sectionHead(tKey, title, 1)}
                      {!collapsed.has(tKey) && grans.map((g) => leafBtn(`m|custom|${encodeURIComponent(list.name)}|${encodeURIComponent(title)}|${g}`, GRAN_LABELS[g], 2))}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {tree.serviceTitles.length > 0 && (
            <div>
              {sectionHead("sec-services", "Услуги", 0, true)}
              {!collapsed.has("sec-services") && tree.serviceTitles.map((title) => {
                const tKey = `sec-services|${title}`;
                return (
                  <div key={title}>
                    {sectionHead(tKey, title, 1)}
                    {!collapsed.has(tKey) && grans.map((g) => leafBtn(`m|services|_|${encodeURIComponent(title)}|${g}`, GRAN_LABELS[g], 2))}
                  </div>
                );
              })}
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}
