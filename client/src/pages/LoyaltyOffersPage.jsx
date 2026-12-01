import { useEffect, useState } from 'react';
import { Gift, Tag, Send, Plus, Trash2 } from 'lucide-react';
import api, { formatCurrency, formatDate } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';

export default function LoyaltyOffersPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [summary, setSummary] = useState(null);
  const [offers, setOffers] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Create Offer Modal
  const [offerModal, setOfferModal] = useState(false);
  const [offerForm, setOfferForm] = useState({
    name: '',
    description: '',
    code: '',
    discountType: 'percentage',
    discountValue: 10,
    minOrderAmount: 1000,
    startDate: new Date().toISOString().slice(0, 10),
    expiryDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    isActive: true,
  });

  // Campaign Modal
  const [campaignOffer, setCampaignOffer] = useState(null);
  const [selectedCustIds, setSelectedCustIds] = useState([]);

  const loadData = async () => {
    setLoading(true);
    try {
      const reqs = [api.get('/loyalty/offers')];
      if (user.role === 'customer') reqs.push(api.get('/loyalty/summary'));
      if (isAdmin) reqs.push(api.get('/users?role=customer'));
      const [oRes, secondRes] = await Promise.all(reqs);
      setOffers(oRes.data.offers);
      if (user.role === 'customer' && secondRes) setSummary(secondRes.data);
      if (isAdmin && secondRes) {
        setCustomers(secondRes.data.users);
        setSelectedCustIds(secondRes.data.users.filter((c) => !c.marketingOptOut).map((c) => c._id));
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load rewards and offers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/loyalty/offers', offerForm);
      setOfferModal(false);
      setMessage('Promotional offer created');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create offer');
    }
  };

  const handleToggleOffer = async (offer) => {
    await api.put(`/loyalty/offers/${offer._id}`, { isActive: !offer.isActive });
    await loadData();
  };

  const handleDeleteOffer = async (id) => {
    if (!window.confirm('Delete this offer?')) return;
    await api.delete(`/loyalty/offers/${id}`);
    await loadData();
  };

  const handleSendCampaign = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post(`/loyalty/offers/${campaignOffer._id}/campaign`, {
        customerIds: selectedCustIds,
      });
      const st = res.data.stats;
      setMessage(
        `Campaign processed: ${st.sent} sent, ${st.skippedOptOut} skipped (opted out), ${st.failed} skipped/failed (check SMTP config).`
      );
      setCampaignOffer(null);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Campaign failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Loyalty Rewards, Offers & Campaigns</h1>
          <p className="text-sm text-slate-400">
            Earn and redeem loyalty points, browse coupon codes, and manage promotional campaigns.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setOfferModal(true)} className="btn-primary text-xs">
            <Plus className="w-4 h-4" /> Create Offer / Coupon
          </button>
        )}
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

      {loading ? (
        <p className="text-sm text-slate-400">Loading loyalty & offers...</p>
      ) : (
        <>
          {user.role === 'customer' && summary && (
            <div className="grid lg:grid-cols-3 gap-6">
              <div className="card p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase">
                    <Gift className="w-4 h-4" /> Loyalty Balance
                  </div>
                  <p className="text-4xl font-bold text-white mt-3">{summary.pointsBalance}</p>
                  <p className="text-xs text-slate-400 mt-1">
                    1 Point = {formatCurrency(summary.pointValueInRupees)} discount • Earn{' '}
                    {summary.pointsPerHundred} pts per INR 100 spent
                  </p>
                </div>
                <p className="text-xs text-slate-400 mt-4 pt-3 border-t border-slate-800">
                  Redeem up to {summary.maxRedeemPercentage}% of your invoice subtotal at checkout.
                </p>
              </div>

              <div className="lg:col-span-2 card p-5">
                <h2 className="text-sm font-semibold text-white mb-3">Points History</h2>
                {summary.transactions.length === 0 ? (
                  <p className="text-xs text-slate-400">No reward transactions yet.</p>
                ) : (
                  <div className="overflow-x-auto max-h-52">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-400 border-b border-slate-800">
                          <th className="pb-2">Date</th>
                          <th className="pb-2">Description</th>
                          <th className="pb-2 text-right">Points</th>
                          <th className="pb-2 text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {summary.transactions.map((t) => (
                          <tr key={t._id}>
                            <td className="py-2 text-slate-400">{formatDate(t.createdAt)}</td>
                            <td className="py-2 text-slate-200">{t.description}</td>
                            <td
                              className={`py-2 text-right font-semibold ${
                                t.points >= 0 ? 'text-emerald-400' : 'text-orange-400'
                              }`}
                            >
                              {t.points >= 0 ? `+${t.points}` : t.points}
                            </td>
                            <td className="py-2 text-right text-slate-300">{t.balanceAfter}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-white">Active Offers & Coupons</h2>
            {offers.length === 0 ? (
              <div className="card p-8 text-center text-sm text-slate-400">No active offers available.</div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {offers.map((offer) => (
                  <div
                    key={offer._id}
                    className={`card p-5 flex flex-col justify-between ${!offer.isActive ? 'opacity-60' : ''}`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold px-2.5 py-1 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <Tag className="w-3.5 h-3.5" /> {offer.code}
                        </span>
                        <span className="text-xs font-semibold text-emerald-400">
                          {offer.discountType === 'percentage'
                            ? `${offer.discountValue}% OFF`
                            : `${formatCurrency(offer.discountValue)} OFF`}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-white mt-3">{offer.name}</h3>
                      <p className="text-xs text-slate-400 mt-1">{offer.description}</p>
                      <p className="text-[11px] text-slate-400 mt-3">
                        Min Order: {formatCurrency(offer.minOrderAmount)} • Valid until{' '}
                        {formatDate(offer.expiryDate)}
                      </p>
                      {isAdmin && offer.lastCampaignStats?.targeted > 0 && (
                        <p className="text-[11px] text-sky-300 mt-1">
                          Last campaign: {offer.lastCampaignStats.sent} sent /{' '}
                          {offer.lastCampaignStats.skippedOptOut} opted out
                        </p>
                      )}
                    </div>

                    {isAdmin && (
                      <div className="mt-4 pt-3 border-t border-slate-800 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setCampaignOffer(offer)}
                          disabled={!offer.isActive}
                          className="btn-primary text-xs flex-1"
                        >
                          <Send className="w-3.5 h-3.5" /> Send Campaign
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleOffer(offer)}
                          className="btn-secondary text-xs"
                        >
                          {offer.isActive ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOffer(offer._id)}
                          className="btn-danger text-xs"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Create Offer Modal */}
      <Modal open={offerModal} onClose={() => setOfferModal(false)} title="Create Offer / Coupon">
        <form onSubmit={handleCreateOffer} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Offer Name</label>
              <input
                type="text"
                required
                className="input-field"
                value={offerForm.name}
                onChange={(e) => setOfferForm({ ...offerForm, name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Coupon Code</label>
              <input
                type="text"
                required
                className="input-field uppercase"
                value={offerForm.code}
                onChange={(e) => setOfferForm({ ...offerForm, code: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              rows={2}
              required
              className="input-field"
              value={offerForm.description}
              onChange={(e) => setOfferForm({ ...offerForm, description: e.target.value })}
            />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Discount Type</label>
              <select
                className="input-field"
                value={offerForm.discountType}
                onChange={(e) => setOfferForm({ ...offerForm, discountType: e.target.value })}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed Amount (INR)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Value</label>
              <input
                type="number"
                required
                min={1}
                className="input-field"
                value={offerForm.discountValue}
                onChange={(e) => setOfferForm({ ...offerForm, discountValue: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Min Order (INR)</label>
              <input
                type="number"
                min={0}
                className="input-field"
                value={offerForm.minOrderAmount}
                onChange={(e) => setOfferForm({ ...offerForm, minOrderAmount: e.target.value })}
              />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Start Date</label>
              <input
                type="date"
                required
                className="input-field"
                value={offerForm.startDate}
                onChange={(e) => setOfferForm({ ...offerForm, startDate: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Expiry Date</label>
              <input
                type="date"
                required
                className="input-field"
                value={offerForm.expiryDate}
                onChange={(e) => setOfferForm({ ...offerForm, expiryDate: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOfferModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Create Offer
            </button>
          </div>
        </form>
      </Modal>

      {/* Send Promotional Campaign Modal */}
      <Modal
        open={Boolean(campaignOffer)}
        onClose={() => setCampaignOffer(null)}
        title={`Send Promotional Campaign — ${campaignOffer?.code || ''}`}
      >
        <form onSubmit={handleSendCampaign} className="space-y-4">
          <p className="text-xs text-slate-300">
            Select customers to receive this promotional offer email. Customers who opted out of marketing
            emails are automatically excluded by the server.
          </p>
          <div className="max-h-56 overflow-y-auto space-y-1.5">
            {customers.map((c) => (
              <label
                key={c._id}
                className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 text-xs cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={c.marketingOptOut}
                    checked={selectedCustIds.includes(c._id) && !c.marketingOptOut}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedCustIds([...selectedCustIds, c._id]);
                      else setSelectedCustIds(selectedCustIds.filter((id) => id !== c._id));
                    }}
                  />
                  <span>
                    {c.name} ({c.email})
                  </span>
                </div>
                {c.marketingOptOut && (
                  <span className="text-[11px] text-amber-400">Opted Out</span>
                )}
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCampaignOffer(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              <Send className="w-3.5 h-3.5" /> Send Promotional Emails
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
