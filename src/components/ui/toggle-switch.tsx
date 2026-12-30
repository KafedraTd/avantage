import { cn } from "@/lib/utils";

export function ToggleSwitch({ label, checked, disabled, onChange }: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50", checked ? "justify-end bg-blue-500" : "bg-slate-300")}
    ><span className="size-3 rounded-full bg-white" /></button>
  );
}
