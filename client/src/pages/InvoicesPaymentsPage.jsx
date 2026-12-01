import { useEffect, useState } from 'react';
import { Receipt, Download, Mail, CreditCard, Banknote, Plus, AlertCircle } from 'lucide-react';
import api, { formatCurrency, formatDate } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';

export default function InvoicesPaymentsPage() {
  const { user, integrations, refreshUser } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [eligibleJobs, setEligibleJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Generate Invoice Modal (Admin)
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [genForm, setGenForm] = useState({
    jobCardId: '',
    couponCode: '',
    redeemPoints: 0,
    sendEmail: true,
  });

  // Manual Payment Modal (Admin)
  const [payInvoice, setPayInvoice] = useState(null);
  const [manualForm, setManualForm] = useState({
    amount: '',
    method: 'Cash',
    upiReference: '',
    notes: '',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const reqs = [api.get('/invoices'), api.get('/payments')];
      if (isAdmin) reqs.push(api.get('/job-cards'));
      const [invRes, payRes, jcRes] = await Promise.all(reqs);
      const invList = invRes.data.invoices;
      setInvoices(invList);
      setPayments(payRes.data.payments);

      if (jcRes) {
        const invoicedJobIds = new Set(invList.map((i) => i.jobCard?._id || i.jobCard));
        const ready = jcRes.data.jobCards.filter(
          (j) =>
            ['Quality Check', 'Completed', 'Delivered'].includes(j.status) &&
            !invoicedJobIds.has(j._id)
        );
        setEligibleJobs(ready);
        if (ready.length > 0 && !genForm.jobCardId) {
          setGenForm((prev) => ({ ...prev, jobCardId: ready[0]._id }));
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load billing data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const notify = (msg) => {
    setMessage(msg);
    setError('');
    setTimeout(() => setMessage(''), 5000);
  };

  const handleGenerateInvoice = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post('/invoices', genForm);
      notify(
        res.data.emailResult?.sent
          ? `Invoice ${res.data.invoice.invoiceNumber} generated and emailed!`
          : `Invoice ${res.data.invoice.invoiceNumber} generated.`
      );
      setGenModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate invoice');
    }
  };

  const handleDownloadPdf = async (invoice) => {
    try {
      const res = await api.get(`/invoices/${invoice._id}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${invoice.invoiceNumber}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError('Failed to download PDF invoice');
    }
  };

  const handleResendEmail = async (invoiceId) => {
    try {
      const res = await api.post(`/invoices/${invoiceId}/resend-email`);
      notify(res.data.message);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send invoice email');
    }
  };

  const openManualPayment = (inv) => {
    setPayInvoice(inv);
    setManualForm({
      amount: inv.balanceDue,
      method: 'Cash',
      upiReference: '',
      notes: '',
    });
  };

  const handleRecordManualPayment = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post('/payments/manual', {
        invoiceId: payInvoice._id,
        ...manualForm,
      });
      notify(res.data.message);
      setPayInvoice(null);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Payment recording failed');
    }
  };

  const handleRazorpayPay = async (invoice) => {
    setError('');
    if (!integrations.razorpayConfigured) {
      setError('Razorpay online payment is not configured on the server. Please pay via Cash/UPI at the garage.');
      return;
    }
    if (!window.Razorpay) {
      setError('Razorpay checkout script could not be loaded. Check your internet connection.');
      return;
    }

    try {
      const orderRes = await api.post('/payments/razorpay/order', {
        invoiceId: invoice._id,
        amount: invoice.balanceDue,
      });

      const { order, keyId } = orderRes.data;
      const options = {
        key: keyId,
        amount: order.amount,
        currency: order.currency,
        name: 'ApexAuto Service Centre',
        description: `Payment for ${invoice.invoiceNumber}`,
        order_id: order.id,
        prefill: {
          name: user.name,
          email: user.email,
          contact: user.phone || '',
        },
        handler: async (response) => {
          try {
            await api.post('/payments/razorpay/verify', response);
            notify(`Payment verified for ${invoice.invoiceNumber}!`);
            await refreshUser();
            await loadData();
          } catch (verifyErr) {
            setError(verifyErr.response?.data?.message || 'Payment signature verification failed');
          }
        },
        modal: {
          ondismiss: async () => {
            await api.post('/payments/razorpay/failed', {
              razorpay_order_id: order.id,
              reason: 'User closed Razorpay checkout window',
            });
            await loadData();
          },
        },
        theme: { color: '#f59e0b' },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async (resp) => {
        await api.post('/payments/razorpay/failed', {
          razorpay_order_id: order.id,
          reason: resp.error?.description || 'Razorpay payment failed',
        });
        setError(resp.error?.description || 'Online payment failed');
        await loadData();
      });
      rzp.open();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not initiate online payment');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Invoices & Payments</h1>
          <p className="text-sm text-slate-400">
            Authorized billing, downloadable PDF invoices, online Razorpay & manual Cash/UPI payments.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setGenModalOpen(true)}
            disabled={eligibleJobs.length === 0}
            className="btn-primary text-xs"
          >
            <Plus className="w-4 h-4" /> Generate Invoice ({eligibleJobs.length} ready)
          </button>
        )}
      </div>

      {!integrations.razorpayConfigured && (
        <div className="rounded-xl bg-slate-900 border border-amber-500/30 p-3.5 flex items-center gap-3 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            <strong>Razorpay Checkout Disabled:</strong> Add <code>RAZORPAY_KEY_ID</code> and{' '}
            <code>RAZORPAY_KEY_SECRET</code> in <code>server/.env</code> to enable online payments. Manual
            Cash & UPI payments remain fully active.
          </span>
        </div>
      )}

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

      {loading ? (
        <p className="text-sm text-slate-400">Loading invoices...</p>
      ) : (
        <>
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-white">Invoices ({invoices.length})</h2>
            {invoices.length === 0 ? (
              <div className="card p-8 text-center text-sm text-slate-400">No invoices issued yet.</div>
            ) : (
              invoices.map((inv) => (
                <div key={inv._id} className="card p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-sm font-bold text-amber-400">{inv.invoiceNumber}</span>
                        <StatusBadge status={inv.paymentStatus} />
                      </div>
                      <p className="text-sm font-semibold text-white mt-1">
                        {inv.vehicle?.make} {inv.vehicle?.model} ({inv.vehicle?.registrationNumber})
                      </p>
                      <p className="text-xs text-slate-400">
                        Issued: {formatDate(inv.issueDate)} • Customer: {inv.customer?.name}
                        {inv.couponCode && ` • Coupon: ${inv.couponCode}`}
                        {inv.pointsRedeemed > 0 && ` • Points Used: ${inv.pointsRedeemed}`}
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <p className="text-slate-400">Grand Total</p>
                      <p className="text-lg font-bold text-white">{formatCurrency(inv.grandTotal)}</p>
                      <p className="text-slate-300">
                        Paid: {formatCurrency(inv.amountPaid)} | Balance:{' '}
                        <span className={inv.balanceDue > 0 ? 'text-amber-400 font-semibold' : 'text-emerald-400'}>
                          {formatCurrency(inv.balanceDue)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/80">
                    <button type="button" onClick={() => handleDownloadPdf(inv)} className="btn-secondary text-xs">
                      <Download className="w-3.5 h-3.5" /> Download PDF
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleResendEmail(inv._id)}
                        className="btn-secondary text-xs"
                      >
                        <Mail className="w-3.5 h-3.5" /> Email Invoice
                      </button>
                    )}
                    {isAdmin && inv.balanceDue > 0 && (
                      <button type="button" onClick={() => openManualPayment(inv)} className="btn-primary text-xs">
                        <Banknote className="w-3.5 h-3.5" /> Record Cash / UPI
                      </button>
                    )}
                    {user.role === 'customer' && inv.balanceDue > 0 && (
                      <button
                        type="button"
                        disabled={!integrations.razorpayConfigured}
                        onClick={() => handleRazorpayPay(inv)}
                        className="btn-primary text-xs"
                      >
                        <CreditCard className="w-3.5 h-3.5" />{' '}
                        {integrations.razorpayConfigured ? 'Pay Online (Razorpay)' : 'Online Pay Unconfigured'}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Payment History & Receipts ({payments.length})</h2>
            {payments.length === 0 ? (
              <p className="text-sm text-slate-400">No payment transactions recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-400 border-b border-slate-800">
                      <th className="pb-2">Date</th>
                      <th className="pb-2">Invoice</th>
                      <th className="pb-2">Method</th>
                      <th className="pb-2">Reference</th>
                      <th className="pb-2">Amount</th>
                      <th className="pb-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-slate-200">
                    {payments.map((p) => (
                      <tr key={p._id}>
                        <td className="py-2.5">{formatDate(p.paidAt || p.createdAt)}</td>
                        <td className="py-2.5 font-mono text-amber-300">{p.invoice?.invoiceNumber}</td>
                        <td className="py-2.5">{p.method}</td>
                        <td className="py-2.5 font-mono text-slate-400">
                          {p.razorpayPaymentId || p.upiReference || p.notes || '—'}
                        </td>
                        <td className="py-2.5 font-semibold">{formatCurrency(p.amount)}</td>
                        <td className="py-2.5">
                          <StatusBadge status={p.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Generate Invoice Modal */}
      <Modal
        open={genModalOpen}
        onClose={() => setGenModalOpen(false)}
        title="Generate Invoice from Authorized Work"
      >
        <form onSubmit={handleGenerateInvoice} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Completed Job Card</label>
            <select
              required
              className="input-field"
              value={genForm.jobCardId}
              onChange={(e) => setGenForm({ ...genForm, jobCardId: e.target.value })}
            >
              {eligibleJobs.map((j) => (
                <option key={j._id} value={j._id}>
                  {j.jobNumber} — {j.vehicle?.registrationNumber} ({j.customer?.name})
                </option>
              ))}
            </select>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Coupon Code (optional)</label>
              <input
                type="text"
                className="input-field uppercase"
                placeholder="CARE15"
                value={genForm.couponCode}
                onChange={(e) => setGenForm({ ...genForm, couponCode: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Redeem Loyalty Points</label>
              <input
                type="number"
                min={0}
                className="input-field"
                value={genForm.redeemPoints}
                onChange={(e) => setGenForm({ ...genForm, redeemPoints: e.target.value })}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={genForm.sendEmail}
              onChange={(e) => setGenForm({ ...genForm, sendEmail: e.target.checked })}
            />
            Send invoice email with PDF attachment (if SMTP configured)
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setGenModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              <Receipt className="w-4 h-4" /> Issue Invoice
            </button>
          </div>
        </form>
      </Modal>

      {/* Manual Payment Modal */}
      <Modal
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title={`Record Payment — ${payInvoice?.invoiceNumber || ''}`}
      >
        <form onSubmit={handleRecordManualPayment} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Payment Method</label>
              <select
                className="input-field"
                value={manualForm.method}
                onChange={(e) => setManualForm({ ...manualForm, method: e.target.value })}
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Amount (Max {formatCurrency(payInvoice?.balanceDue || 0)})
              </label>
              <input
                type="number"
                step="0.01"
                required
                min={1}
                max={payInvoice?.balanceDue}
                className="input-field"
                value={manualForm.amount}
                onChange={(e) => setManualForm({ ...manualForm, amount: e.target.value })}
              />
            </div>
          </div>
          {manualForm.method === 'UPI' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">UPI Reference ID</label>
              <input
                type="text"
                required
                placeholder="e.g. UPI411298451234"
                className="input-field"
                value={manualForm.upiReference}
                onChange={(e) => setManualForm({ ...manualForm, upiReference: e.target.value })}
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Notes</label>
            <input
              type="text"
              className="input-field"
              value={manualForm.notes}
              onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayInvoice(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Record Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
