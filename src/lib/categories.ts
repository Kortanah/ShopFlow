/**
 * Canonical product categories.
 *
 * Owners always pick from this fixed list — free-typed categories made shop
 * filters (the chips on the mini shop) messy and inconsistent. The mini shop
 * derives its chips from whatever is stored, so legacy values keep working:
 * `categoryOptions` appends any saved value that is not in the canonical list
 * so editing an old product never loses its category.
 */
export const PRODUCT_CATEGORIES = [
  "Bakery",
  "Food & Drinks",
  "Pantry & Groceries",
  "Cafe & Beverages",
  "Fashion & Clothing",
  "Footwear",
  "Beauty & Skincare",
  "Health & Wellness",
  "Home & Living",
  "Accessories & Jewelry",
  "Electronics",
  "Sports & Outdoors",
  "Kids & Toys",
  "Pets & Supplies",
  "Books & Stationery",
  "Flowers & Gifts",
  "Crafts & Artisan",
  "Goods",
  "Services",
  "Other",
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

/** Select options: the canonical list plus any legacy value already saved on the product. */
export function categoryOptions(current?: string | null): string[] {
  const list: string[] = [...PRODUCT_CATEGORIES];
  if (current && !list.includes(current)) list.push(current);
  return list;
}
