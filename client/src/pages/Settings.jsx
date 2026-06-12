import React, { useState, useEffect } from 'react';
import {
    Page, Layout, Card, Text, BlockStack, List, Badge, InlineStack,
    TextField, Button, Banner, Divider, Checkbox, Select
} from '@shopify/polaris';
import { SaveIcon, DeleteIcon, PlusIcon } from '@shopify/polaris-icons';

/* ONE set of pots: each pot size has one standard price, added on top of the
   plant's base price whenever a customer picks that pot. */
function PotPrices() {
    const [rows, setRows] = useState([]);
    const [invSizes, setInvSizes] = useState([]);
    const [newSize, setNewSize] = useState('');
    const [newPrice, setNewPrice] = useState('10.00');
    const [banner, setBanner] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => { fetchAll(); }, []);

    const fetchAll = async () => {
        try {
            const [pricesRes, invRes] = await Promise.all([
                fetch('/api/pot-prices'),
                fetch('/api/inventory')
            ]);
            const prices = await pricesRes.json();
            setRows(Array.isArray(prices) ? prices : []);
            const inv = await invRes.json();
            if (Array.isArray(inv)) setInvSizes([...new Set(inv.map(i => i.size).filter(Boolean))]);
        } catch (e) { console.error(e); }
    };

    const saveRow = async (pot_size, price) => {
        setBusy(true); setBanner(null);
        try {
            const res = await fetch('/api/pot-prices', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pot_size, price })
            });
            if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Save failed'); }
            const data = await res.json();
            const r = data.repriced;
            setBanner({
                tone: 'success',
                content: r && !r.error
                    ? `${pot_size} pot → +$${parseFloat(price).toFixed(2)}. Automatically repriced ${r.totalUpdated} With-Pot variant(s) across ${r.products} product(s) in Shopify.`
                    : `${pot_size} pot → +$${parseFloat(price).toFixed(2)} saved.${r?.error ? ' Store-wide repricing failed: ' + r.error : ''}`
            });
            setNewSize(''); setNewPrice('10.00');
            fetchAll();
        } catch (e) { setBanner({ tone: 'critical', content: e.message }); }
        finally { setBusy(false); }
    };

    const deleteRow = async (id) => { await fetch(`/api/pot-prices/${id}`, { method: 'DELETE' }); fetchAll(); };
    const updateLocal = (id, price) => setRows(prev => prev.map(r => r.id === id ? { ...r, price } : r));
    const missingSizes = invSizes.filter(s => !rows.some(r => (r.pot_size || '').trim().toLowerCase() === s.trim().toLowerCase()));

    return (
        <Card>
            <BlockStack gap="400">
                <Text variant="headingMd" as="h2">Pot prices — one set of pots</Text>
                <Text as="p" tone="subdued">
                    Standard price added on top of the plant's base price when a customer picks a pot of
                    this size. Fully dynamic: saving a change here automatically reprices the With-Pot
                    variants of EVERY configured product in Shopify (e.g. 6" $15 → $17 updates all 6"
                    houseplants at once). Per-plant price adjusters are in Product Config → Edit.
                </Text>
                {banner && <Banner tone={banner.tone} onDismiss={() => setBanner(null)}><p>{banner.content}</p></Banner>}

                {rows.map(r => (
                    <InlineStack key={r.id} gap="300" blockAlign="center" wrap={false}>
                        <div style={{ flex: 2 }}><Text variant="bodyMd" fontWeight="semibold">{r.pot_size} pot</Text></div>
                        <div style={{ flex: 1 }}>
                            <TextField label="Price" labelHidden type="number" prefix="+$"
                                value={r.price?.toString() ?? ''} onChange={(v) => updateLocal(r.id, v)} autoComplete="off" />
                        </div>
                        <Button icon={SaveIcon} onClick={() => saveRow(r.pot_size, r.price)} loading={busy} accessibilityLabel={`Save ${r.pot_size}`} />
                        <Button icon={DeleteIcon} tone="critical" variant="tertiary" onClick={() => deleteRow(r.id)} accessibilityLabel={`Delete ${r.pot_size}`} />
                    </InlineStack>
                ))}

                {missingSizes.length > 0 && (
                    <Banner tone="warning">
                        <p>Pot sizes in your inventory without a price yet: {missingSizes.join(', ')} (they fall back to $10).</p>
                    </Banner>
                )}

                <Divider />
                <InlineStack gap="300" blockAlign="end" wrap={false}>
                    <div style={{ flex: 2 }}>
                        {missingSizes.length > 0
                            ? <Select label="Pot size" options={[{ label: 'Choose…', value: '' }, ...missingSizes.map(s => ({ label: s, value: s }))]} value={newSize} onChange={setNewSize} />
                            : <TextField label="Pot size" placeholder='e.g. 6", 1 gal' value={newSize} onChange={setNewSize} autoComplete="off" />}
                    </div>
                    <div style={{ flex: 1 }}>
                        <TextField label="Price" type="number" prefix="+$" value={newPrice} onChange={setNewPrice} autoComplete="off" />
                    </div>
                    <Button icon={PlusIcon} variant="primary" disabled={!newSize.trim()} onClick={() => saveRow(newSize, newPrice)} loading={busy}>Add</Button>
                </InlineStack>
            </BlockStack>
        </Card>
    );
}

/* Per plant-size behavior. Built-in defaults: 2 inch & 5 gal+ = no pot UI;
   4 inch = pot mandatory (no bare-root choice); everything else = optional. */
function PlantSizeRules() {
    const [rows, setRows] = useState([]);
    const [newSize, setNewSize] = useState('');
    const [newMode, setNewMode] = useState('optional');
    const [banner, setBanner] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => { fetchRows(); }, []);
    const fetchRows = async () => {
        try {
            const res = await fetch('/api/no-pot-discounts');
            const data = await res.json();
            setRows(Array.isArray(data) ? data : []);
        } catch (e) { console.error(e); }
    };

    const modeOf = (r) => r.pots_offered === false ? 'none' : (r.bare_root_option === false ? 'required' : 'optional');
    const saveRow = async (plant_size, mode) => {
        setBusy(true); setBanner(null);
        try {
            const body = {
                plant_size, amount: 0,
                pots_offered: mode !== 'none',
                bare_root_option: mode === 'none' ? null : mode === 'optional'
            };
            const res = await fetch('/api/no-pot-discounts', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
            });
            if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Save failed'); }
            setBanner({ tone: 'success', content: `Saved rule for ${plant_size}.` });
            setNewSize('');
            fetchRows();
        } catch (e) { setBanner({ tone: 'critical', content: e.message }); }
        finally { setBusy(false); }
    };
    const deleteRow = async (id) => { await fetch(`/api/no-pot-discounts/${id}`, { method: 'DELETE' }); fetchRows(); };

    const modeOptions = [
        { label: 'Pot optional (base price + pot, No-Pot choice shown)', value: 'optional' },
        { label: 'Pot always included (no bare-root choice, like 4 inch)', value: 'required' },
        { label: 'No pots — bare-root / as-is (like 2 inch, 5 gal+)', value: 'none' }
    ];

    return (
        <Card>
            <BlockStack gap="400">
                <Text variant="headingMd" as="h2">Plant size rules</Text>
                <Text as="p" tone="subdued">
                    Built-in defaults: 2 inch and 5 gal+ have no pot UI; 4 inch always includes the
                    decorative pot; all other sizes offer the choice. Add a row only to override a size.
                    Per-product overrides are in Product Config → Edit.
                </Text>
                {banner && <Banner tone={banner.tone} onDismiss={() => setBanner(null)}><p>{banner.content}</p></Banner>}

                {rows.map(r => (
                    <InlineStack key={r.id} gap="300" blockAlign="center" wrap={false}>
                        <div style={{ flex: 1 }}><Text variant="bodyMd" fontWeight="semibold">{r.plant_size}</Text></div>
                        <div style={{ flex: 3 }}>
                            <Select label="Rule" labelHidden options={modeOptions} value={modeOf(r)}
                                onChange={(v) => setRows(prev => prev.map(x => x.id === r.id ? { ...x, pots_offered: v !== 'none', bare_root_option: v === 'none' ? null : v === 'optional' } : x))} />
                        </div>
                        <Button icon={SaveIcon} onClick={() => saveRow(r.plant_size, modeOf(r))} loading={busy} accessibilityLabel={`Save ${r.plant_size}`} />
                        <Button icon={DeleteIcon} tone="critical" variant="tertiary" onClick={() => deleteRow(r.id)} accessibilityLabel={`Delete ${r.plant_size}`} />
                    </InlineStack>
                ))}

                <Divider />
                <InlineStack gap="300" blockAlign="end" wrap={false}>
                    <div style={{ flex: 1 }}>
                        <TextField label="Plant size" placeholder='e.g. 5 gal' value={newSize} onChange={setNewSize} autoComplete="off" />
                    </div>
                    <div style={{ flex: 3 }}>
                        <Select label="Rule" options={modeOptions} value={newMode} onChange={setNewMode} />
                    </div>
                    <Button icon={PlusIcon} variant="primary" disabled={!newSize.trim()} onClick={() => saveRow(newSize, newMode)} loading={busy}>Add</Button>
                </InlineStack>
            </BlockStack>
        </Card>
    );
}

function Settings() {
    return (
        <Page title="Settings">
            <Layout>
                <Layout.Section>
                    <PotPrices />
                </Layout.Section>

                <Layout.Section>
                    <PlantSizeRules />
                </Layout.Section>

                <Layout.Section>
                    <Card>
                        <BlockStack gap="400">
                            <Text variant="headingMd" as="h2">System Configuration</Text>
                            <Text as="p">Your app is currently using the <strong>Admin API Token</strong> from your environment variables for Shopify communication.</Text>
                            <InlineStack gap="200">
                                <Badge tone="success">Connected to API</Badge>
                                <Badge tone="info">Railway Environment</Badge>
                            </InlineStack>
                        </BlockStack>
                    </Card>
                </Layout.Section>

                <Layout.Section>
                    <Card>
                        <BlockStack gap="400">
                            <Text variant="headingMd" as="h2">Webhook Configuration</Text>
                            <Text as="p">If you are moving from local development to Railway, these webhooks should be updated in your Shopify App setup:</Text>
                            <List>
                                <List.Item>Orders Create: <code>/api/webhooks/orders/create</code></List.Item>
                                <List.Item>Orders Cancelled: <code>/api/webhooks/orders/cancelled</code></List.Item>
                            </List>
                        </BlockStack>
                    </Card>
                </Layout.Section>
            </Layout>
        </Page>
    );
}

export default Settings;
