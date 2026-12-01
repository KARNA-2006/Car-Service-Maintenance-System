const mongoose = require('mongoose');

const productSchema = new mongoose.Schema(
    {
        sku: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            uppercase: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        category: {
            type: String,
            enum: ['Spare Part', 'Accessory'],
            required: true,
        },
        brand: {
            type: String,
            trim: true,
            default: 'OEM / Genuine',
        },
        compatibleVehicles: {
            type: [String],
            default: [],
        },
        description: {
            type: String,
            trim: true,
            default: '',
        },
        imageUrl: {
            type: String,
            trim: true,
            default: '',
        },
        price: {
            type: Number,
            required: true,
            min: 0.01,
        },
        stockQty: {
            type: Number,
            required: true,
            min: 0,
            default: 0,
        },
        warrantyMonths: {
            type: Number,
            min: 0,
            default: 6,
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model('Product', productSchema);