import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
    ShoppingBag,
    ShoppingCart,
    Plus,
    Minus,
    Trash2,
    PackageCheck,
    CreditCard,
    Wrench,
    Sparkles,
    CheckCircle2,
    ShieldCheck,
    FileDown,
    XCircle,
} from 'lucide-react';
import api, { formatCurrency, formatDateTime } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';

const ORDER_STATUSES = [
    'Placed',
    'Confirmed',
    'Packed',
    'Ready for Pickup',
    'Out for Delivery',
    'Delivered',
    'Cancelled',
];

const CUSTOMER_CANCELLABLE_STATUSES = [
    'Placed',
    'Confirmed',
    'Packed',
    'Ready for Pickup',
];

function loadRazorpayScript() {
    return new Promise((resolve) => {
        if (window.Razorpay) {
            resolve(true);
            return;
        }
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
}

function getSocketUrl() {
    if (import.meta.env.VITE_SOCKET_URL) return import.meta.env.VITE_SOCKET_URL;
    const apiBase = api.defaults?.baseURL || '';
    if (apiBase.startsWith('http')) {
        return apiBase.replace(/\/api\/?$/, '');
    }
    return window.location.origin;
}

export default function StorePage() {
    const { user, garageSettings } = useAuth();
    const isAdmin = user?.role === 'admin';
    const isCustomer = user?.role === 'customer';

    const [products, setProducts] = useState([]);
    const [orders, setOrders] = useState([]);
    const [vehicles, setVehicles] = useState([]);
    const [activeTab, setActiveTab] = useState('catalog');
    const [categoryFilter, setCategoryFilter] = useState('ALL');
    const [searchText, setSearchText] = useState('');
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [downloadingWarrantyId, setDownloadingWarrantyId] = useState('');
    const [cancellingOrderId, setCancellingOrderId] = useState('');
    const [refundNoticeOrderIds, setRefundNoticeOrderIds] = useState([]);

    // Customer Cart & Checkout state
    const [cart, setCart] = useState([]);
    const [selectedVehicleId, setSelectedVehicleId] = useState('');
    const [fulfillmentType, setFulfillmentType] = useState('Garage Pickup');
    const [deliveryAddress, setDeliveryAddress] = useState(user?.address || '');
    const [paymentMethod, setPaymentMethod] = useState('Cash');
    const [upiReference, setUpiReference] = useState('');
    const [orderNotes, setOrderNotes] = useState('');
    const [placingOrder, setPlacingOrder] = useState(false);

    // Admin Add Product state
    const [newProd, setNewProd] = useState({
        sku: '',
        name: '',
        category: 'Spare Part',
        brand: 'OEM / Genuine',
        compatibleVehicles: '',
        description: '',
        imageUrl: '',
        price: '',
        stockQty: '10',
        warrantyMonths: '6',
    });

    const selectedVehicleRef = useRef(selectedVehicleId);
    selectedVehicleRef.current = selectedVehicleId;

    const filterStateRef = useRef({ categoryFilter, searchText, isAdmin, isCustomer });
    filterStateRef.current = { categoryFilter, searchText, isAdmin, isCustomer };

    const notify = (msg) => {
        setMessage(msg);
        setError('');
        setTimeout(() => setMessage(''), 5000);
    };

    const loadStoreData = async ({ silent = false } = {}) => {
        const {
            categoryFilter: cat,
            searchText: qText,
            isAdmin: adminRole,
            isCustomer: custRole,
        } = filterStateRef.current;

        if (!silent) setLoading(true);
        try {
            const prodParams = {};
            if (cat !== 'ALL') prodParams.category = cat;
            if (qText.trim()) prodParams.search = qText.trim();
            if (adminRole) prodParams.includeInactive = 'true';

            const reqs = [
                api.get('/store/products', { params: prodParams }),
                api.get('/store/orders'),
            ];
            if (custRole) reqs.push(api.get('/vehicles'));

            const results = await Promise.all(reqs);
            setProducts(results[0].data.products || []);
            setOrders(results[1].data.orders || []);
            if (custRole && results[2]) {
                const vList = results[2].data.vehicles || [];
                setVehicles(vList);
                if (vList.length > 0 && !selectedVehicleRef.current) {
                    setSelectedVehicleId(vList[0]._id);
                }
            }
        } catch (err) {
            if (!silent) {
                setError(err.response?.data?.message || 'Failed to load store data');
            }
        } finally {
            if (!silent) setLoading(false);
        }
    };

    useEffect(() => {
        loadStoreData();
    }, [categoryFilter, isAdmin]);

    useEffect(() => {
        loadStoreData({ silent: true });
    }, [activeTab]);

    // Real-time Socket.IO + tab focus + lightweight polling sync
    useEffect(() => {
        const socket = io(getSocketUrl(), {
            withCredentials: true,
            transports: ['websocket', 'polling'],
        });

        const handleStoreUpdate = (payload) => {
            if (
                isCustomer &&
                payload?.type === 'order' &&
                payload?.customerId &&
                user?._id &&
                String(payload.customerId) !== String(user._id)
            ) {
                return;
            }
            if (payload?.refundPending && payload?.orderId) {
                setRefundNoticeOrderIds((prev) =>
                    prev.includes(String(payload.orderId)) ? prev : [...prev, String(payload.orderId)]
                );
            }
            loadStoreData({ silent: true });
        };

        socket.on('store:updated', handleStoreUpdate);
        socket.on('order:updated', handleStoreUpdate);
        socket.on('product:updated', handleStoreUpdate);

        const handleVisibilityOrFocus = () => {
            if (document.visibilityState === 'visible') {
                loadStoreData({ silent: true });
            }
        };

        window.addEventListener('focus', handleVisibilityOrFocus);
        document.addEventListener('visibilitychange', handleVisibilityOrFocus);

        const pollInterval = setInterval(() => {
            if (document.visibilityState === 'visible') {
                loadStoreData({ silent: true });
            }
        }, 4000);

        return () => {
            clearInterval(pollInterval);
            window.removeEventListener('focus', handleVisibilityOrFocus);
            document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
            socket.off('store:updated', handleStoreUpdate);
            socket.off('order:updated', handleStoreUpdate);
            socket.off('product:updated', handleStoreUpdate);
            socket.disconnect();
        };
    }, [isCustomer, user?._id]);

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        loadStoreData();
    };

    const addToCart = (product) => {
        setError('');
        setCart((prev) => {
            const existing = prev.find((c) => c.product._id === product._id);
            if (existing) {
                const nextQty = Math.min(product.stockQty, existing.quantity + 1);
                return prev.map((c) =>
                    c.product._id === product._id ? { ...c, quantity: nextQty } : c
                );
            }
            return [...prev, { product, quantity: 1 }];
        });
    };

    const updateCartQty = (productId, delta) => {
        setCart((prev) =>
            prev
                .map((c) => {
                    if (c.product._id !== productId) return c;
                    const nextQty = c.quantity + delta;
                    if (nextQty <= 0) return null;
                    return { ...c, quantity: Math.min(c.product.stockQty, nextQty) };
                })
                .filter(Boolean)
        );
    };

    const removeFromCart = (productId) => {
        setCart((prev) => prev.filter((c) => c.product._id !== productId));
    };

    const payOrderWithRazorpay = async (orderId) => {
        const loaded = await loadRazorpayScript();
        if (!loaded) {
            setError('Failed to load Razorpay checkout SDK');
            return;
        }

        const { data } = await api.post(`/store/orders/${orderId}/razorpay/order`);
        const options = {
            key: data.keyId,
            amount: data.order.amount,
            currency: data.order.currency || 'INR',
            name: garageSettings?.garageName || 'ApexAuto Service Centre',
            description: `Order ${data.orderNumber}`,
            order_id: data.order.id,
            handler: async (response) => {
                try {
                    const verifyRes = await api.post(`/store/orders/${orderId}/razorpay/verify`, {
                        razorpay_order_id: response.razorpay_order_id,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_signature: response.razorpay_signature,
                    });
                    notify(verifyRes.data.message);
                    await loadStoreData({ silent: true });
                } catch (err) {
                    setError(err.response?.data?.message || 'Payment verification failed');
                }
            },
            prefill: {
                name: user?.name || '',
                email: user?.email || '',
                contact: user?.phone || '',
            },
            theme: { color: '#f59e0b' },
        };

        const rzp = new window.Razorpay(options);
        rzp.open();
    };

    const handlePlaceOrder = async (e) => {
        e.preventDefault();
        if (cart.length === 0) return;
        setPlacingOrder(true);
        setError('');
        try {
            const payload = {
                items: cart.map((c) => ({ productId: c.product._id, quantity: c.quantity })),
                vehicleId: selectedVehicleId || null,
                fulfillmentType,
                deliveryAddress,
                paymentMethod,
                upiReference,
                notes: orderNotes,
            };
            const res = await api.post('/store/orders', payload);
            const createdOrder = res.data.order;

            setCart([]);
            setUpiReference('');
            setOrderNotes('');

            if (paymentMethod === 'Razorpay') {
                await payOrderWithRazorpay(createdOrder._id);
            } else {
                notify(res.data.message);
                await loadStoreData({ silent: true });
            }
            setActiveTab('orders');
        } catch (err) {
            setError(err.response?.data?.message || 'Could not place order');
        } finally {
            setPlacingOrder(false);
        }
    };

    const handleCreateProduct = async (e) => {
        e.preventDefault();
        try {
            const res = await api.post('/store/products', {
                ...newProd,
                price: Number(newProd.price),
                stockQty: Number(newProd.stockQty),
                warrantyMonths: Number(newProd.warrantyMonths),
            });
            notify(res.data.message);
            setNewProd({
                sku: '',
                name: '',
                category: 'Spare Part',
                brand: 'OEM / Genuine',
                compatibleVehicles: '',
                description: '',
                imageUrl: '',
                price: '',
                stockQty: '10',
                warrantyMonths: '6',
            });
            await loadStoreData({ silent: true });
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to add product');
        }
    };

    const handleAdjustStock = async (prod, newStock) => {
        try {
            await api.put(`/store/products/${prod._id}`, { stockQty: Math.max(0, Number(newStock) || 0) });
            notify(`Updated stock for ${prod.name}`);
            await loadStoreData({ silent: true });
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to update stock');
        }
    };

    const handleUpdateOrderStatus = async (orderId, orderStatus) => {
        try {
            const res = await api.patch(`/store/orders/${orderId}/status`, { orderStatus });
            if (res.data.refundPending) {
                setRefundNoticeOrderIds((prev) =>
                    prev.includes(String(orderId)) ? prev : [...prev, String(orderId)]
                );
            }
            const warrantySuffix = res.data.warrantyCardEmailed ? ' • Warranty card emailed' : '';
            notify(`${res.data.message}${warrantySuffix}`);
            await loadStoreData({ silent: true });
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to update order status');
        }
    };

    const handleCancelOrder = async (ord) => {
        setCancellingOrderId(ord._id);
        setError('');
        try {
            const res = await api.patch(`/store/orders/${ord._id}/status`, {
                orderStatus: 'Cancelled',
            });
            if (res.data.refundPending || ord.paymentStatus === 'Paid') {
                setRefundNoticeOrderIds((prev) =>
                    prev.includes(String(ord._id)) ? prev : [...prev, String(ord._id)]
                );
                notify(
                    res.data.message ||
                    `Order ${ord.orderNumber} cancelled. Amount will be credited soon.`
                );
            } else {
                notify(res.data.message || `Order ${ord.orderNumber} cancelled`);
            }
            await loadStoreData({ silent: true });
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to cancel order');
        } finally {
            setCancellingOrderId('');
        }
    };

    const handleAdminMarkPaid = async (orderId) => {
        try {
            const res = await api.patch(`/store/orders/${orderId}/pay`, { method: 'Cash' });
            notify(res.data.message);
            await loadStoreData({ silent: true });
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to mark paid');
        }
    };

    const handleDownloadWarrantyPdf = async (ord) => {
        setDownloadingWarrantyId(ord._id);
        setError('');
        try {
            const response = await api.get(`/store/orders/${ord._id}/warranty`, {
                responseType: 'blob',
            });
            const blob = new Blob([response.data], { type: 'application/pdf' });
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `Warranty-Card-${ord.orderNumber}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to download warranty card PDF');
        } finally {
            setDownloadingWarrantyId('');
        }
    };

    const taxRate = garageSettings?.taxRate ?? 18;
    const cartSubtotal = cart.reduce(
        (sum, c) => sum + (Number(c.product.price) || 0) * c.quantity,
        0
    );
    const cartDeliveryFee =
        fulfillmentType === 'Home Delivery' && cartSubtotal > 0 && cartSubtotal < 1000 ? 99 : 0;
    const cartTax = (cartSubtotal * taxRate) / 100;
    const cartTotal = cartSubtotal + cartTax + cartDeliveryFee;

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-bold text-white">
                        Spare Parts & Car Accessories Store
                    </h1>
                    <p className="text-sm text-slate-400">
                        Order genuine replacement parts and car accessories for garage pickup or doorstep delivery.
                    </p>
                </div>

                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => setActiveTab('catalog')}
                        className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${activeTab === 'catalog'
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                            }`}
                    >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        {isAdmin ? `Catalog & Inventory (${products.length})` : `Browse Store (${products.length})`}
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('orders')}
                        className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${activeTab === 'orders'
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                            }`}
                    >
                        <PackageCheck className="w-3.5 h-3.5" />
                        {isAdmin ? `Customer Orders (${orders.length})` : `My Orders (${orders.length})`}
                    </button>
                </div>
            </div>

            {message && (
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-sm text-emerald-300">
                    {message}
                </div>
            )}
            {error && (
                <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-sm text-red-300">
                    {error}
                </div>
            )}

            {activeTab === 'catalog' && (
                <div className="space-y-6">
                    {/* Filter & Search Bar */}
                    <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap gap-2">
                            {[
                                { key: 'ALL', label: 'All Items' },
                                { key: 'Spare Part', label: 'Spare Parts' },
                                { key: 'Accessory', label: 'Car Accessories' },
                            ].map((f) => (
                                <button
                                    key={f.key}
                                    type="button"
                                    onClick={() => setCategoryFilter(f.key)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${categoryFilter === f.key
                                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                                        }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>

                        <form onSubmit={handleSearchSubmit} className="flex gap-2">
                            <input
                                type="text"
                                placeholder="Search part, SKU, brand, car..."
                                className="input-field text-xs py-1.5 w-56"
                                value={searchText}
                                onChange={(e) => setSearchText(e.target.value)}
                            />
                            <button type="submit" className="btn-secondary text-xs py-1.5">
                                Search
                            </button>
                        </form>
                    </div>

                    {/* Admin Add Product Form */}
                    {isAdmin && (
                        <form
                            onSubmit={handleCreateProduct}
                            className="card p-5 space-y-3 border-amber-500/30"
                        >
                            <h2 className="text-sm font-bold text-amber-400 uppercase tracking-wide">
                                Add Part or Car Accessory to Catalog
                            </h2>
                            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                <input
                                    type="text"
                                    required
                                    placeholder="SKU (e.g., BRK-PAD-01)"
                                    className="input-field text-xs"
                                    value={newProd.sku}
                                    onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })}
                                />
                                <input
                                    type="text"
                                    required
                                    placeholder="Item name (e.g., Ceramic Brake Pad Set)"
                                    className="input-field text-xs"
                                    value={newProd.name}
                                    onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                                />
                                <select
                                    className="input-field text-xs"
                                    value={newProd.category}
                                    onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                                >
                                    <option value="Spare Part">Spare Part</option>
                                    <option value="Accessory">Accessory</option>
                                </select>
                                <input
                                    type="text"
                                    placeholder="Brand (e.g., Bosch, 3M)"
                                    className="input-field text-xs"
                                    value={newProd.brand}
                                    onChange={(e) => setNewProd({ ...newProd, brand: e.target.value })}
                                />
                                <input
                                    type="number"
                                    required
                                    min={0.01}
                                    step="0.01"
                                    placeholder="Price (₹)"
                                    className="input-field text-xs"
                                    value={newProd.price}
                                    onChange={(e) => setNewProd({ ...newProd, price: e.target.value })}
                                />
                                <input
                                    type="number"
                                    required
                                    min={0}
                                    step="any"
                                    placeholder="Stock Qty"
                                    className="input-field text-xs"
                                    value={newProd.stockQty}
                                    onChange={(e) => setNewProd({ ...newProd, stockQty: e.target.value })}
                                />
                                <input
                                    type="number"
                                    min={0}
                                    placeholder="Warranty (months)"
                                    className="input-field text-xs"
                                    value={newProd.warrantyMonths}
                                    onChange={(e) => setNewProd({ ...newProd, warrantyMonths: e.target.value })}
                                />
                                <input
                                    type="text"
                                    placeholder="Compatible cars (comma separated)"
                                    className="input-field text-xs"
                                    value={newProd.compatibleVehicles}
                                    onChange={(e) => setNewProd({ ...newProd, compatibleVehicles: e.target.value })}
                                />
                            </div>
                            <input
                                type="text"
                                placeholder="Short description..."
                                className="input-field text-xs"
                                value={newProd.description}
                                onChange={(e) => setNewProd({ ...newProd, description: e.target.value })}
                            />
                            <button type="submit" className="btn-primary text-xs">
                                <Plus className="w-3.5 h-3.5" /> Add Catalog Item
                            </button>
                        </form>
                    )}

                    <div className={isCustomer ? 'grid lg:grid-cols-12 gap-6' : ''}>
                        {/* Product Grid */}
                        <div className={isCustomer ? 'lg:col-span-8' : ''}>
                            {loading ? (
                                <p className="text-sm text-slate-400">Loading catalog...</p>
                            ) : products.length === 0 ? (
                                <div className="card p-10 text-center text-sm text-slate-400">
                                    No spare parts or accessories match your filter.
                                </div>
                            ) : (
                                <div className="grid sm:grid-cols-2 gap-4">
                                    {products.map((prod) => {
                                        const outOfStock = Number(prod.stockQty) <= 0;
                                        return (
                                            <div
                                                key={prod._id}
                                                className={`card p-4 flex flex-col justify-between gap-3 ${!prod.isActive ? 'opacity-60' : ''
                                                    }`}
                                            >
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                                                            {prod.category === 'Spare Part' ? (
                                                                <Wrench className="w-3 h-3" />
                                                            ) : (
                                                                <Sparkles className="w-3 h-3" />
                                                            )}
                                                            {prod.category}
                                                        </span>
                                                        <span className="font-mono text-[11px] text-slate-400">{prod.sku}</span>
                                                    </div>

                                                    <h3 className="text-sm font-bold text-white">{prod.name}</h3>
                                                    <p className="text-xs text-slate-400">
                                                        Brand: {prod.brand} • Warranty: {prod.warrantyMonths} mo
                                                    </p>
                                                    {prod.description && (
                                                        <p className="text-xs text-slate-300">{prod.description}</p>
                                                    )}
                                                    {prod.compatibleVehicles?.length > 0 && (
                                                        <p className="text-[11px] text-slate-400">
                                                            Fits: {prod.compatibleVehicles.join(', ')}
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
                                                    <div>
                                                        <p className="text-base font-bold text-white">{formatCurrency(prod.price)}</p>
                                                        <p
                                                            className={`text-[11px] ${outOfStock ? 'text-red-400' : 'text-emerald-400'
                                                                }`}
                                                        >
                                                            {outOfStock ? 'Out of Stock' : `${prod.stockQty} in stock`}
                                                        </p>
                                                    </div>

                                                    {isCustomer && (
                                                        <button
                                                            type="button"
                                                            disabled={outOfStock || !prod.isActive}
                                                            onClick={() => addToCart(prod)}
                                                            className="btn-primary text-xs disabled:opacity-40"
                                                        >
                                                            <Plus className="w-3.5 h-3.5" /> Add to Cart
                                                        </button>
                                                    )}

                                                    {isAdmin && (
                                                        <div className="flex items-center gap-1.5">
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                step="any"
                                                                defaultValue={prod.stockQty}
                                                                className="input-field text-xs py-1 w-20"
                                                                onBlur={(e) => {
                                                                    if (Number(e.target.value) !== Number(prod.stockQty)) {
                                                                        handleAdjustStock(prod, e.target.value);
                                                                    }
                                                                }}
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Customer Cart & Checkout Panel */}
                        {isCustomer && (
                            <div className="lg:col-span-4">
                                <form
                                    onSubmit={handlePlaceOrder}
                                    className="card p-4 space-y-4 sticky top-20"
                                >
                                    <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                                        <h2 className="text-sm font-bold text-white flex items-center gap-2">
                                            <ShoppingCart className="w-4 h-4 text-amber-400" />
                                            Order Cart ({cart.length})
                                        </h2>
                                    </div>

                                    {cart.length === 0 ? (
                                        <p className="text-xs text-slate-400 py-6 text-center">
                                            Add spare parts or accessories from the catalog to place an order.
                                        </p>
                                    ) : (
                                        <>
                                            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                                                {cart.map(({ product, quantity }) => (
                                                    <div
                                                        key={product._id}
                                                        className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                                                    >
                                                        <div className="min-w-0">
                                                            <p className="font-semibold text-white truncate">{product.name}</p>
                                                            <p className="text-slate-400">
                                                                {formatCurrency(product.price)} each
                                                            </p>
                                                        </div>
                                                        <div className="flex items-center gap-1 shrink-0">
                                                            <button
                                                                type="button"
                                                                onClick={() => updateCartQty(product._id, -1)}
                                                                className="p-1 rounded bg-slate-800 hover:bg-slate-700"
                                                            >
                                                                <Minus className="w-3 h-3" />
                                                            </button>
                                                            <span className="px-1.5 font-semibold">{quantity}</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => updateCartQty(product._id, 1)}
                                                                className="p-1 rounded bg-slate-800 hover:bg-slate-700"
                                                            >
                                                                <Plus className="w-3 h-3" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => removeFromCart(product._id)}
                                                                className="p-1 text-red-400 hover:text-red-300"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>

                                            {vehicles.length > 0 && (
                                                <div>
                                                    <label className="block text-[11px] text-slate-400 mb-1">
                                                        Tag Vehicle (Optional)
                                                    </label>
                                                    <select
                                                        className="input-field text-xs py-1.5"
                                                        value={selectedVehicleId}
                                                        onChange={(e) => setSelectedVehicleId(e.target.value)}
                                                    >
                                                        <option value="">General / Not linked to vehicle</option>
                                                        {vehicles.map((v) => (
                                                            <option key={v._id} value={v._id}>
                                                                {v.make} {v.model} ({v.registrationNumber})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            )}

                                            <div>
                                                <label className="block text-[11px] text-slate-400 mb-1">
                                                    Fulfillment Mode
                                                </label>
                                                <select
                                                    className="input-field text-xs py-1.5"
                                                    value={fulfillmentType}
                                                    onChange={(e) => setFulfillmentType(e.target.value)}
                                                >
                                                    <option value="Garage Pickup">Garage Pickup</option>
                                                    <option value="Home Delivery">Home Delivery (Free ₹1,000+, else ₹99)</option>
                                                </select>
                                            </div>

                                            {fulfillmentType === 'Home Delivery' && (
                                                <div>
                                                    <label className="block text-[11px] text-slate-400 mb-1">
                                                        Delivery Address
                                                    </label>
                                                    <textarea
                                                        rows={2}
                                                        required
                                                        className="input-field text-xs"
                                                        value={deliveryAddress}
                                                        onChange={(e) => setDeliveryAddress(e.target.value)}
                                                    />
                                                </div>
                                            )}

                                            <div>
                                                <label className="block text-[11px] text-slate-400 mb-1">
                                                    Payment Method
                                                </label>
                                                <select
                                                    className="input-field text-xs py-1.5"
                                                    value={paymentMethod}
                                                    onChange={(e) => setPaymentMethod(e.target.value)}
                                                >
                                                    <option value="Cash">Pay at Pickup / Delivery (Cash)</option>
                                                    <option value="UPI">UPI (Enter Reference)</option>
                                                    <option value="Razorpay">Online via Razorpay</option>
                                                </select>
                                            </div>

                                            {paymentMethod === 'UPI' && (
                                                <input
                                                    type="text"
                                                    required
                                                    placeholder="UPI Transaction ID / Ref..."
                                                    className="input-field text-xs"
                                                    value={upiReference}
                                                    onChange={(e) => setUpiReference(e.target.value)}
                                                />
                                            )}

                                            <input
                                                type="text"
                                                placeholder="Optional note..."
                                                className="input-field text-xs"
                                                value={orderNotes}
                                                onChange={(e) => setOrderNotes(e.target.value)}
                                            />

                                            <div className="border-t border-slate-800 pt-3 space-y-1 text-xs">
                                                <div className="flex justify-between text-slate-400">
                                                    <span>Subtotal</span>
                                                    <span>{formatCurrency(cartSubtotal)}</span>
                                                </div>
                                                <div className="flex justify-between text-slate-400">
                                                    <span>GST ({taxRate}%)</span>
                                                    <span>{formatCurrency(cartTax)}</span>
                                                </div>
                                                {cartDeliveryFee > 0 && (
                                                    <div className="flex justify-between text-slate-400">
                                                        <span>Delivery Fee</span>
                                                        <span>{formatCurrency(cartDeliveryFee)}</span>
                                                    </div>
                                                )}
                                                <div className="flex justify-between text-sm font-bold text-white pt-1">
                                                    <span>Grand Total</span>
                                                    <span>{formatCurrency(cartTotal)}</span>
                                                </div>
                                            </div>

                                            <button
                                                type="submit"
                                                disabled={placingOrder}
                                                className="w-full btn-primary text-xs justify-center"
                                            >
                                                <CheckCircle2 className="w-3.5 h-3.5" />
                                                {placingOrder ? 'Placing Order...' : 'Place Order'}
                                            </button>
                                        </>
                                    )}
                                </form>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {activeTab === 'orders' && (
                <div className="space-y-4">
                    {orders.length === 0 ? (
                        <div className="card p-10 text-center text-sm text-slate-400">
                            No parts or accessory orders found yet.
                        </div>
                    ) : (
                        orders.map((ord) => {
                            const isCancelled = ord.orderStatus === 'Cancelled';
                            const canCustomerCancel =
                                isCustomer &&
                                !isCancelled &&
                                CUSTOMER_CANCELLABLE_STATUSES.includes(ord.orderStatus);
                            const showRefundCreditMsg =
                                isCancelled &&
                                (ord.paymentStatus === 'Refunded' ||
                                    refundNoticeOrderIds.includes(String(ord._id)));

                            return (
                                <div key={ord._id} className="card p-4 space-y-3">
                                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-mono text-xs font-bold text-amber-400">
                                                    {ord.orderNumber}
                                                </span>
                                                <StatusBadge status={ord.orderStatus} />
                                                <span
                                                    className={`text-[11px] px-2 py-0.5 rounded border ${ord.paymentStatus === 'Paid'
                                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                                        : ord.paymentStatus === 'Refunded'
                                                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                                            : isCancelled
                                                                ? 'bg-slate-800 text-slate-400 border-slate-700'
                                                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                                        }`}
                                                >
                                                    {isCancelled
                                                        ? `Payment Disabled (${ord.paymentStatus})`
                                                        : `Payment: ${ord.paymentStatus} (${ord.paymentMethod})`}
                                                </span>
                                                {ord.orderStatus === 'Delivered' && (
                                                    <span
                                                        className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border ${ord.warrantyCardSent
                                                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                                            : 'bg-slate-800 text-slate-300 border-slate-700'
                                                            }`}
                                                    >
                                                        <ShieldCheck className="w-3 h-3" />
                                                        {ord.warrantyCardSent ? 'Warranty Card Emailed' : 'Warranty Card Pending'}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-slate-400 mt-1">
                                                Placed: {formatDateTime(ord.createdAt)} • {ord.fulfillmentType}
                                                {ord.deliveredAt ? ` • Delivered: ${formatDateTime(ord.deliveredAt)}` : ''}
                                                {isAdmin && ord.customer ? ` • Customer: ${ord.customer.name}` : ''}
                                            </p>
                                        </div>

                                        <div className="text-right">
                                            <p className="text-xs text-slate-400">Total (incl. {ord.taxRate}% GST)</p>
                                            <p className="text-base font-bold text-white">{formatCurrency(ord.grandTotal)}</p>
                                        </div>
                                    </div>

                                    {showRefundCreditMsg && (
                                        <div className="rounded-lg bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-300">
                                            Order cancelled before dispatch — your paid amount will be credited soon.
                                        </div>
                                    )}

                                    <div className="space-y-1 text-xs text-slate-200">
                                        {ord.items.map((it, idx) => (
                                            <div key={idx} className="flex justify-between">
                                                <span>
                                                    {it.name} <span className="text-slate-400">({it.sku}) × {it.quantity}</span>
                                                </span>
                                                <span className="font-medium">{formatCurrency(it.lineTotal)}</span>
                                            </div>
                                        ))}
                                    </div>

                                    {ord.deliveryAddress && (
                                        <p className="text-xs text-slate-400">Delivery Address: {ord.deliveryAddress}</p>
                                    )}

                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                                        <div className="flex flex-wrap items-center gap-2">
                                            {isCustomer &&
                                                !isCancelled &&
                                                ord.paymentStatus !== 'Paid' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => payOrderWithRazorpay(ord._id)}
                                                        className="btn-primary text-xs"
                                                    >
                                                        <CreditCard className="w-3.5 h-3.5" /> Pay Online (Razorpay)
                                                    </button>
                                                )}

                                            {canCustomerCancel && (
                                                <button
                                                    type="button"
                                                    disabled={cancellingOrderId === ord._id}
                                                    onClick={() => handleCancelOrder(ord)}
                                                    className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25 disabled:opacity-40"
                                                >
                                                    <XCircle className="w-3.5 h-3.5" />
                                                    {cancellingOrderId === ord._id ? 'Cancelling...' : 'Cancel Order'}
                                                </button>
                                            )}

                                            {ord.orderStatus === 'Delivered' && (
                                                <button
                                                    type="button"
                                                    disabled={downloadingWarrantyId === ord._id}
                                                    onClick={() => handleDownloadWarrantyPdf(ord)}
                                                    className="btn-secondary text-xs inline-flex items-center gap-1.5"
                                                >
                                                    <FileDown className="w-3.5 h-3.5 text-sky-400" />
                                                    {downloadingWarrantyId === ord._id
                                                        ? 'Downloading...'
                                                        : 'Download Warranty PDF'}
                                                </button>
                                            )}
                                        </div>

                                        {isAdmin && (
                                            <div className="flex flex-wrap items-center gap-2 ml-auto">
                                                {!isCancelled && ord.paymentStatus !== 'Paid' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleAdminMarkPaid(ord._id)}
                                                        className="btn-secondary text-xs"
                                                    >
                                                        Mark Paid (Cash)
                                                    </button>
                                                )}
                                                <select
                                                    disabled={isCancelled}
                                                    className="input-field text-xs py-1 w-44 disabled:opacity-50"
                                                    value={ord.orderStatus}
                                                    onChange={(e) => handleUpdateOrderStatus(ord._id, e.target.value)}
                                                >
                                                    {ORDER_STATUSES.map((st) => (
                                                        <option key={st} value={st}>
                                                            {st}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            )}
        </div>
    );
}