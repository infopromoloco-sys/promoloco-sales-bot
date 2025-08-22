// parser.js
// This module exposes a single function `parseSaleMessage` that accepts a raw
// Discord message string and returns an object containing the number of
// sales and the revenue (as integers) if the message matches the expected
// sales pattern. If the message does not match, the function returns null.

/**
 * Parse a potential sales message.
 *
 * Valid examples (spaces/commas/dots within the revenue are ignored):
 *   +5 (1200$)
 *   5 (1 200$)
 *   5(1,200$)
 *   +3 (1.200$)
 *
 * The first number represents the number of sales. The number inside
 * parentheses represents the revenue in dollars. Thousands separators
 * such as spaces, commas or dots are stripped before parsing.
 *
 * @param {string} content The raw message content
 * @returns {{ sales: number, revenue: number } | null}
 */
export function parseSaleMessage(content) {
  if (!content) return null;
  // Strip surrounding whitespace
  const str = content.trim();
  // Regular expression to match the expected pattern. It allows an optional
  // leading plus sign before the sales count and flexible spacing around
  // parentheses and the dollar sign. The revenue portion accepts digits,
  // spaces, commas and dots. The dollar sign is mandatory.
  const regex = /^\+?\s*(\d+)\s*\(\s*([\d\s,.]+)\s*\$\s*\)$/;
  const match = regex.exec(str);
  if (!match) {
    return null;
  }
  const salesStr = match[1];
  const revenueRaw = match[2];
  const sales = parseInt(salesStr, 10);
  // Remove spaces, commas and dots from the revenue string before parsing.
  const revenueClean = revenueRaw.replace(/[\s,.]/g, '');
  const revenue = parseInt(revenueClean, 10);
  if (Number.isNaN(sales) || Number.isNaN(revenue)) {
    return null;
  }
  return { sales, revenue };
}