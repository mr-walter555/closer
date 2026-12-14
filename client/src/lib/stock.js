/** Products at or below this many units count as running low (the side nav's "2 low", the Products banner). */
export const LOW_STOCK = 6;

/** True when a product that tracks stock is running low or has run out. Made-to-order (no count) never is. */
export const isLowStock = (p) => typeof p?.stock === 'number' && p.stock <= LOW_STOCK;
