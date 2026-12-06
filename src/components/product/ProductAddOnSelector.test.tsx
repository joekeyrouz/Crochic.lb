// @vitest-environment jsdom

import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import {
  toggleProductAddOnSelection,
  type ProductAddOnGroup,
  type ProductAddOnSelections,
} from "@/lib/product-addons";
import { ProductAddOnSelector } from "./ProductAddOnSelector";

afterEach(cleanup);

const optionalSingleGroup: ProductAddOnGroup = {
  id: 1,
  name: "Lip balm",
  description: "Optional extra",
  selectionType: "single",
  required: false,
  minSelections: 0,
  maxSelections: 1,
  options: [
    {
      id: 10,
      name: "Include lip balm",
      description: null,
      image: null,
      additionalPrice: "2.00",
    },
  ],
};

function SelectorHarness({
  group = optionalSingleGroup,
}: {
  group?: ProductAddOnGroup;
}) {
  const [selections, setSelections] = useState<ProductAddOnSelections>({});

  return (
    <ProductAddOnSelector
      groups={[group]}
      selections={selections}
      currency="USD"
      onToggle={(selectedGroup, optionId) =>
        setSelections((current) =>
          toggleProductAddOnSelection(current, selectedGroup, optionId),
        )
      }
    />
  );
}

describe("product add-on selector", () => {
  it("visually selects and deselects an optional single option", async () => {
    const user = userEvent.setup();
    render(<SelectorHarness />);

    const option = screen.getByRole("button", { name: /include lip balm/i });
    expect(option.getAttribute("aria-pressed")).toBe("false");

    await user.click(option);
    expect(option.getAttribute("aria-pressed")).toBe("true");
    expect(option.className).toContain("bg-crochic-blush/30");

    await user.click(option);
    expect(option.getAttribute("aria-pressed")).toBe("false");
    expect(option.className).not.toContain("bg-crochic-blush/30");
  });

  it("does not allow a required single option to be deselected", async () => {
    const user = userEvent.setup();
    const requiredGroup: ProductAddOnGroup = {
      ...optionalSingleGroup,
      required: true,
    };
    render(<SelectorHarness group={requiredGroup} />);

    const option = screen.getByRole("button", { name: /include lip balm/i });
    await user.click(option);
    await user.click(option);

    expect(option.getAttribute("aria-pressed")).toBe("true");
  });

  it("disables unselected options after the multiple-choice maximum is reached", async () => {
    const user = userEvent.setup();
    const multipleGroup: ProductAddOnGroup = {
      ...optionalSingleGroup,
      selectionType: "multiple",
      maxSelections: 1,
      options: [
        optionalSingleGroup.options[0],
        {
          ...optionalSingleGroup.options[0],
          id: 11,
          name: "Gift wrapping",
        },
      ],
    };
    render(<SelectorHarness group={multipleGroup} />);

    const first = screen.getByRole("button", { name: /include lip balm/i });
    const second = screen.getByRole("button", { name: /gift wrapping/i });
    await user.click(first);

    expect(second.hasAttribute("disabled")).toBe(true);
    await user.click(first);
    expect(second.hasAttribute("disabled")).toBe(false);
  });
});
