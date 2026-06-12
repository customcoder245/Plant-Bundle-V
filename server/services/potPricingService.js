const pool = require('../db/pool');
const { logActivity } = require('./activityService');
const { potPriceForSize, isNoPotValue, isWithPotValue } = require('./sizeRules');

/**
 * applyPotPricingToProduct - reprice every "With Pot" variant of one product:
 * price = Without-Pot sibling's base price + standard pot price (pot_prices
 * table, by mapped pot size) + the plant's per-size price adjust.
 * Returns { product, updated: [...], skipped: [...] }.
 */
async function applyPotPricingToProduct(shopifyProductId) {
    const shop = process.env.SHOPIFY_STORE_DOMAIN;
    const accessToken = process.env.ADMIN_API || process.env.SHOPIFY_ACCESS_TOKEN;
    if (!shop || !accessToken) throw new Error('Shopify credentials not configured');

    const prodRes = await fetch(`https://${shop}/admin/api/2023-10/products/${shopifyProductId}.json`, {
        headers: { 'X-Shopify-Access-Token': accessToken }
    });
    if (!prodRes.ok) throw new Error(`Shopify product fetch failed (${prodRes.status})`);
    const { product } = await prodRes.json();
    const variants = product.variants || [];

    const potPrices = (await pool.query('SELECT pot_size, price FROM pot_prices')).rows;
    const cfg = await pool.query('SELECT id FROM product_pot_config WHERE shopify_product_id = $1', [product.id]);
    const mapRows = cfg.rows.length
        ? (await pool.query('SELECT shopify_variant_id, pot_size, pot_price_adjust, with_pot_price_override FROM size_mappings WHERE product_config_id = $1', [cfg.rows[0].id])).rows
        : [];
    const mapByVariant = new Map(mapRows.map(m => [m.shopify_variant_id.toString(), m]));

    let potPos = null;
    for (const pos of [1, 2, 3]) {
        if (variants.some(v => isNoPotValue(v[`option${pos}`]) || isWithPotValue(v[`option${pos}`]))) { potPos = pos; break; }
    }
    if (!potPos) return { product: product.title, updated: [], skipped: [{ variant: '*', reason: 'no Pot option on product - run Bundle Builder setup first' }] };

    const otherPositions = [1, 2, 3].filter(p => p !== potPos && variants.some(v => v[`option${p}`]));
    const updated = [], skipped = [];
    for (const v of variants) {
        if (!isWithPotValue(v[`option${potPos}`])) continue;
        const sibling = variants.find(s =>
            s.id !== v.id &&
            isNoPotValue(s[`option${potPos}`]) &&
            otherPositions.every(p => (s[`option${p}`] || '') === (v[`option${p}`] || ''))
        );
        if (!sibling) { skipped.push({ variant: v.title, reason: 'pot-included size (no base sibling) - price left as-is' }); continue; }
        const mapping = mapByVariant.get(sibling.id.toString()) || mapByVariant.get(v.id.toString()) || {};
        const ownMapping = mapByVariant.get(v.id.toString()) || {};
        const potPrice = potPriceForSize(mapping.pot_size, potPrices);
        const adjust = parseFloat(mapping.pot_price_adjust) || 0;
        const oldPrice = v.price;
        const manual = [ownMapping.with_pot_price_override, mapping.with_pot_price_override].find(x => x !== undefined && x !== null);
        // Manual price stays put when standards change; standard-priced plants follow the formula
        const target = manual !== undefined
            ? Math.round(parseFloat(manual) * 100) / 100
            : Math.max(0, Math.round((parseFloat(sibling.price) + potPrice + adjust) * 100) / 100);
        if (manual !== undefined && parseFloat(v.price) === target) { skipped.push({ variant: v.title, reason: 'manual price - kept' }); continue; }
        if (parseFloat(v.price) === target) { skipped.push({ variant: v.title, reason: 'already correct' }); continue; }
        const updRes = await fetch(`https://${shop}/admin/api/2023-10/variants/${v.id}.json`, {
            method: 'PUT',
            headers: { 'X-Shopify-Access-Token': accessToken, 'Content-Type': 'application/json' },
            body: JSON.stringify({ variant: { id: v.id, price: target.toFixed(2) } })
        });
        if (!updRes.ok) { skipped.push({ variant: v.title, reason: `Shopify update failed (${updRes.status})` }); continue; }
        updated.push({ variant: v.title, pot_size: mapping.pot_size, pot_price: potPrice, adjust, old_price: oldPrice, new_price: target.toFixed(2) });
    }
    return { product: product.title, updated, skipped };
}

/**
 * applyPotPricingToAllProducts - run the above on EVERY configured product.
 * Used when a pot price changes so the whole store follows automatically.
 */
async function applyPotPricingToAllProducts() {
    const configs = (await pool.query('SELECT shopify_product_id, product_title FROM product_pot_config WHERE is_enabled = true')).rows;
    const results = [];
    let totalUpdated = 0;
    for (const c of configs) {
        try {
            const r = await applyPotPricingToProduct(c.shopify_product_id);
            totalUpdated += r.updated.length;
            results.push({ product: r.product, repriced: r.updated.length, details: r.updated });
        } catch (e) {
            results.push({ product: c.product_title, error: e.message });
        }
    }
    await logActivity('POT_PRICING_APPLIED_ALL', `Store-wide pot repricing: ${totalUpdated} With-Pot variant(s) updated across ${configs.length} product(s)`, { totalUpdated, products: results.map(r => ({ product: r.product, repriced: r.repriced ?? 0, error: r.error })) });
    return { products: configs.length, totalUpdated, results };
}

module.exports = { applyPotPricingToProduct, applyPotPricingToAllProducts };
