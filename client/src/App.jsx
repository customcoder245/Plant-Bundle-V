import React from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { Frame, Navigation } from '@shopify/polaris';
import { HomeIcon, ColorIcon, InventoryIcon, ProductIcon, ImageIcon, ClockIcon, SettingsIcon, PlusIcon } from '@shopify/polaris-icons';
import Dashboard from './pages/Dashboard';
import PotColors from './pages/PotColors';
import Inventory from './pages/Inventory';
import PlantInventory from './pages/PlantInventory';
import ProductConfig from './pages/ProductConfig';
import Images from './pages/Images';
import ActivityLog from './pages/ActivityLog';
import Settings from './pages/Settings';
import AddPlantProduct from './pages/AddPlantProduct';
import BundleBuilder from './pages/BundleBuilder';
import Collections from './pages/Collections';

function App() {
    const location = useLocation();

    const navigationMarkup = (
        <Navigation location={location.pathname}>
            <Navigation.Section
                items={[
                    { url: '/', label: 'Dashboard', icon: HomeIcon },
                    { url: '/products', label: 'Houseplants', icon: ProductIcon },
                    { url: '/collections', label: 'Collections', icon: ProductIcon },
                    { url: '/pot-colors', label: 'Pot Library', icon: ColorIcon },
                    { url: '/inventory', label: 'Pot Inventory', icon: InventoryIcon },
                    { url: '/plant-inventory', label: 'Plant Inventory', icon: ProductIcon },
                    { url: '/images', label: 'Visual Library', icon: ImageIcon },
                    { url: '/activity', label: 'Activity Log', icon: ClockIcon },
                    { url: '/settings', label: 'Settings', icon: SettingsIcon },
                ]}
            />
        </Navigation>
    );

    return (
        <Frame navigation={navigationMarkup}>
            <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/builder" element={<BundleBuilder />} />
                <Route path="/collections" element={<Collections />} />
                <Route path="/add-product" element={<AddPlantProduct />} />
                <Route path="/pot-colors" element={<PotColors />} />
                <Route path="/inventory" element={<Inventory />} />
                <Route path="/plant-inventory" element={<PlantInventory />} />
                <Route path="/products" element={<ProductConfig />} />
                <Route path="/images" element={<Images />} />
                <Route path="/activity" element={<ActivityLog />} />
                <Route path="/settings" element={<Settings />} />
            </Routes>
        </Frame>
    );
}

export default App;
