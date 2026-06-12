const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const { logActivity } = require('../services/activityService');

function getCreds() {
    const shop = process.env.SHOPIFY_STORE_DOMAIN;
    const token = process.env.ADMIN_API || process.env.SHOPIFY_ACCESS_TOKEN;
    return { shop, token };
}

// Fetch all collections (custom + smart) from Shopify
async function fetchShopifyCollections(shop, token) {
    const headers = { 'X-Shopify-Access-Token': token };
    const out = [];
    for (const kind of ['custom_collections', 'smart_collections']) {
        try {
            const res = await fetch(`https://${shop}/admin/api/2023-10/${kind}.json?limit=250`, { headers });
            if (!res.ok) {
                console.error(`Failed to fetch ${kind}:`, await res.text());
                continue;
            }
            const data = await res.json();
            const list = data[kind] || [];
            for (const c of list) {
                out.push({
                    id: c.id,
                    title: c.title,
                    handle: c.handle,
                    products_count: c.products_count ?? null,
                    type: kind === 'custom_collections' ? 'custom' : 'smart'
                });
            }
        } catch (e) {
            console.error(`Error fetching ${kind}:`, e.message);
        }
    }
    out.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    return out;
}

// GET /api/collections - list all Shopify collections, flagging which are selected
router.get('/', async (req, res) => {
    const { shop, token } = getCreds();
    if (!shop || !token) return res.status(500).json({ error: 'Shopify credentials not configured.' });
    try {
        const all = await fetchShopifyCollections(shop, token);
        const selRes = await pool.query('SELECT shopify_collection_id FROM synced_collections');
        const selected = new Set(selRes.rows.map(r => String(r.shopify_collection_id)));
        res.json(all.map(c => ({ ...c, selected: selected.has(String(c.id)) })));
    } catch (error) {
        console.error('List collections error:', error);
        res.status(500).json({ error: error.message });
    }
});

// GET /api/collections/selected - the collections currently chosen to sync
router.get('/selected', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM synced_collections ORDER BY title');
        res.json(result.rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// POST /api/collections/selected - replace the chosen collection set
// body: { collections: [{ id, title, handle }] }
router.post('/selected', async (req, res) => {
    const { collections } = req.body;
    if (!Array.isArray(collections)) return res.status(400).json({ error: 'collections array required' });
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('DELETE FROM synced_collections');
        for (const c of collections) {
            if (c.id == null) continue;
            await client.query(
                `INSERT INTO synced_collections (shopify_collection_id, title, handle)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (shopify_collection_id) DO UPDATE SET title = EXCLUDED.title, handle = EXCLUDED.handle`,
                [c.id, c.title || null, c.handle || null]
            );
        }
        await client.query('COMMIT');
        await logActivity('COLLECTIONS_UPDATED', `Set ${collections.length} synced collection(s)`, { count: collections.length });
        res.json({ success: true, count: collections.length });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Save selected collections error:', error);
        res.status(500).json({ error: error.message });
    } finally {
        client.release();
    }
});

module.exports = router;
