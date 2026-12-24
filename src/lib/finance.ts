export type FinanceStage = "declarant" | "invoiced" | "paid";

export type CounterpartyPerson = {
  fullName: string;
  position: string;
  phone: string;
  email: string;
};

export type CounterpartyItem = {
  id: string;
  name: string;
  kind?: "ЮЛ" | "ИП" | "ФЛ";
  inn: string;
  kpp: string;
  ogrn?: string;
  address?: string;
  email?: string;
  regDate?: string;
  site?: string;
  color?: string;
  active?: boolean;
  persons?: CounterpartyPerson[];
  contacts: string;
  note: string;
  createdAt: string;
};

export type ContractItem = {
  id: string;
  executor: string;
  customerRepresentative?: string;
  customer: string;
  customerInn: string;
  customerKpp: string;
  executorId: string | null;
  customerId: string | null;
  contractNumber: string;
  contractDate: string | null;
  scanFileId: string | null;
  scanName: string | null;
  rateDt: number;
  rateExtra: number;
  brokerProcessing: boolean;
  dtExpenses: number;
  createdAt: string;
};

export type ExecutorItem = {
  id: string;
  name: string;
  isDefault: boolean;
  note: string;
  createdAt: string;
};

export type ServiceItem = {
  id: string;
  name: string;
  price: number;
  note: string;
  createdAt: string;
};

export type RebillLineItem = {
  id?: string;
  serviceName: string;
  incomingInvoice: string;
  incomingAmount: number;
  outgoingInvoice: string;
  outgoingAmount: number;
  paymentStatus: "Оплачен" | "Не оплачен";
  note: string;
  taxService: number;
};

export type FinanceSlice = {
  dt: number;
  servicesOut: number;
  servicesIn: number;
  taxDt: number;
  taxServices: number;
  bkt: number;
  other: number;
  profit: number;
};

export type TaskMarkItem = {
  id: string;
  title: string;
  listKind: string;
  listName: string;
  dtNumber?: string;
  shared?: boolean;
  cost: number;
  createdAt: string;
};

export type CostRecordItem = {
  id: string;
  stage: FinanceStage;
  taskId: string | null;
  projectId: string | null;
  dtNumber: string;
  dtIssueDate: string | null;
  customer: string;
  customerId: string | null;
  goodsCount: number;
  customsControl: string;
  clientManager: string;
  declarantName: string;
  declarantNote: string;
  contractId: string | null;
  contractNumber: string;
  contractDate: string | null;
  invoiceNumber: string;
  actNumber: string;
  mainSheetPrice: number;
  extraGoodsQty: number;
  extraGoodsPrice: number;
  totalRub: number;
  paymentStatus: "Оплачен" | "Не оплачен";
  accountantNote: string;
  taxDt: number;
  bktPaid: number;
  bktUnpaid: number;
  rebillLines: RebillLineItem[];
  taskMarks?: TaskMarkItem[];
  createdAt: string;
  updatedAt: string;
};

export type HrEmployeeItem = {
  companyRole?: string | null;
  id: string;
  userId?: string | null;
  fullName: string;
  shortName?: string;
  lastName?: string;
  firstName?: string;
  middleName?: string;
  phone?: string;
  email?: string;
  photoPath?: string;
  position: string;
  department?: string;
  hrRole?: string;
  note: string;
  createdAt: string;
};

export type HrVacationStatus = "Запланирован" | "Согласован" | "В отпуске" | "Завершён" | "Отменён";

export type HrVacationItem = {
  id: string;
  employeeId: string;
  employeeName?: string;
  employeePosition?: string;
  startDate: string;
  endDate: string;
  kind: string;
  status: HrVacationStatus;
  note: string;
  createdAt: string;
};

export const FINANCE_STAGES: { id: FinanceStage; title: string; accent: string }[] = [
  { id: "declarant", title: "От декларанта", accent: "#64748b" },
  { id: "invoiced", title: "Счёт выставлен", accent: "#2563eb" },
  { id: "paid", title: "Оплачен", accent: "#16a34a" },
];

export const CUSTOMS_CONTROL_OPTIONS = ["", "Досмотр", "Осмотр", "ИДК", "Экспертиза"] as const;

export const VACATION_KINDS = ["Ежегодный", "Без сохранения з/п", "Учебный", "Больничный", "Отгул"] as const;
export const VACATION_STATUSES: HrVacationStatus[] = ["Запланирован", "Согласован", "В отпуске", "Завершён", "Отменён"];

export function computeRecordSlices(record: Pick<CostRecordItem, "totalRub" | "paymentStatus" | "taxDt" | "bktPaid" | "bktUnpaid" | "rebillLines" | "taskMarks">): {
  paid: FinanceSlice;
  unpaid: FinanceSlice;
  totalBkt: number;
  totalProfit: number;
} {
  const isPaid = record.paymentStatus === "Оплачен";
  const dtPaid = isPaid ? Number(record.totalRub || 0) : 0;
  const dtUnpaid = !isPaid ? Number(record.totalRub || 0) : 0;
  const taxPaid = isPaid ? Number(record.taxDt || 0) : 0;
  const taxUnpaid = !isPaid ? Number(record.taxDt || 0) : 0;
  const bktPaid = Number(record.bktPaid || 0);
  const bktUnpaid = Number(record.bktUnpaid || 0);

  let outPaid = 0;
  let inPaid = 0;
  let taxSvcPaid = 0;
  let outUnpaid = 0;
  let inUnpaid = 0;
  let taxSvcUnpaid = 0;

  for (const line of record.rebillLines ?? []) {
    if (line.paymentStatus === "Оплачен") {
      outPaid += Number(line.outgoingAmount || 0);
      inPaid += Number(line.incomingAmount || 0);
      taxSvcPaid += Number(line.taxService || 0);
    } else {
      outUnpaid += Number(line.outgoingAmount || 0);
      inUnpaid += Number(line.incomingAmount || 0);
      taxSvcUnpaid += Number(line.taxService || 0);
    }
  }

  // Milestone mark costs: services-kind count as incoming services, the rest as other executor expenses
  let markServices = 0;
  let markOther = 0;
  for (const mark of record.taskMarks ?? []) {
    const cost = Number(mark.cost || 0);
    if (!(cost > 0)) continue;
    if (mark.listKind === "services") markServices += cost;
    else markOther += cost;
  }
  const markServicesPaid = isPaid ? markServices : 0;
  const markServicesUnpaid = !isPaid ? markServices : 0;
  const markOtherPaid = isPaid ? markOther : 0;
  const markOtherUnpaid = !isPaid ? markOther : 0;

  const paid: FinanceSlice = {
    dt: dtPaid,
    servicesOut: outPaid,
    servicesIn: inPaid + markServicesPaid,
    taxDt: taxPaid,
    taxServices: taxSvcPaid,
    bkt: bktPaid,
    other: markOtherPaid,
    profit: dtPaid + outPaid - inPaid - markServicesPaid - taxPaid - taxSvcPaid - bktPaid - markOtherPaid,
  };
  const unpaid: FinanceSlice = {
    dt: dtUnpaid,
    servicesOut: outUnpaid,
    servicesIn: inUnpaid + markServicesUnpaid,
    taxDt: taxUnpaid,
    taxServices: taxSvcUnpaid,
    bkt: bktUnpaid,
    other: markOtherUnpaid,
    profit: dtUnpaid + outUnpaid - inUnpaid - markServicesUnpaid - taxUnpaid - taxSvcUnpaid - bktUnpaid - markOtherUnpaid,
  };

  return {
    paid,
    unpaid,
    totalBkt: bktPaid + bktUnpaid,
    totalProfit: paid.profit + unpaid.profit,
  };
}

export function sumFinanceSlices(records: CostRecordItem[]): { paid: FinanceSlice; unpaid: FinanceSlice } {
  const empty = (): FinanceSlice => ({ dt: 0, servicesOut: 0, servicesIn: 0, taxDt: 0, taxServices: 0, bkt: 0, other: 0, profit: 0 });
  const paid = empty();
  const unpaid = empty();
  for (const record of records) {
    const s = computeRecordSlices(record);
    for (const k of Object.keys(paid) as (keyof FinanceSlice)[]) {
      paid[k] += s.paid[k];
      unpaid[k] += s.unpaid[k];
    }
  }
  return { paid, unpaid };
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value || 0);
}

export function formatDateRu(value?: string | null): string {
  if (!value) return "";
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
}
