const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const {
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
} = require('../controllers/storeController');

const router = express.Router();

router.use(protect);

// Catalog routes
router.get('/products', listProducts);
router.post('/products', authorize('admin'), createProduct);
router.put('/products/:id', authorize('admin'), updateProduct);
router.delete('/products/:id', authorize('admin'), deleteProduct);

// Order routes
router.get('/orders', listOrders);
router.post('/orders', authorize('customer'), createOrder);
router.post('/orders/:id/razorpay/order', authorize('customer', 'admin'), createOrderRazorpay);
router.post('/orders/:id/razorpay/verify', authorize('customer', 'admin'), verifyOrderRazorpay);
router.patch('/orders/:id/pay', authorize('admin'), markOrderPaid);
router.patch('/orders/:id/status', authorize('customer', 'admin'), updateOrderStatus);
router.get('/orders/:id/warranty', authorize('customer', 'admin'), downloadOrderWarrantyPdf);

module.exports = router;