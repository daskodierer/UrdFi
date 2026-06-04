import { expect, test } from "@playwright/test";

async function completeFirstRun(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByLabel("Source name").fill("Everyday cash");
  await page.getByLabel("Opening balance").fill("500");
  await page.getByLabel("Passphrase").fill("test-passphrase");
  await page.getByLabel("Confirm").fill("test-passphrase");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Set up UrdFi" }),
  ).toBeHidden();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
}

test("add transaction, create cover, settle repayment", async ({ page }) => {
  await completeFirstRun(page);

  await page.getByRole("link", { name: "Transactions" }).first().click();
  await expect(page).toHaveURL(/\/transactions\/$/);
  await page.getByLabel("Title").fill("Dinner");
  await page.getByLabel(/Amount/).fill("60");
  await page.locator("#transaction-category").selectOption({ label: "Food" });
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByText("Dinner").first()).toBeVisible();

  await page.getByRole("link", { name: "Cover" }).first().click();
  await expect(page).toHaveURL(/\/cover\/$/);
  const dinnerOption = await page
    .getByLabel("Expense")
    .locator("option", { hasText: "Dinner" })
    .first()
    .getAttribute("value");

  expect(dinnerOption).toBeTruthy();
  await page.getByLabel("Expense").selectOption(dinnerOption ?? "");
  await page.getByLabel("Name").nth(1).fill("Alice");
  await page.getByRole("button", { name: "Create cover" }).click();
  await expect(page.getByText("Cover expense created.")).toBeVisible();
  await expect(page.getByText("Alice").first()).toBeVisible();

  await page.getByRole("button", { name: "Settle" }).first().click();
  await expect(page.getByText("Settlement recorded.")).toBeVisible();
  await expect(page.getByText("No open cover expenses")).toBeVisible();
});

test("primary screens expose named controls and keyboard focus", async ({
  page,
}) => {
  await completeFirstRun(page);

  const screens = [
    { label: "Home", url: /\/$/ },
    { label: "Transactions", url: /\/transactions\/$/ },
    { label: "Cover", url: /\/cover\/$/ },
    { label: "Budgets", url: /\/budgets\/$/ },
  ];

  for (const screen of screens) {
    await page.getByRole("link", { name: screen.label }).first().click();
    await expect(page).toHaveURL(screen.url);

    const unlabeledControls = await page
      .locator("button, input:not([type='hidden']), select, textarea")
      .evaluateAll((controls) =>
        controls
          .filter((control) => {
            const element = control as HTMLElement;

            if (element.offsetParent === null) {
              return false;
            }

            const id = element.getAttribute("id");
            const text = element.textContent?.trim();
            const aria =
              element.getAttribute("aria-label") ??
              element.getAttribute("aria-labelledby");
            const label = id
              ? document.querySelector(`label[for="${id}"]`)?.textContent
              : "";
            const wrappedLabel = element.closest("label")?.textContent;

            return !text && !aria && !label && !wrappedLabel;
          })
          .map((control) => control.outerHTML),
      );

    expect(unlabeledControls).toEqual([]);
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toBeVisible();
  }
});
