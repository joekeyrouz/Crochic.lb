import { Check } from "lucide-react";
import { formatPrice } from "@/lib/shop";
import type {
  ProductAddOnGroup,
  ProductAddOnSelections,
} from "@/lib/product-addons";

type Props = {
  groups: ProductAddOnGroup[];
  selections: ProductAddOnSelections;
  currency: string;
  onToggle: (group: ProductAddOnGroup, optionId: number) => void;
};

export function ProductAddOnSelector({
  groups,
  selections,
  currency,
  onToggle,
}: Props) {
  return (
    <div className="space-y-6">
      {groups.map((group) => {
        const selected = selections[group.id] ?? [];
        const isSingleChoice = group.selectionType === "single";
        const minSelections = group.required
          ? Math.max(1, group.minSelections)
          : group.minSelections;

        return (
          <fieldset
            key={group.id}
            className="border border-crochic-blush p-4"
          >
            <legend className="px-2 text-sm font-medium">
              {group.name}
              <span className="ml-2 text-xs text-crochic-muted">
                {group.required ? "Required" : "Optional"}
              </span>
            </legend>
            {group.description && (
              <p className="text-xs text-crochic-muted mb-3">
                {group.description}
              </p>
            )}
            <div className="space-y-2">
              {group.options.map((option) => {
                const checked = selected.includes(option.id);
                const atMaximum = selected.length >= group.maxSelections;
                return (
                  <button
                    type="button"
                    key={option.id}
                    aria-pressed={checked}
                    disabled={!checked && atMaximum}
                    onClick={() => onToggle(group, option.id)}
                    className={`w-full text-left flex items-center gap-3 border p-3 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                      checked
                        ? "border-crochic-rose bg-crochic-blush/30"
                        : "border-crochic-blush/70 hover:border-crochic-rose/60"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-4 h-4 shrink-0 border border-crochic-rose flex items-center justify-center ${
                        isSingleChoice ? "rounded-full" : "rounded-sm"
                      } ${checked ? "bg-crochic-rose" : "bg-transparent"}`}
                    >
                      {checked &&
                        (isSingleChoice ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        ) : (
                          <Check className="w-3 h-3 text-white" />
                        ))}
                    </span>
                    {option.image && (
                      <img
                        src={option.image}
                        alt=""
                        className="w-12 h-12 object-cover"
                      />
                    )}
                    <span className="flex-1">
                      <span className="block text-sm">{option.name}</span>
                      {option.description && (
                        <span className="block text-xs text-crochic-muted">
                          {option.description}
                        </span>
                      )}
                    </span>
                    <span className="text-sm text-crochic-rose">
                      {Number(option.additionalPrice) === 0
                        ? "Free"
                        : `+${formatPrice(option.additionalPrice, currency)}`}
                    </span>
                  </button>
                );
              })}
            </div>
            {(group.required || group.minSelections > 0) && (
              <p className="mt-3 text-xs text-crochic-muted">
                Select at least {minSelections}.
                {group.maxSelections < 100 &&
                  ` Maximum ${group.maxSelections}.`}
              </p>
            )}
            {!group.required && group.minSelections === 0 && (
              <p className="mt-3 text-xs text-crochic-muted">
                Optional — click a selected option again to remove it.
                {group.maxSelections < 100 &&
                  ` Choose up to ${group.maxSelections}.`}
              </p>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}
