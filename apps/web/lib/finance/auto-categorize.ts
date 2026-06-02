import type { CategoryRule } from "@/lib/finance/types";

export function normalizeRuleText(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function findCategoryRule(title: string, rules: CategoryRule[]) {
  const normalizedTitle = normalizeRuleText(title);

  if (!normalizedTitle) {
    return undefined;
  }

  return [...rules]
    .sort((a, b) => b.useCount - a.useCount)
    .find((rule) => {
      const matchText = normalizeRuleText(rule.matchText);

      return (
        matchText.length > 1 &&
        (normalizedTitle.includes(matchText) || matchText.includes(normalizedTitle))
      );
    });
}
