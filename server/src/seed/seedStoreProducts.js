require('dotenv').config();
const mongoose = require('mongoose');
const config = require('../config/env');
const Product = require('../models/Product');

const SAMPLE_PRODUCTS = [
    {
        sku: 'BRK-PAD-FR-01',
        name: 'Front Ceramic Brake Pad Set',
        category: 'Spare Part',
        brand: 'Bosch',
        compatibleVehicles: ['Hyundai Creta', 'Kia Seltos', 'Hyundai i20'],
        description: 'Low-dust ceramic front brake pads with wear sensors for smooth stopping power.',
        price: 2450,
        stockQty: 18,
        warrantyMonths: 12,
        isActive: true,
    },
    {
        sku: 'OIL-FLT-SYN-02',
        name: 'High-Flow Synthetic Oil Filter',
        category: 'Spare Part',
        brand: 'Mann-Filter',
        compatibleVehicles: ['Maruti Swift', 'Baleno', 'Dzire'],
        description: 'Pleated high-efficiency filter media engineered for full-synthetic oil intervals.',
        price: 420,
        stockQty: 35,
        warrantyMonths: 6,
        isActive: true,
    },
    {
        sku: 'AIR-FLT-CAB-03',
        name: 'Activated Carbon Cabin Air Filter',
        category: 'Spare Part',
        brand: 'Purolator',
        compatibleVehicles: ['Honda City', 'Amaze', 'Hyundai Venue'],
        description: 'Captures fine dust, pollen, and cabin odors while preserving AC airflow.',
        price: 680,
        stockQty: 24,
        warrantyMonths: 6,
        isActive: true,
    },
    {
        sku: 'WIP-BLD-PAIR-04',
        name: 'Aero Frameless Wiper Blade Pair (24" + 16")',
        category: 'Spare Part',
        brand: 'Valeo',
        compatibleVehicles: ['Hyundai Creta', 'Tata Nexon', 'Mahindra XUV300'],
        description: 'All-weather natural rubber blades for streak-free wiping in heavy rain.',
        price: 890,
        stockQty: 20,
        warrantyMonths: 6,
        isActive: true,
    },
    {
        sku: 'ACC-MAT-7D-05',
        name: 'Custom-Fit 7D Floor Mat Set (5-Seater)',
        category: 'Accessory',
        brand: 'Autofurnish',
        compatibleVehicles: ['Hyundai Creta', 'Tata Nexon', 'Maruti Brezza'],
        description: 'Waterproof, stain-resistant leatherette floor mats with removable top coil layer.',
        price: 3299,
        stockQty: 12,
        warrantyMonths: 12,
        isActive: true,
    },
    {
        sku: 'ACC-VCM-WRL-06',
        name: 'Cordless Car Vacuum Cleaner & Inflator',
        category: 'Accessory',
        brand: '70mai',
        compatibleVehicles: ['Universal'],
        description: 'Compact USB-C rechargeable vacuum with HEPA filter and crevice nozzle for cabin care.',
        price: 1899,
        stockQty: 15,
        warrantyMonths: 12,
        isActive: true,
    },
    {
        sku: 'ACC-CHG-PD65-07',
        name: '65W Dual-Port Fast Car Charger (USB-C + USB-A)',
        category: 'Accessory',
        brand: 'Portronics',
        compatibleVehicles: ['Universal'],
        description: 'Flush 12V/24V socket charger with surge and over-temperature protection.',
        price: 799,
        stockQty: 30,
        warrantyMonths: 12,
        isActive: true,
    },
    {
        sku: 'ACC-SUN-MAG-08',
        name: 'Magnetic Cabin Sunshade Set (4 Windows)',
        category: 'Accessory',
        brand: '3M',
        compatibleVehicles: ['Hyundai Creta', 'Honda City', 'Kia Sonet'],
        description: 'Heat-reducing mesh sunshades that snap onto window frames without suction cups.',
        price: 1250,
        stockQty: 14,
        warrantyMonths: 6,
        isActive: true,
    },
];

async function runSeed() {
    const mongoUri = config.mongoUri || process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!mongoUri) {
        throw new Error('MongoDB connection string not found in config/env or environment variables.');
    }

    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB for store catalog seeding...');

    for (const item of SAMPLE_PRODUCTS) {
        await Product.updateOne(
            { sku: item.sku },
            { $set: item },
            { upsert: true }
        );
    }

    console.log(`Seeded/updated ${SAMPLE_PRODUCTS.length} spare parts and car accessories.`);
    await mongoose.disconnect();
}

runSeed().catch(async (err) => {
    console.error('Store seed failed:', err);
    await mongoose.disconnect().catch(() => { });
    process.exit(1);
});