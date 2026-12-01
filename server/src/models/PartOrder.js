const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
    {
        product: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Product',
            required: true,
        },
        name: { type: String, required: true, trim: true },
        sku: { type: String, required: true, trim: true },
        category: { type: String, required: true },
        quantity: { type: Number, required: true, min: 0.01 },
        unitPrice: { type: Number, required: true, min: 0 },
        lineTotal: { type: Number, required: true, min: 0 },
    },
    { _id: false }
);

const partOrderSchema = new mongoose.Schema(
    {
        orderNumber: {
            type: String,
            required: true,
            unique: true,
            trim: true,
        },
        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        vehicle: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Vehicle',
            default: null,
        },
        items: {
            type: [orderItemSchema],
            validate: [(arr) => Array.isArray(arr) && arr.length > 0, 'At least one item is required'],
        },
        subtotal: { type: Number, required: true, min: 0 },
        taxRate: { type: Number, default: 18 },
        taxAmount: { type: Number, required: true, min: 0 },
        deliveryFee: { type: Number, default: 0, min: 0 },
        grandTotal: { type: Number, required: true, min: 0 },
        fulfillmentType: {
            type: String,
            enum: ['Garage Pickup', 'Home Delivery'],
            default: 'Garage Pickup',
        },
        deliveryAddress: {
            type: String,
            trim: true,
            default: '',
        },
        notes: {
            type: String,
            trim: true,
            default: '',
        },
        paymentMethod: {
            type: String,
            enum: ['Razorpay', 'UPI', 'Cash'],
            default: 'Cash',
        },
        paymentStatus: {
            type: String,
            enum: ['Pending', 'Paid', 'Failed', 'Refunded'],
            default: 'Pending',
        },
        upiReference: {
            type: String,
            trim: true,
            default: '',
        },
        razorpayOrderId: {
            type: String,
            trim: true,
            default: '',
        },
        razorpayPaymentId: {
            type: String,
            trim: true,
            default: '',
        },
        paidAt: {
            type: Date,
            default: null,
        },
        deliveredAt: {
            type: Date,
            default: null,
        },
        warrantyCardSent: {
            type: Boolean,
            default: false,
        },
        orderStatus: {
            type: String,
            enum: [
                'Placed',
                'Confirmed',
                'Packed',
                'Ready for Pickup',
                'Out for Delivery',
                'Delivered',
                'Cancelled',
            ],
            default: 'Placed',
        },
    },
    { timestamps: true }
);

module.exports = mongoose.model('PartOrder', partOrderSchema);