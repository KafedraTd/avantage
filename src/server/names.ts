export type NameParts = { lastName: string; firstName: string; middleName: string };

// Splits a free-form "Фамилия Имя [Отчество]" string into parts.
export function splitFullName(fullName: string): NameParts {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  return {
    lastName: words[0] ?? "",
    firstName: words[1] ?? "",
    middleName: words.slice(2).join(" "),
  };
}

export function joinFullName(parts: NameParts): string {
  return [parts.lastName, parts.firstName, parts.middleName].filter(Boolean).join(" ");
}

// Display form used across HR and Finance: "Фамилия Имя" (no patronymic).
export function shortName(parts: { lastName?: string; firstName?: string; fullName?: string }): string {
  const short = [parts.lastName ?? "", parts.firstName ?? ""].filter(Boolean).join(" ").trim();
  return short || (parts.fullName ?? "");
}

export function initialsOf(parts: { lastName?: string; firstName?: string }): string {
  const a = (parts.lastName ?? "").trim().charAt(0);
  const b = (parts.firstName ?? "").trim().charAt(0);
  return (a + b).toUpperCase() || "?";
}
