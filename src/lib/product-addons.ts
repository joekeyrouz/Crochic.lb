export type ProductAddOnOption = {
  id: number;
  name: string;
  description: string | null;
  image: string | null;
  additionalPrice: string | number;
};

export type ProductAddOnGroup = {
  id: number;
  name: string;
  description: string | null;
  selectionType: "single" | "multiple" | "inclusion";
  required: boolean;
  minSelections: number;
  maxSelections: number;
  options: ProductAddOnOption[];
};

export type ProductAddOnSelections = Record<number, number[]>;

export function toggleProductAddOnSelection(
  selections: ProductAddOnSelections,
  group: ProductAddOnGroup,
  optionId: number,
): ProductAddOnSelections {
  const selected = selections[group.id] ?? [];
  const minSelections = group.required
    ? Math.max(1, group.minSelections)
    : group.minSelections;

  if (group.selectionType === "single") {
    if (selected.includes(optionId)) {
      return minSelections === 0
        ? { ...selections, [group.id]: [] }
        : selections;
    }
    return { ...selections, [group.id]: [optionId] };
  }

  if (selected.includes(optionId)) {
    return selected.length > minSelections
      ? {
          ...selections,
          [group.id]: selected.filter((id) => id !== optionId),
        }
      : selections;
  }

  if (selected.length >= group.maxSelections) return selections;
  return { ...selections, [group.id]: [...selected, optionId] };
}
