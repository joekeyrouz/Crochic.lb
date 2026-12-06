import { expect, test } from "./fixtures";

test("customer can select and deselect an optional product add-on", async ({
  page,
  seededProduct,
}) => {
  await page.goto(`/product/${encodeURIComponent(seededProduct.slug)}`);
  const option = page.getByRole("button", {
    name: seededProduct.optionName,
  });

  await expect(option).toHaveAttribute("aria-pressed", "false");
  await option.click();
  await expect(option).toHaveAttribute("aria-pressed", "true");
  await option.click();
  await expect(option).toHaveAttribute("aria-pressed", "false");
});
