const PDFDocument = require('pdfkit');
const nodemailer = require('nodemailer');
const Product = require('../models/Product');
const PartOrder = require('../models/PartOrder');
const GarageSetting = require('../models/GarageSetting');
const config = require('../config/env');
const { generateRef, roundCurrency } = require('../utils/codeGenerator');
const { createRazorpayOrder, verifyRazorpaySignature } = require('../services/razorpayService');

const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
const smtpPort = Number(process.env.SMTP_PORT || 587);
const smtpSecure =
    process.env.SMTP_SECURE !== undefined
        ? String(process.env.SMTP_SECURE).toLowerCase() === 'true'
        : smtpPort === 465;
const mailUser = process.env.SMTP_USER;
const mailPass = process.env.SMTP_PASS;
const mailFrom = process.env.EMAIL_FROM || `"ApexAuto" <${mailUser}>`;

const mailTransporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    auth: mailUser && mailPass ? { user: mailUser, pass: mailPass } : undefined,
});

function emitStoreUpdate(req, payload) {
    const io = req.app?.get('io');
    if (io) {
        io.emit('store:updated', payload);
    }
}

function buildWarrantyPdfBuffer(order, customer, productsById, deliveredDate) {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: 'A4', margin: 50 });
        const chunks = [];

        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        doc.fontSize(20).text('APEXAUTO — SPARE PART WARRANTY CARD', { align: 'center' });
        doc.moveDown(0.4);
        doc.fontSize(10)
            .fillColor('#555555')
            .text(`Order Number: ${order.orderNumber} | Order ID: ${order._id}`, { align: 'center' });
        doc.moveDown(1.5);

        doc.fillColor('#000000').fontSize(11);
        doc.text(`Customer Name: ${customer?.name || 'Valued Customer'}`);
        doc.text(`Customer Email: ${customer?.email || 'N/A'}`);
        doc.text(`Delivery Date: ${deliveredDate.toDateString()}`);
        doc.moveDown(1.2);

        doc.fontSize(13).text('Warranty Coverage Details', { underline: true });
        doc.moveDown(0.6);

        order.items.forEach((item, idx) => {
            const product = productsById.get(String(item.product));
            const months = product && Number(product.warrantyMonths) > 0
                ? Number(product.warrantyMonths)
                : 6;

            const expiryDate = new Date(deliveredDate);
            expiryDate.setMonth(expiryDate.getMonth() + months);

            doc.fontSize(11)
                .fillColor('#000000')
                .text(`${idx + 1}. ${item.name} (SKU: ${item.sku}) — Qty: ${item.quantity}`);
            doc.fontSize(10)
                .fillColor('#333333')
                .text(`   Warranty Period: ${months} Months | Valid Until: ${expiryDate.toDateString()}`);
            doc.moveDown(0.5);
        });

        doc.moveDown(1.2);
        doc.fontSize(9.5)
            .fillColor('#555555')
            .text(
                'Note: Warranty covers manufacturing defects from the delivery date shown above. ' +
                'Physical damage, improper installation, or normal wear and tear may not be covered. ' +
                'Keep this warranty card and your order number handy for any warranty claim.'
            );

        doc.end();
    });
}

async function generateWarrantyPdfForOrder(orderId) {
    const populatedOrder = await PartOrder.findById(orderId).populate('customer', 'name email');
    if (!populatedOrder) {
        return { error: 'Order not found', statusCode: 404 };
    }

    const productIds = populatedOrder.items.map((item) => item.product).filter(Boolean);
    const products = await Product.find({ _id: { $in: productIds } }).select('warrantyMonths');
    const productsById = new Map(products.map((p) => [String(p._id), p]));

    const deliveredDate = populatedOrder.deliveredAt
        ? new Date(populatedOrder.deliveredAt)
        : new Date(populatedOrder.updatedAt || Date.now());

    const pdfBuffer = await buildWarrantyPdfBuffer(
        populatedOrder,
        populatedOrder.customer,
        productsById,
        deliveredDate
    );

    return { order: populatedOrder, pdfBuffer };
}

async function sendOrderWarrantyEmail(orderDoc) {
    if (!mailUser || !mailPass) {
        console.warn('Warranty email skipped: SMTP_USER or SMTP_PASS is not configured');
        return false;
    }

    const generated = await generateWarrantyPdfForOrder(orderDoc._id);
    if (generated.error || !generated.order?.customer?.email) {
        console.warn('Warranty email skipped: customer email or order missing');
        return false;
    }

    const { order, pdfBuffer } = generated;

    await mailTransporter.sendMail({
        from: mailFrom,
        to: order.customer.email,
        subject: `Warranty Card for Order ${order.orderNumber} — ApexAuto`,
        text:
            `Hello ${order.customer.name || 'Customer'},\n\n` +
            `Your order ${order.orderNumber} has been marked as Delivered.\n` +
            `Please find your spare part warranty card attached as a PDF.\n\n` +
            `Thank you for choosing ApexAuto.`,
        attachments: [
            {
                filename: `Warranty-Card-${order.orderNumber}.pdf`,
                content: pdfBuffer,
                contentType: 'application/pdf',
            },
        ],
    });

    return true;
}

async function downloadOrderWarrantyPdf(req, res, next) {
    try {
        const order = await PartOrder.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (req.user.role === 'customer' && order.customer.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Access denied' });
        }

        if (order.orderStatus !== 'Delivered') {
            return res.status(400).json({
                message: 'Warranty card is available once the order is marked as Delivered',
            });
        }

        const generated = await generateWarrantyPdfForOrder(order._id);
        if (generated.error) {
            return res.status(generated.statusCode || 400).json({ message: generated.error });
        }

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
            'Content-Disposition',
            `attachment; filename="Warranty-Card-${generated.order.orderNumber}.pdf"`
        );
        return res.send(generated.pdfBuffer);
    } catch (error) {
        next(error);
    }
}

async function listProducts(req, res, next) {
    try {
        const filter = {};
        if (req.user.role === 'customer') {
            filter.isActive = true;
        } else if (req.query.includeInactive !== 'true') {
            filter.isActive = true;
        }

        if (req.query.category && ['Spare Part', 'Accessory'].includes(req.query.category)) {
            filter.category = req.query.category;
        }

        if (req.query.search && String(req.query.search).trim()) {
            const q = String(req.query.search).trim();
            filter.$or = [
                { name: { $regex: q, $options: 'i' } },
                { sku: { $regex: q, $options: 'i' } },
                { brand: { $regex: q, $options: 'i' } },
                { compatibleVehicles: { $regex: q, $options: 'i' } },
            ];
        }

        const products = await Product.find(filter).sort({ createdAt: -1 });
        return res.json({ products });
    } catch (error) {
        next(error);
    }
}

async function createProduct(req, res, next) {
    try {
        const {
            sku,
            name,
            category,
            brand,
            compatibleVehicles,
            description,
            imageUrl,
            price,
            stockQty,
            warrantyMonths,
        } = req.body;

        if (!sku || !name || !['Spare Part', 'Accessory'].includes(category)) {
            return res.status(400).json({
                message: 'SKU, name, and valid category (Spare Part or Accessory) are required',
            });
        }

        const numericPrice = roundCurrency(Number(price));
        const numericStock = Math.max(0, Number(stockQty) || 0);
        if (Number.isNaN(numericPrice) || numericPrice <= 0) {
            return res.status(400).json({ message: 'Price must be greater than 0' });
        }

        const vehiclesArray = Array.isArray(compatibleVehicles)
            ? compatibleVehicles.map((v) => String(v).trim()).filter(Boolean)
            : String(compatibleVehicles || '')
                .split(',')
                .map((v) => v.trim())
                .filter(Boolean);

        const product = await Product.create({
            sku: String(sku).trim().toUpperCase(),
            name: String(name).trim(),
            category,
            brand: brand ? String(brand).trim() : 'OEM / Genuine',
            compatibleVehicles: vehiclesArray,
            description: description ? String(description).trim() : '',
            imageUrl: imageUrl ? String(imageUrl).trim() : '',
            price: numericPrice,
            stockQty: numericStock,
            warrantyMonths: Math.max(0, Number(warrantyMonths) || 6),
            isActive: true,
            createdBy: req.user._id,
        });

        emitStoreUpdate(req, { type: 'product', productId: product._id });
        return res.status(201).json({ message: 'Catalog item added', product });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ message: 'A product with this SKU already exists' });
        }
        next(error);
    }
}

async function updateProduct(req, res, next) {
    try {
        const product = await Product.findById(req.params.id);
        if (!product) return res.status(404).json({ message: 'Product not found' });

        const {
            name,
            category,
            brand,
            compatibleVehicles,
            description,
            imageUrl,
            price,
            stockQty,
            warrantyMonths,
            isActive,
        } = req.body;

        if (name !== undefined) product.name = String(name).trim();
        if (category !== undefined && ['Spare Part', 'Accessory'].includes(category)) {
            product.category = category;
        }
        if (brand !== undefined) product.brand = String(brand).trim();
        if (description !== undefined) product.description = String(description).trim();
        if (imageUrl !== undefined) product.imageUrl = String(imageUrl).trim();
        if (typeof isActive === 'boolean') product.isActive = isActive;

        if (price !== undefined) {
            const p = roundCurrency(Number(price));
            if (Number.isNaN(p) || p <= 0) {
                return res.status(400).json({ message: 'Price must be greater than 0' });
            }
            product.price = p;
        }

        if (stockQty !== undefined) {
            const s = Number(stockQty);
            if (Number.isNaN(s) || s < 0) {
                return res.status(400).json({ message: 'Stock quantity cannot be negative' });
            }
            product.stockQty = s;
        }

        if (warrantyMonths !== undefined) {
            product.warrantyMonths = Math.max(0, Number(warrantyMonths) || 0);
        }

        if (compatibleVehicles !== undefined) {
            product.compatibleVehicles = Array.isArray(compatibleVehicles)
                ? compatibleVehicles.map((v) => String(v).trim()).filter(Boolean)
                : String(compatibleVehicles)
                    .split(',')
                    .map((v) => v.trim())
                    .filter(Boolean);
        }

        await product.save();
        emitStoreUpdate(req, { type: 'product', productId: product._id });
        return res.json({ message: 'Product updated', product });
    } catch (error) {
        next(error);
    }
}

async function deleteProduct(req, res, next) {
    try {
        const product = await Product.findById(req.params.id);
        if (!product) return res.status(404).json({ message: 'Product not found' });

        product.isActive = false;
        await product.save();
        emitStoreUpdate(req, { type: 'product', productId: product._id });
        return res.json({ message: 'Product removed from active catalog', product });
    } catch (error) {
        next(error);
    }
}

async function listOrders(req, res, next) {
    try {
        const filter = {};
        if (req.user.role === 'customer') {
            filter.customer = req.user._id;
        }
        if (req.query.orderStatus) {
            filter.orderStatus = req.query.orderStatus;
        }

        const orders = await PartOrder.find(filter)
            .populate('customer', 'name email phone')
            .populate('vehicle', 'registrationNumber make model year')
            .sort({ createdAt: -1 });

        return res.json({ orders });
    } catch (error) {
        next(error);
    }
}

async function createOrder(req, res, next) {
    const decremented = [];
    try {
        if (req.user.role !== 'customer') {
            return res.status(403).json({ message: 'Only customers can place spare parts or accessory orders' });
        }

        const {
            items,
            vehicleId,
            fulfillmentType = 'Garage Pickup',
            deliveryAddress = '',
            paymentMethod = 'Cash',
            upiReference = '',
            notes = '',
        } = req.body;

        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ message: 'Your cart is empty' });
        }

        if (!['Garage Pickup', 'Home Delivery'].includes(fulfillmentType)) {
            return res.status(400).json({ message: 'Invalid fulfillment type' });
        }

        if (!['Razorpay', 'UPI', 'Cash'].includes(paymentMethod)) {
            return res.status(400).json({ message: 'Invalid payment method' });
        }

        if (fulfillmentType === 'Home Delivery' && !String(deliveryAddress || '').trim()) {
            return res.status(400).json({ message: 'Delivery address is required for Home Delivery' });
        }

        if (paymentMethod === 'UPI' && String(upiReference || '').trim().length < 4) {
            return res.status(400).json({ message: 'Enter a valid UPI reference ID (at least 4 characters)' });
        }

        const orderItems = [];
        for (const rawItem of items) {
            const productId = rawItem.productId || rawItem._id;
            const qty = roundCurrency(Number(rawItem.quantity));
            if (!productId || Number.isNaN(qty) || qty <= 0) {
                throw Object.assign(new Error('Each cart item must have a valid positive quantity'), {
                    statusCode: 400,
                });
            }

            const updatedProd = await Product.findOneAndUpdate(
                { _id: productId, isActive: true, stockQty: { $gte: qty } },
                { $inc: { stockQty: -qty } },
                { new: true }
            );

            if (!updatedProd) {
                const existingProd = await Product.findById(productId);
                const msg = !existingProd || !existingProd.isActive
                    ? 'One of the selected items is unavailable'
                    : `Insufficient stock for "${existingProd.name}" (available: ${existingProd.stockQty})`;
                throw Object.assign(new Error(msg), { statusCode: 400 });
            }

            decremented.push({ productId: updatedProd._id, qty });

            const lineTotal = roundCurrency(qty * updatedProd.price);
            orderItems.push({
                product: updatedProd._id,
                name: updatedProd.name,
                sku: updatedProd.sku,
                category: updatedProd.category,
                quantity: qty,
                unitPrice: updatedProd.price,
                lineTotal,
            });
        }

        const settings = await GarageSetting.getSettings();
        const taxRate = settings.taxRate ?? 18;
        const subtotal = roundCurrency(orderItems.reduce((sum, i) => sum + i.lineTotal, 0));
        const deliveryFee = fulfillmentType === 'Home Delivery' && subtotal < 1000 ? 99 : 0;
        const taxAmount = roundCurrency((subtotal * taxRate) / 100);
        const grandTotal = roundCurrency(subtotal + taxAmount + deliveryFee);

        const isManualPaidNow = paymentMethod === 'UPI';

        const order = await PartOrder.create({
            orderNumber: generateRef('ORD'),
            customer: req.user._id,
            vehicle: vehicleId || null,
            items: orderItems,
            subtotal,
            taxRate,
            taxAmount,
            deliveryFee,
            grandTotal,
            fulfillmentType,
            deliveryAddress: fulfillmentType === 'Home Delivery' ? String(deliveryAddress).trim() : '',
            notes: notes ? String(notes).trim() : '',
            paymentMethod,
            paymentStatus: isManualPaidNow ? 'Paid' : 'Pending',
            upiReference: paymentMethod === 'UPI' ? String(upiReference).trim() : '',
            paidAt: isManualPaidNow ? new Date() : null,
            orderStatus: 'Placed',
        });

        const populated = await PartOrder.findById(order._id)
            .populate('customer', 'name email phone')
            .populate('vehicle', 'registrationNumber make model year');

        emitStoreUpdate(req, {
            type: 'order',
            orderId: order._id,
            customerId: order.customer,
        });

        return res.status(201).json({
            message: isManualPaidNow
                ? `Order ${order.orderNumber} placed and UPI payment recorded`
                : `Order ${order.orderNumber} placed`,
            order: populated,
        });
    } catch (error) {
        for (const d of decremented) {
            await Product.findByIdAndUpdate(d.productId, { $inc: { stockQty: d.qty } });
        }
        next(error);
    }
}

async function createOrderRazorpay(req, res, next) {
    try {
        if (!config.isRazorpayConfigured()) {
            return res.status(503).json({
                message: 'Razorpay is not configured. Choose UPI or Cash instead.',
                razorpayConfigured: false,
            });
        }

        const order = await PartOrder.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (req.user.role === 'customer' && order.customer.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Access denied' });
        }

        if (order.orderStatus === 'Cancelled') {
            return res.status(400).json({ message: 'Cannot pay for a cancelled order' });
        }

        if (order.paymentStatus === 'Paid') {
            return res.status(400).json({ message: 'Order is already paid' });
        }

        const rpOrder = await createRazorpayOrder({
            amountInRupees: order.grandTotal,
            receipt: `${order.orderNumber}-${Date.now()}`,
            notes: {
                orderId: order._id.toString(),
                orderNumber: order.orderNumber,
            },
        });

        order.paymentMethod = 'Razorpay';
        order.razorpayOrderId = rpOrder.id;
        await order.save();

        return res.status(201).json({
            order: rpOrder,
            keyId: process.env.RAZORPAY_KEY_ID,
            orderNumber: order.orderNumber,
        });
    } catch (error) {
        next(error);
    }
}

async function verifyOrderRazorpay(req, res, next) {
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
        const order = await PartOrder.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (req.user.role === 'customer' && order.customer.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Access denied' });
        }

        if (order.paymentStatus === 'Paid') {
            return res.status(409).json({ message: 'Order payment is already verified' });
        }

        const valid = verifyRazorpaySignature({
            orderId: razorpay_order_id,
            paymentId: razorpay_payment_id,
            signature: razorpay_signature,
        });

        if (!valid) {
            order.paymentStatus = 'Failed';
            await order.save();
            return res.status(400).json({ message: 'Razorpay payment signature verification failed' });
        }

        order.paymentMethod = 'Razorpay';
        order.paymentStatus = 'Paid';
        order.razorpayOrderId = razorpay_order_id;
        order.razorpayPaymentId = razorpay_payment_id;
        order.paidAt = new Date();
        if (order.orderStatus === 'Placed') {
            order.orderStatus = 'Confirmed';
        }
        await order.save();

        emitStoreUpdate(req, {
            type: 'order',
            orderId: order._id,
            customerId: order.customer,
        });

        return res.json({ message: 'Order payment verified and marked Paid', order });
    } catch (error) {
        next(error);
    }
}

async function markOrderPaid(req, res, next) {
    try {
        const { method = 'Cash', upiReference = '' } = req.body;
        const order = await PartOrder.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (order.orderStatus === 'Cancelled') {
            return res.status(400).json({ message: 'Cannot mark a cancelled order as paid' });
        }

        if (order.paymentStatus === 'Paid') {
            return res.status(400).json({ message: 'Order is already paid' });
        }

        if (method === 'UPI' && String(upiReference).trim().length < 4) {
            return res.status(400).json({ message: 'UPI reference ID is required for UPI payment' });
        }

        order.paymentMethod = ['Cash', 'UPI', 'Razorpay'].includes(method) ? method : 'Cash';
        order.paymentStatus = 'Paid';
        if (order.paymentMethod === 'UPI') {
            order.upiReference = String(upiReference).trim();
        }
        order.paidAt = new Date();
        if (order.orderStatus === 'Placed') {
            order.orderStatus = 'Confirmed';
        }
        await order.save();

        emitStoreUpdate(req, {
            type: 'order',
            orderId: order._id,
            customerId: order.customer,
        });

        return res.json({ message: 'Order payment recorded as Paid', order });
    } catch (error) {
        next(error);
    }
}

async function updateOrderStatus(req, res, next) {
    try {
        const { orderStatus } = req.body;
        const allowedStatuses = [
            'Placed',
            'Confirmed',
            'Packed',
            'Ready for Pickup',
            'Out for Delivery',
            'Delivered',
            'Cancelled',
        ];
        if (!allowedStatuses.includes(orderStatus)) {
            return res.status(400).json({ message: 'Invalid order status' });
        }

        const order = await PartOrder.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (req.user.role === 'customer') {
            if (order.customer.toString() !== req.user._id.toString()) {
                return res.status(403).json({ message: 'Access denied' });
            }
            if (orderStatus !== 'Cancelled') {
                return res.status(403).json({ message: 'Customers can only cancel orders' });
            }
            const cancellableBeforeDispatch = [
                'Placed',
                'Confirmed',
                'Packed',
                'Ready for Pickup',
            ];
            if (!cancellableBeforeDispatch.includes(order.orderStatus)) {
                return res.status(400).json({
                    message: 'Orders can no longer be cancelled once Out for Delivery or Delivered',
                });
            }
        }

        if (order.orderStatus === 'Delivered' && orderStatus !== 'Delivered') {
            return res.status(400).json({ message: 'Delivered orders cannot be changed' });
        }

        if (orderStatus === 'Delivered' && order.paymentStatus !== 'Paid') {
            return res.status(400).json({
                message: 'Complete payment (Razorpay, UPI, or Cash) before marking order Delivered',
            });
        }

        const isNewlyDelivered = orderStatus === 'Delivered' && order.orderStatus !== 'Delivered';
        const isNewlyCancelled = orderStatus === 'Cancelled' && order.orderStatus !== 'Cancelled';
        const wasAlreadyPaid = order.paymentStatus === 'Paid';

        if (isNewlyCancelled) {
            for (const item of order.items) {
                await Product.findByIdAndUpdate(item.product, { $inc: { stockQty: item.quantity } });
            }
            if (wasAlreadyPaid) {
                order.paymentStatus = 'Refunded';
            }
        }

        order.orderStatus = orderStatus;
        if (isNewlyDelivered && !order.deliveredAt) {
            order.deliveredAt = new Date();
        }
        await order.save();

        let warrantyCardEmailed = false;
        if (isNewlyDelivered && !order.warrantyCardSent) {
            try {
                warrantyCardEmailed = await sendOrderWarrantyEmail(order);
                if (warrantyCardEmailed) {
                    order.warrantyCardSent = true;
                    await order.save();
                }
            } catch (mailError) {
                console.error('Failed to send warranty card email:', mailError);
            }
        }

        const refundPending = isNewlyCancelled && wasAlreadyPaid;

        emitStoreUpdate(req, {
            type: 'order',
            orderId: order._id,
            customerId: order.customer,
            warrantyCardEmailed,
            refundPending,
        });

        return res.json({
            message: refundPending
                ? `Order ${order.orderNumber} cancelled. Amount will be credited soon.`
                : isNewlyCancelled
                    ? `Order ${order.orderNumber} has been cancelled`
                    : `Order status updated to ${orderStatus}`,
            warrantyCardEmailed,
            refundPending,
            order,
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    listProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    listOrders,
    createOrder,
    createOrderRazorpay,
    verifyOrderRazorpay,
    markOrderPaid,
    updateOrderStatus,
    downloadOrderWarrantyPdf,
};