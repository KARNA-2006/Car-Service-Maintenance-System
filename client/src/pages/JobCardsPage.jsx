import { useEffect, useState, useRef } from 'react';
import {
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  Upload,
  Plus,
  Trash2,
  ShieldCheck,
  Wrench,
  FileText,
  CalendarClock,
  Lock,
  Search,
  RefreshCw,
} from 'lucide-react';
import api, { formatCurrency, formatDateTime } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import WorkflowTimeline from '../components/WorkflowTimeline';

const INSPECTION_STATUSES = ['Good', 'Needs Attention', 'Critical', 'Not Checked'];

const DEFAULT_QC_CHECKLIST = [
  { item: 'Completed work matches authorized estimate items', passed: false, note: '' },
  { item: 'Road test / functional inspection passed', passed: false, note: '' },
  { item: 'Fluid levels & safety fasteners verified', passed: false, note: '' },
  { item: 'Vehicle interior & exterior clean for handover', passed: false, note: '' },
];

export default function JobCardsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isMechanic = user?.role === 'mechanic';
  const isCustomer = user?.role === 'customer';
  const isSupport = user?.role === 'support';

  const canMechanicWork = isMechanic;

  const [jobCards, setJobCards] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingBookings, setPendingBookings] = useState([]);
  const [storeProducts, setStoreProducts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [mechanics, setMechanics] = useState([]);
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Inspection form state
  const [checklist, setChecklist] = useState([]);
  const [problemsText, setProblemsText] = useState('');
  const [partReplacementRequired, setPartReplacementRequired] = useState(false);
  const [overallSummary, setOverallSummary] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const imageInputRef = useRef(null);

  // Estimate creation form
  const [estItems, setEstItems] = useState([
    { title: '', itemType: 'service', quantity: 1, partsCost: 0, laborCost: 0, productId: '', sku: '' },
  ]);
  const [estNotes, setEstNotes] = useState('');
  const [estDiscount, setEstDiscount] = useState(0);
  const [estAdditional, setEstAdditional] = useState(false);

  // Customer estimate decision state (tracks acceptance for every item ID)
  const [decisionNote, setDecisionNote] = useState('');
  const [acceptedItemMap, setAcceptedItemMap] = useState({});
  const [rejectConfirmEstId, setRejectConfirmEstId] = useState(null);

  // Repair log state
  const [repairNotes, setRepairNotes] = useState('');
  const [partsUsed, setPartsUsed] = useState([]);
  const [laborItems, setLaborItems] = useState([]);

  // Quality check state
  const [qcChecklist, setQcChecklist] = useState(DEFAULT_QC_CHECKLIST);
  const [qcNotes, setQcNotes] = useState('');

  const buildInitialEstimateItems = (jc, needsParts) => {
    const baseServices = (jc.requestedServices || []).map((s) => ({
      title: s.name,
      itemType: 'service',
      quantity: 1,
      partsCost: 0,
      laborCost: s.price || 0,
      productId: '',
      sku: '',
    }));
    if (needsParts) {
      return [
        ...baseServices,
        {
          title: '',
          itemType: 'part',
          quantity: 1,
          partsCost: 0,
          laborCost: 0,
          productId: '',
          sku: '',
        },
      ];
    }
    return baseServices.length > 0
      ? baseServices
      : [
        {
          title: '',
          itemType: 'service',
          quantity: 1,
          partsCost: 0,
          laborCost: 0,
          productId: '',
          sku: '',
        },
      ];
  };

  const loadStoreCatalogParts = async () => {
    try {
      const res = await api.get('/store/products', { params: { category: 'Spare Part' } });
      setStoreProducts(res.data.products || []);
    } catch {
      setStoreProducts([]);
    }
  };

  const loadList = async (preserveId) => {
    setLoading(true);
    try {
      const reqs = [api.get('/job-cards')];
      if (isAdmin) reqs.push(api.get('/users/mechanics'));
      if (isCustomer) reqs.push(api.get('/bookings'));
      if (isMechanic) reqs.push(api.get('/store/products', { params: { category: 'Spare Part' } }));

      const results = await Promise.all(reqs);
      let idx = 0;
      const jcRes = results[idx++];
      const mRes = isAdmin ? results[idx++] : null;
      const bRes = isCustomer ? results[idx++] : null;
      const pRes = isMechanic ? results[idx++] : null;

      const list = jcRes.data.jobCards || [];
      setJobCards(list);

      if (mRes) setMechanics(mRes.data.mechanics || []);
      if (pRes) setStoreProducts(pRes.data.products || []);

      if (bRes) {
        const linkedBookingIds = new Set(
          list.map((j) => String(j.booking?._id || j.booking)).filter(Boolean)
        );
        const activeUncheckedIn = (bRes.data.bookings || []).filter(
          (b) =>
            !linkedBookingIds.has(String(b._id)) &&
            !['Cancelled', 'Completed'].includes(b.status)
        );
        setPendingBookings(activeUncheckedIn);
      }

      const targetId = preserveId || selectedId || list[0]?._id;
      if (targetId && list.some((j) => j._id === targetId)) {
        setSelectedId(targetId);
      } else {
        setSelectedId(list[0]?._id || null);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load job cards');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id) => {
    if (!id) {
      setDetail(null);
      return;
    }
    try {
      const res = await api.get(`/job-cards/${id}`);
      setDetail(res.data);
      setRejectConfirmEstId(null);

      const ins = res.data.inspection;
      const jc = res.data.jobCard;
      const isEditable =
        canMechanicWork && ['Checked In', 'Inspection'].includes(jc.status);

      let savedDraft = null;
      if (isEditable) {
        try {
          const raw = sessionStorage.getItem(`inspection_draft_${id}`);
          if (raw) savedDraft = JSON.parse(raw);
        } catch {
          savedDraft = null;
        }
      }

      const needsParts = savedDraft
        ? Boolean(savedDraft.partReplacementRequired)
        : Boolean(ins?.partReplacementRequired);

      if (savedDraft) {
        setChecklist(savedDraft.checklist || ins?.checklist || []);
        setProblemsText(savedDraft.problemsText ?? (ins?.identifiedProblems || []).join('\n'));
        setPartReplacementRequired(needsParts);
        setOverallSummary(savedDraft.overallSummary ?? ins?.overallSummary ?? '');
      } else if (ins) {
        setChecklist(ins.checklist || []);
        setProblemsText((ins.identifiedProblems || []).join('\n'));
        setPartReplacementRequired(needsParts);
        setOverallSummary(ins.overallSummary || '');
      } else {
        setPartReplacementRequired(false);
      }

      setRepairNotes(jc.repairNotes || '');
      setPartsUsed(jc.partsUsed || []);
      setLaborItems(jc.laborItems || []);

      // Initialize customer item acceptance toggles for all items in any pending estimate
      const nextItemMap = {};
      (res.data.estimates || []).forEach((est) => {
        if (est.status === 'Pending Approval') {
          est.items.forEach((it) => {
            nextItemMap[it._id] = true;
          });
        }
      });
      setAcceptedItemMap(nextItemMap);

      setEstItems(buildInitialEstimateItems(jc, needsParts));

      if (jc.qualityCheck?.checklist?.length) {
        setQcChecklist(jc.qualityCheck.checklist);
        setQcNotes(jc.qualityCheck.notes || '');
      } else {
        setQcChecklist(DEFAULT_QC_CHECKLIST.map((item) => ({ ...item })));
        setQcNotes('');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load job card details');
    }
  };

  useEffect(() => {
    loadList();
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId]);

  useEffect(() => {
    if (activeTab === 'estimates' && isMechanic) {
      loadStoreCatalogParts();
    }
  }, [activeTab, isMechanic]);

  useEffect(() => {
    if (!selectedId || !detail?.jobCard) return;
    const isEditable =
      canMechanicWork &&
      ['Checked In', 'Inspection'].includes(detail.jobCard.status);

    if (!isEditable) return;

    sessionStorage.setItem(
      `inspection_draft_${selectedId}`,
      JSON.stringify({
        checklist,
        problemsText,
        partReplacementRequired,
        overallSummary,
      })
    );
  }, [selectedId, detail?.jobCard, canMechanicWork, checklist, problemsText, partReplacementRequired, overallSummary]);

  const notify = (msg) => {
    setMessage(msg);
    setError('');
    setTimeout(() => setMessage(''), 4000);
  };

  const handleAssignMechanic = async (mechanicId) => {
    if (!mechanicId) return;
    try {
      const res = await api.patch(`/job-cards/${selectedId}/assign-mechanic`, { mechanicId });
      notify(res.data.message);
      await loadList(selectedId);
      await loadDetail(selectedId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to assign mechanic');
    }
  };

  const handleTransitionStatus = async (nextStatus) => {
    try {
      const res = await api.patch(`/job-cards/${selectedId}/status`, { nextStatus });
      notify(res.data.message);
      await loadList(selectedId);
      await loadDetail(selectedId);
      if (nextStatus === 'Delivered' && isMechanic) {
        await loadStoreCatalogParts();
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Status transition not permitted');
    }
  };

  const handleSaveInspection = async (markCompleted) => {
    try {
      const identifiedProblems = problemsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.put(`/inspections/job-card/${selectedId}`, {
        checklist,
        identifiedProblems,
        partReplacementRequired,
        overallSummary,
        isCompleted: markCompleted,
      });
      sessionStorage.removeItem(`inspection_draft_${selectedId}`);
      notify(res.data.message);
      await loadList(selectedId);
      await loadDetail(selectedId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save inspection');
    }
  };

  const handleUploadImage = async (e) => {
    e.preventDefault();
    if (!imageFile) return;
    try {
      const fd = new FormData();
      fd.append('image', imageFile);
      fd.append('caption', imageCaption);
      const res = await api.post(`/inspections/job-card/${selectedId}/images`, fd);
      setImageFile(null);
      setImageCaption('');
      if (imageInputRef.current) {
        imageInputRef.current.value = '';
      }
      setDetail((prev) =>
        prev
          ? {
            ...prev,
            inspection: res.data.inspection
              ? {
                ...(prev.inspection || {}),
                ...res.data.inspection,
                images: res.data.inspection.images || [],
              }
              : prev.inspection,
          }
          : prev
      );
      notify('Inspection photo uploaded');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to upload photo');
    }
  };

  const handleClearSelectedImage = () => {
    setImageFile(null);
    setImageCaption('');
    if (imageInputRef.current) {
      imageInputRef.current.value = '';
    }
  };

  const handleDeleteUploadedImage = async (imageIndex) => {
    try {
      const res = await api.delete(`/inspections/job-card/${selectedId}/images/${imageIndex}`);
      setDetail((prev) =>
        prev
          ? {
            ...prev,
            inspection: res.data.inspection
              ? {
                ...(prev.inspection || {}),
                ...res.data.inspection,
                images: res.data.inspection.images || [],
              }
              : prev.inspection,
          }
          : prev
      );
      notify('Inspection photo removed');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to remove photo');
    }
  };

  const handleSelectStorePartForEstimate = (idx, productId) => {
    const prod = storeProducts.find((p) => String(p._id) === String(productId));
    setEstItems((prev) => {
      const next = [...prev];
      const current = next[idx];
      if (!prod) {
        next[idx] = {
          ...current,
          productId: '',
          sku: '',
          title: '',
          partsCost: 0,
        };
        return next;
      }
      const maxQty = Math.max(1, Number(prod.stockQty) || 1);
      const safeQty = Math.min(Math.max(1, Number(current.quantity) || 1), maxQty);
      next[idx] = {
        ...current,
        itemType: 'part',
        productId: prod._id,
        sku: prod.sku,
        title: `${prod.name} (${prod.sku})`,
        quantity: safeQty,
        partsCost: Number(prod.price) || 0,
        laborCost: 0,
      };
      return next;
    });
  };

  const handleCreateEstimate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post('/estimates', {
        jobCardId: selectedId,
        items: estItems,
        discountAmount: Number(estDiscount) || 0,
        notes: estNotes,
        isAdditionalWork: estAdditional,
      });
      notify(res.data.message);
      setEstNotes('');
      await loadList(selectedId);
      await loadDetail(selectedId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create estimate');
    }
  };

  const handleDecideEstimate = async (estimate, decision, rejectionAction = null) => {
    try {
      const approvedItemIds = estimate.items
        .filter((it) => acceptedItemMap[it._id] !== false)
        .map((it) => it._id);

      if (decision === 'Approved' && approvedItemIds.length === 0) {
        setError('Select at least one item to approve, or click "Reject Estimate" to reject the entire estimate.');
        return;
      }

      const res = await api.patch(`/estimates/${estimate._id}/decide`, {
        decision,
        rejectionAction,
        customerDecisionNote: decisionNote,
        approvedItemIds,
      });
      notify(res.data.message);
      setDecisionNote('');
      setRejectConfirmEstId(null);
      await loadList(selectedId);
      await loadDetail(selectedId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit decision');
    }
  };

  const handleSaveRepairLog = async (e) => {
    e.preventDefault();
    if (!canEditRepairLog) return;
    try {
      const normalizedParts = partsUsed.map((p) => ({
        ...p,
        quantity: Math.max(0.01, Number(p.quantity) || 1),
        unitCost: Math.max(0, Number(p.unitCost) || 0),
      }));
      const normalizedLabor = laborItems.map((l) => ({
        ...l,
        hours: Math.max(0.01, Number(l.hours) || 0.5),
        cost: Math.max(0, Number(l.cost) || 0),
      }));

      const res = await api.patch(`/job-cards/${selectedId}/work`, {
        repairNotes,
        partsUsed: normalizedParts,
        laborItems: normalizedLabor,
      });
      notify(res.data.message);
      await loadDetail(selectedId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save repair log');
    }
  };

  const handleCompleteQualityCheck = async (markCompleted) => {
    try {
      const res = await api.post(`/job-cards/${selectedId}/quality-check`, {
        checklist: qcChecklist,
        notes: qcNotes,
        markCompleted,
      });
      notify(res.data.message);
      await loadList(selectedId);
      await loadDetail(selectedId);
    } catch (err) {
      setError(err.response?.data?.message || 'Quality check failed');
    }
  };

  const filteredJobCards = jobCards.filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.jobNumber?.toLowerCase().includes(q) ||
      item.booking?.bookingNumber?.toLowerCase().includes(q) ||
      item.vehicle?.registrationNumber?.toLowerCase().includes(q) ||
      item.customer?.name?.toLowerCase().includes(q)
    );
  });

  const jc = detail?.jobCard;
  const estimates = detail?.estimates || [];
  const invoice = detail?.invoice || null;
  const isInvoicePaid = invoice?.paymentStatus === 'Paid';
  const latestEstimate = estimates[0] || null;

  const inspectionCompleted = Boolean(detail?.inspection?.isCompleted);
  const needsPartReplacement = Boolean(detail?.inspection?.partReplacementRequired);
  const isJobClosed = Boolean(jc && ['Completed', 'Delivered', 'Cancelled'].includes(jc.status));

  const canGenerateEstimate =
    canMechanicWork &&
    !isJobClosed &&
    (!latestEstimate ||
      (latestEstimate.status === 'Rejected' && latestEstimate.rejectionAction === 're_estimate'));

  const canEditInspection =
    canMechanicWork &&
    jc &&
    ['Checked In', 'Inspection'].includes(jc.status) &&
    !isJobClosed;

  const canEditRepairLog =
    canMechanicWork && jc && jc.status === 'In Progress';

  const hasAdminAction =
    isAdmin &&
    jc &&
    ((jc.status === 'Awaiting Customer Approval' &&
      estimates.some((e) => e.status === 'Approved')) ||
      jc.status === 'Quality Check' ||
      (jc.status === 'Completed' && isInvoicePaid));

  const hasMechanicAction =
    isMechanic &&
    jc &&
    ['Checked In', 'Inspection', 'In Progress'].includes(jc.status);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">
          {isMechanic
            ? 'Assigned Job Cards & Inspections'
            : isCustomer
              ? 'Live Service Progress & Estimates'
              : isSupport
                ? 'Job Cards & Live Service Lookup'
                : 'Job Cards, Inspections & Workflow'}
        </h1>
        <p className="text-sm text-slate-400">
          Track step-by-step garage workflow, digital checklists, customer authorizations, and quality checks.
        </p>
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

      {/* Booked Appointments Awaiting Workshop Check-In (Customer View) */}
      {!loading && isCustomer && pendingBookings.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <CalendarClock className="w-4 h-4" />
            <span>Booked Appointments (Awaiting Workshop Check-In)</span>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {pendingBookings.map((booking) => (
              <div
                key={booking._id}
                className="card p-4 border-amber-500/30 bg-slate-900/80 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-amber-400">
                    {booking.bookingNumber}
                  </span>
                  <StatusBadge status={booking.status || 'Booked'} />
                </div>
                <p className="text-sm font-semibold text-white">
                  {booking.vehicle?.make} {booking.vehicle?.model} (
                  {booking.vehicle?.registrationNumber})
                </p>
                <p className="text-xs text-slate-400">
                  Scheduled: {formatDateTime(booking.scheduledDate)}
                  {booking.timeSlot ? ` • ${booking.timeSlot}` : ''}
                </p>
                {booking.services?.length > 0 && (
                  <div className="pt-1 border-t border-slate-800/80 flex flex-wrap gap-1.5">
                    {booking.services.map((srv, i) => (
                      <span
                        key={i}
                        className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300"
                      >
                        {srv.name || srv.service?.name || 'Service'}
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-slate-400">
                  Booked — your live inspection & repair workflow will appear here once checked in at the workshop.
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-400">Loading job cards...</p>
      ) : jobCards.length === 0 ? (
        pendingBookings.length === 0 && (
          <div className="card p-10 text-center text-sm text-slate-400">
            No job cards found. {isAdmin && 'Check in a confirmed booking to create a job card.'}
          </div>
        )
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Job Cards List */}
          <div className="lg:col-span-4 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search by Booking ID"
                style={{ paddingLeft: '2.25rem' }}
                className="input-field text-xs py-2"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {filteredJobCards.length === 0 && (
              <div className="card p-4 text-xs text-slate-400 text-center">
                No job cards match "{searchQuery}".
              </div>
            )}

            {filteredJobCards.map((item) => (
              <button
                key={item._id}
                type="button"
                onClick={() => setSelectedId(item._id)}
                className={`w-full text-left p-4 rounded-xl border transition ${selectedId === item._id
                  ? 'bg-slate-900 border-amber-500/60 ring-1 ring-amber-500/30'
                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-amber-400">{item.jobNumber}</span>
                  <StatusBadge status={item.status} />
                </div>
                <p className="font-semibold text-white text-sm mt-2">
                  {item.vehicle?.make} {item.vehicle?.model} ({item.vehicle?.registrationNumber})
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {item.customer?.name} • {item.odometerReading?.toLocaleString('en-IN')} km
                </p>
                {item.booking?.bookingNumber && (
                  <p className="text-[11px] font-mono text-slate-400 mt-1">
                    Booking: {item.booking.bookingNumber}
                  </p>
                )}
                {item.assignedMechanic && (
                  <p className="text-[11px] text-slate-400 mt-0.5">Mechanic: {item.assignedMechanic.name}</p>
                )}
              </button>
            ))}
          </div>

          {/* Selected Job Card Detail */}
          <div className="lg:col-span-8">
            {jc && (
              <div className="card p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-amber-400">{jc.jobNumber}</span>
                      <StatusBadge status={jc.status} />
                    </div>
                    <h2 className="text-lg font-bold text-white mt-1">
                      {jc.vehicle?.make} {jc.vehicle?.model} ({jc.vehicle?.registrationNumber})
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Booking: {jc.booking?.bookingNumber} • Odometer: {jc.odometerReading?.toLocaleString('en-IN')} km
                      {' • '}Customer: {jc.customer?.name}
                    </p>
                  </div>

                  {isAdmin && (
                    <div className="min-w-[200px]">
                      <label className="block text-[11px] text-slate-400 mb-1">Assigned Mechanic</label>
                      <select
                        disabled={isJobClosed}
                        className="input-field text-xs py-1.5"
                        value={jc.assignedMechanic?._id || ''}
                        onChange={(e) => handleAssignMechanic(e.target.value)}
                      >
                        <option value="">Select mechanic...</option>
                        {mechanics.map((m) => (
                          <option key={m._id} value={m._id}>
                            {m.name} ({m.activeJobs} active)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <WorkflowTimeline currentStatus={jc.status} />

                {/* Role-Specific Workflow Action Controls */}
                {!['Delivered', 'Cancelled'].includes(jc.status) && (
                  <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-300">
                      {hasMechanicAction
                        ? 'Mechanic Actions:'
                        : hasAdminAction
                          ? 'Admin Actions:'
                          : 'Current Stage Status:'}
                    </span>

                    <div className="flex flex-wrap gap-2">
                      {isMechanic && jc.status === 'Checked In' && (
                        <button
                          type="button"
                          onClick={() => handleTransitionStatus('Inspection')}
                          className="btn-secondary text-xs"
                        >
                          Start Inspection
                        </button>
                      )}
                      {isMechanic && jc.status === 'Inspection' && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('estimates')}
                          className="btn-primary text-xs"
                        >
                          {latestEstimate?.rejectionAction === 're_estimate'
                            ? 'Prepare Revised Estimate'
                            : 'Create Estimate for Approval'}
                        </button>
                      )}
                      {isMechanic && jc.status === 'In Progress' && (
                        <button
                          type="button"
                          onClick={() => handleTransitionStatus('Quality Check')}
                          className="btn-primary text-xs"
                        >
                          Mark Repair Done → Awaiting Quality Check
                        </button>
                      )}

                      {isAdmin &&
                        jc.status === 'Awaiting Customer Approval' &&
                        estimates.some((e) => e.status === 'Approved') && (
                          <button
                            type="button"
                            onClick={() => handleTransitionStatus('In Progress')}
                            className="btn-secondary text-xs"
                          >
                            Move to In Progress
                          </button>
                        )}
                      {isAdmin && jc.status === 'Quality Check' && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('quality')}
                          className="btn-primary text-xs"
                        >
                          Complete Final Quality Check
                        </button>
                      )}
                      {isAdmin && jc.status === 'Completed' && (
                        isInvoicePaid ? (
                          <button
                            type="button"
                            onClick={() => handleTransitionStatus('Delivered')}
                            className="btn-primary text-xs"
                          >
                            Mark Vehicle Delivered
                          </button>
                        ) : (
                          <span className="text-xs text-amber-300">
                            {invoice
                              ? `Awaiting invoice payment (${invoice.invoiceNumber} • ${invoice.paymentStatus}) before marking Delivered.`
                              : 'Generate invoice & complete payment in Invoices & Payments before marking Delivered.'}
                          </span>
                        )
                      )}

                      {isAdmin && ['Checked In', 'Inspection'].includes(jc.status) && (
                        <span className="text-xs text-slate-400">
                          {jc.assignedMechanic
                            ? `Waiting for Mechanic (${jc.assignedMechanic.name}) to complete inspection & submit estimate.`
                            : 'Assign a mechanic above so they can begin vehicle inspection.'}
                        </span>
                      )}
                      {isAdmin &&
                        jc.status === 'Awaiting Customer Approval' &&
                        !estimates.some((e) => e.status === 'Approved') && (
                          <span className="text-xs text-amber-300">
                            Waiting for Customer ({jc.customer?.name}) to approve or reject the estimate.
                          </span>
                        )}
                      {isAdmin && jc.status === 'In Progress' && (
                        <span className="text-xs text-slate-400">
                          Mechanic ({jc.assignedMechanic?.name || 'Assigned'}) is currently performing repairs.
                        </span>
                      )}
                      {isMechanic && jc.status === 'Awaiting Customer Approval' && (
                        <span className="text-xs text-amber-300">
                          Waiting for Customer authorization before starting repairs.
                        </span>
                      )}
                      {isMechanic && ['Quality Check', 'Completed'].includes(jc.status) && (
                        <span className="text-xs text-slate-400">
                          Submitted to Admin for final quality check & vehicle handover.
                        </span>
                      )}
                      {isCustomer && jc.status === 'Awaiting Customer Approval' && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('estimates')}
                          className="btn-primary text-xs"
                        >
                          Review & Approve Estimate
                        </button>
                      )}
                      {isCustomer && jc.status !== 'Awaiting Customer Approval' && (
                        <span className="text-xs text-slate-400">
                          Workshop is currently handling stage: <strong className="text-slate-200">{jc.status}</strong>
                        </span>
                      )}
                      {isSupport && (
                        <span className="text-xs text-slate-400">
                          Stage: <strong className="text-slate-200">{jc.status}</strong>
                          {jc.assignedMechanic ? ` • Mechanic: ${jc.assignedMechanic.name}` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {jc.status === 'Cancelled' && (
                  <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 text-xs text-red-300">
                    This job card and booking appointment have been cancelled. All further workshop processes are closed.
                  </div>
                )}

                {/* Sub-tabs */}
                <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2">
                  {[
                    { id: 'overview', label: 'Overview', icon: FileText },
                    { id: 'inspection', label: 'Digital Inspection', icon: ClipboardCheck },
                    { id: 'estimates', label: `Estimates (${estimates.length})`, icon: ShieldCheck },
                    { id: 'repair', label: 'Parts & Labor Log', icon: Wrench },
                    { id: 'quality', label: 'Quality Check', icon: CheckCircle2 },
                  ].map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveTab(id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${activeTab === id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                        }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                {/* Tab: Overview */}
                {activeTab === 'overview' && (
                  <div className="space-y-4 text-sm">
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
                        <p className="text-xs text-slate-400 font-semibold uppercase">Requested Services</p>
                        <ul className="mt-2 space-y-1 text-xs text-slate-200">
                          {jc.requestedServices?.map((s, idx) => (
                            <li key={idx} className="flex justify-between">
                              <span>{s.name}</span>
                              <span className="text-amber-300">{formatCurrency(s.price)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
                        <p className="text-xs text-slate-400 font-semibold uppercase">Customer Concern</p>
                        <p className="mt-2 text-xs text-slate-300">
                          {jc.booking?.concernDescription || 'No special concern noted.'}
                        </p>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
                      <p className="text-xs text-slate-400 font-semibold uppercase mb-2">Service Timestamps</p>
                      <div className="grid sm:grid-cols-3 gap-2 text-xs text-slate-300">
                        <p>Checked In: {formatDateTime(jc.workflowTimestamps?.checkedInAt)}</p>
                        <p>Inspection: {formatDateTime(jc.workflowTimestamps?.inspectionCompletedAt)}</p>
                        <p>Approved: {formatDateTime(jc.workflowTimestamps?.approvedAt)}</p>
                        <p>Work Started: {formatDateTime(jc.workflowTimestamps?.workStartedAt)}</p>
                        <p>Completed: {formatDateTime(jc.workflowTimestamps?.completedAt)}</p>
                        <p>Delivered: {formatDateTime(jc.workflowTimestamps?.deliveredAt)}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab: Digital Inspection */}
                {activeTab === 'inspection' && (
                  <div className="space-y-4">
                    {canMechanicWork && !canEditInspection && (
                      <div className="rounded-lg bg-slate-900 border border-slate-700 p-3 text-xs text-slate-300 flex items-center gap-2">
                        <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                        <span>
                          {isJobClosed
                            ? `Digital inspection is locked because this job card is ${jc.status}.`
                            : 'Digital inspection is locked while the job card is awaiting customer approval or in progress.'}
                        </span>
                      </div>
                    )}

                    <div className="space-y-2">
                      {checklist.map((row, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 grid sm:grid-cols-12 gap-2 items-center"
                        >
                          <div className="sm:col-span-4 text-xs font-medium text-white">{row.component}</div>
                          <div className="sm:col-span-3">
                            {canEditInspection ? (
                              <select
                                className="input-field text-xs py-1"
                                value={row.status}
                                onChange={(e) => {
                                  const next = [...checklist];
                                  next[idx] = { ...row, status: e.target.value };
                                  setChecklist(next);
                                }}
                              >
                                {INSPECTION_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <StatusBadge status={row.status} />
                            )}
                          </div>
                          <div className="sm:col-span-5">
                            {canEditInspection ? (
                              <input
                                type="text"
                                placeholder="Observation note..."
                                className="input-field text-xs py-1"
                                value={row.notes || ''}
                                onChange={(e) => {
                                  const next = [...checklist];
                                  next[idx] = { ...row, notes: e.target.value };
                                  setChecklist(next);
                                }}
                              />
                            ) : (
                              <span className="text-xs text-slate-400">{row.notes || '—'}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Inspection Conclusion: Part Replacement Required? */}
                    <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                      <label className="block text-xs font-semibold uppercase text-amber-400">
                        Inspection Conclusion: Is Part Replacement Required?
                      </label>
                      <div className="flex flex-wrap gap-3 pt-1">
                        <label
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs transition ${canEditInspection ? 'cursor-pointer' : 'cursor-default opacity-80'
                            } ${partReplacementRequired
                              ? 'bg-amber-500/15 border-amber-500/50 text-white font-semibold'
                              : 'bg-slate-900 border-slate-800 text-slate-300'
                            }`}
                        >
                          <input
                            type="radio"
                            name="partReplacementRequired"
                            disabled={!canEditInspection}
                            checked={partReplacementRequired === true}
                            onChange={() => setPartReplacementRequired(true)}
                            className="text-amber-500"
                          />
                          <span>Yes — Part Replacement Needed (Store Part + Service Cost)</span>
                        </label>
                        <label
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs transition ${canEditInspection ? 'cursor-pointer' : 'cursor-default opacity-80'
                            } ${!partReplacementRequired
                              ? 'bg-emerald-500/15 border-emerald-500/50 text-white font-semibold'
                              : 'bg-slate-900 border-slate-800 text-slate-300'
                            }`}
                        >
                          <input
                            type="radio"
                            name="partReplacementRequired"
                            disabled={!canEditInspection}
                            checked={partReplacementRequired === false}
                            onChange={() => setPartReplacementRequired(false)}
                            className="text-emerald-500"
                          />
                          <span>No — Service / Repair Only (No Part Replacement)</span>
                        </label>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Identified Problems (one per line)
                        </label>
                        <textarea
                          rows={3}
                          disabled={!canEditInspection}
                          className="input-field text-xs"
                          value={problemsText}
                          onChange={(e) => setProblemsText(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Overall Inspection Summary
                        </label>
                        <textarea
                          rows={3}
                          disabled={!canEditInspection}
                          className="input-field text-xs"
                          value={overallSummary}
                          onChange={(e) => setOverallSummary(e.target.value)}
                        />
                      </div>
                    </div>

                    {canEditInspection && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveInspection(false)}
                          className="btn-secondary text-xs"
                        >
                          Save Draft Inspection
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveInspection(true)}
                          className="btn-primary text-xs"
                        >
                          Complete Digital Inspection
                        </button>
                      </div>
                    )}

                    {/* Inspection Images */}
                    <div className="pt-3 border-t border-slate-800 space-y-3">
                      <h4 className="text-xs font-semibold uppercase text-slate-400">
                        Inspection Photos ({detail.inspection?.images?.length || 0})
                      </h4>
                      {detail.inspection?.images?.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {detail.inspection.images.map((img, i) => (
                            <div
                              key={img._id || i}
                              className="relative rounded-lg overflow-hidden border border-slate-800 bg-slate-950"
                            >
                              <img
                                src={img.url}
                                alt={img.caption || 'Inspection'}
                                className="w-full h-28 object-cover"
                              />
                              {canEditInspection && !inspectionCompleted && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUploadedImage(i)}
                                  title="Remove photo"
                                  className="absolute top-1.5 right-1.5 p-1 rounded-md bg-slate-950/85 text-red-400 hover:bg-red-500 hover:text-white border border-slate-700 transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {img.caption && (
                                <p className="p-2 text-[11px] text-slate-300 truncate">{img.caption}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {canEditInspection && (
                        <form onSubmit={handleUploadImage} className="flex flex-wrap items-center gap-2">
                          <input
                            ref={imageInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                            className="text-xs text-slate-300"
                          />
                          {imageFile && (
                            <button
                              type="button"
                              onClick={handleClearSelectedImage}
                              className="btn-danger text-xs py-1 px-2"
                              title="Clear selected file"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Remove File
                            </button>
                          )}
                          <input
                            type="text"
                            placeholder="Photo caption..."
                            className="input-field text-xs max-w-xs"
                            value={imageCaption}
                            onChange={(e) => setImageCaption(e.target.value)}
                          />
                          <button type="submit" disabled={!imageFile} className="btn-secondary text-xs">
                            <Upload className="w-3.5 h-3.5" /> Upload Photo
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                )}

                {/* Tab: Estimates & Authorization */}
                {activeTab === 'estimates' && (
                  <div className="space-y-5">
                    {estimates.length === 0 && !canMechanicWork && (
                      <div className="p-6 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
                        No estimate has been submitted by the assigned mechanic yet.
                      </div>
                    )}

                    {estimates.map((est) => {
                      const isPendingCustomer = isCustomer && est.status === 'Pending Approval';
                      const activeItemsForCalc = isPendingCustomer
                        ? est.items.filter((it) => acceptedItemMap[it._id] !== false)
                        : est.items.filter((it) => it.approved !== false);

                      const previewSubtotal = activeItemsForCalc.reduce(
                        (s, it) => s + (Number(it.lineTotal) || 0),
                        0
                      );
                      const previewTaxable = Math.max(
                        0,
                        previewSubtotal - (Number(est.discountAmount) || 0)
                      );
                      const previewTotal =
                        previewTaxable + (previewTaxable * (est.taxRate ?? 18)) / 100;

                      return (
                        <div
                          key={est._id}
                          className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-bold text-amber-400">
                                  {est.estimateNumber} (v{est.version})
                                </span>
                                <StatusBadge status={est.status} />
                                {est.status === 'Rejected' && est.rejectionAction === 're_estimate' && (
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                    Re-estimate Requested
                                  </span>
                                )}
                                {est.status === 'Rejected' && est.rejectionAction === 'cancel_booking' && (
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30">
                                    Booking Cancelled
                                  </span>
                                )}
                                {est.isAdditionalWork && (
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-orange-500/15 text-orange-300">
                                    Supplemental Work
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-400 mt-0.5">
                                Created: {formatDateTime(est.createdAt)}
                                {est.decidedAt && ` • Decided: ${formatDateTime(est.decidedAt)}`}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-xs text-slate-400">
                                {isPendingCustomer
                                  ? `Selected Total (incl. ${est.taxRate}% GST)`
                                  : `Estimated Total (incl. ${est.taxRate}% GST)`}
                              </p>
                              <p className="text-base font-bold text-white">
                                {formatCurrency(isPendingCustomer ? previewTotal : est.grandTotal)}
                              </p>
                            </div>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="text-left text-slate-400 border-b border-slate-800">
                                  <th className="py-1.5">Item</th>
                                  <th className="py-1.5">Type</th>
                                  <th className="py-1.5 text-right">Qty</th>
                                  <th className="py-1.5 text-right">Parts</th>
                                  <th className="py-1.5 text-right">Service / Labor</th>
                                  <th className="py-1.5 text-right">Total</th>
                                  <th className="py-1.5 text-right">Item Decision</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/70 text-slate-200">
                                {est.items.map((it, idx) => {
                                  const itemAccepted = isPendingCustomer
                                    ? acceptedItemMap[it._id] !== false
                                    : it.approved !== false;

                                  return (
                                    <tr
                                      key={it._id || idx}
                                      className={!itemAccepted ? 'opacity-50 line-through' : ''}
                                    >
                                      <td className="py-2 font-medium">
                                        {it.title}
                                        {it.sku && (
                                          <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                            ({it.sku})
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 uppercase text-slate-400">{it.itemType}</td>
                                      <td className="py-2 text-right">{it.quantity}</td>
                                      <td className="py-2 text-right">{formatCurrency(it.partsCost)}</td>
                                      <td className="py-2 text-right">{formatCurrency(it.laborCost)}</td>
                                      <td className="py-2 text-right font-semibold">
                                        {formatCurrency(it.lineTotal)}
                                      </td>
                                      <td className="py-2 text-right">
                                        {isPendingCustomer ? (
                                          <div className="inline-flex gap-1">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setAcceptedItemMap((prev) => ({
                                                  ...prev,
                                                  [it._id]: true,
                                                }))
                                              }
                                              className={`px-2 py-0.5 rounded text-[11px] font-medium border ${itemAccepted
                                                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                                                : 'bg-slate-900 border-slate-700 text-slate-400'
                                                }`}
                                            >
                                              Accept
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setAcceptedItemMap((prev) => ({
                                                  ...prev,
                                                  [it._id]: false,
                                                }))
                                              }
                                              className={`px-2 py-0.5 rounded text-[11px] font-medium border ${!itemAccepted
                                                ? 'bg-red-500/20 border-red-500/50 text-red-300'
                                                : 'bg-slate-900 border-slate-700 text-slate-400'
                                                }`}
                                            >
                                              Reject
                                            </button>
                                          </div>
                                        ) : itemAccepted ? (
                                          <span className="text-[11px] text-emerald-400">Accepted</span>
                                        ) : (
                                          <span className="text-[11px] text-red-400">Rejected by Customer</span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {est.notes && <p className="text-xs text-slate-300">Notes: {est.notes}</p>}
                          {est.customerDecisionNote && (
                            <p className="text-xs text-emerald-300">
                              Customer Decision Note: {est.customerDecisionNote}
                            </p>
                          )}

                          {isPendingCustomer && (
                            <div className="pt-3 border-t border-slate-800 space-y-2.5">
                              <p className="text-[11px] text-amber-300">
                                Choose Accept or Reject for each service or replacement part item above, then click Approve & Authorize Work. Rejecting a part replacement keeps the normal service flow going without deducting store stock.
                              </p>
                              <input
                                type="text"
                                placeholder="Optional note (e.g., requested changes if asking for re-estimate, or reason for cancellation)..."
                                className="input-field text-xs"
                                value={decisionNote}
                                onChange={(e) => setDecisionNote(e.target.value)}
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleDecideEstimate(est, 'Approved')}
                                  className="btn-primary text-xs"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Authorize Work
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRejectConfirmEstId(
                                      rejectConfirmEstId === est._id ? null : est._id
                                    )
                                  }
                                  className="btn-danger text-xs"
                                >
                                  <XCircle className="w-3.5 h-3.5" /> Reject Estimate
                                </button>
                              </div>

                              {rejectConfirmEstId === est._id && (
                                <div className="p-3 rounded-lg bg-slate-900 border border-red-500/40 space-y-2">
                                  <p className="text-xs font-medium text-slate-200">
                                    How would you like to proceed after rejecting this estimate?
                                  </p>
                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleDecideEstimate(est, 'Rejected', 're_estimate')}
                                      className="btn-secondary text-xs border-amber-500/50 text-amber-300 hover:bg-amber-500/10"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5" /> Request Another Estimate
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDecideEstimate(est, 'Rejected', 'cancel_booking')
                                      }
                                      className="btn-danger text-xs"
                                    >
                                      <XCircle className="w-3.5 h-3.5" /> Cancel Booking Appointment
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Mechanic Estimate Generation Section */}
                    {canMechanicWork && !isJobClosed && (
                      canGenerateEstimate ? (
                        <form
                          onSubmit={handleCreateEstimate}
                          className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3"
                        >
                          {!inspectionCompleted ? (
                            <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-300">
                              Complete the <strong>Digital Inspection</strong> first and select whether part replacement is needed before submitting an estimate.
                            </div>
                          ) : (
                            <>
                              {latestEstimate?.status === 'Rejected' &&
                                latestEstimate?.rejectionAction === 're_estimate' && (
                                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-300">
                                    Customer rejected {latestEstimate.estimateNumber} and requested a revised estimate
                                    {latestEstimate.customerDecisionNote
                                      ? `: "${latestEstimate.customerDecisionNote}"`
                                      : '.'}
                                  </div>
                                )}

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h4 className="text-xs font-semibold uppercase text-amber-400">
                                    {latestEstimate?.rejectionAction === 're_estimate'
                                      ? 'Submit Revised Estimate for Customer Approval'
                                      : 'Create Estimate for Customer Approval'}
                                  </h4>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    Inspection Conclusion:{' '}
                                    {needsPartReplacement ? (
                                      <span className="text-amber-300 font-semibold">
                                        Part Replacement Needed — select replacement part(s) from the Store plus Service Cost.
                                      </span>
                                    ) : (
                                      <span className="text-emerald-300 font-semibold">
                                        No Part Replacement Needed — include Service Cost only.
                                      </span>
                                    )}
                                  </p>
                                </div>
                                <label className="flex items-center gap-1.5 text-xs text-slate-300">
                                  <input
                                    type="checkbox"
                                    checked={estAdditional}
                                    onChange={(e) => setEstAdditional(e.target.checked)}
                                  />
                                  Additional Work Estimate
                                </label>
                              </div>

                              <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-[11px] font-medium text-slate-400 px-1">
                                <span className="sm:col-span-5">
                                  {needsPartReplacement ? 'Store Part / Service Description' : 'Service Name'}
                                </span>
                                <span className="sm:col-span-2">Category</span>
                                <span className="sm:col-span-1">Qty</span>
                                <span className="sm:col-span-3">
                                  {needsPartReplacement ? 'Price (₹)' : 'Service Cost (₹)'}
                                </span>
                                <span className="sm:col-span-1 text-center">Del</span>
                              </div>

                              {estItems.map((item, idx) => {
                                const isPartRow = needsPartReplacement && item.itemType === 'part';
                                const selectedStoreProd = storeProducts.find(
                                  (p) => String(p._id) === String(item.productId)
                                );
                                const maxStock = selectedStoreProd
                                  ? Math.max(1, Number(selectedStoreProd.stockQty) || 1)
                                  : undefined;

                                return (
                                  <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center">
                                    {isPartRow ? (
                                      <select
                                        required
                                        className="input-field text-xs sm:col-span-5"
                                        value={item.productId || ''}
                                        onChange={(e) =>
                                          handleSelectStorePartForEstimate(idx, e.target.value)
                                        }
                                      >
                                        <option value="">Select spare part from store...</option>
                                        {storeProducts.map((sp) => (
                                          <option
                                            key={sp._id}
                                            value={sp._id}
                                            disabled={Number(sp.stockQty) <= 0}
                                          >
                                            {sp.name} ({sp.sku}) — {formatCurrency(sp.price)} • Stock:{' '}
                                            {sp.stockQty}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <input
                                        type="text"
                                        required
                                        placeholder="Service description"
                                        className="input-field text-xs sm:col-span-5"
                                        value={item.title}
                                        onChange={(e) => {
                                          const next = [...estItems];
                                          next[idx] = { ...item, title: e.target.value };
                                          setEstItems(next);
                                        }}
                                      />
                                    )}

                                    {needsPartReplacement ? (
                                      <select
                                        className="input-field text-xs sm:col-span-2"
                                        value={item.itemType}
                                        onChange={(e) => {
                                          const nextType = e.target.value;
                                          const currentAmount =
                                            (Number(item.partsCost) || 0) + (Number(item.laborCost) || 0);
                                          const next = [...estItems];
                                          next[idx] = {
                                            ...item,
                                            itemType: nextType,
                                            productId: nextType === 'part' ? item.productId : '',
                                            sku: nextType === 'part' ? item.sku : '',
                                            title: nextType === 'part' ? item.title : '',
                                            partsCost: nextType === 'part' ? item.partsCost || 0 : 0,
                                            laborCost: nextType === 'part' ? 0 : currentAmount,
                                          };
                                          setEstItems(next);
                                        }}
                                      >
                                        <option value="service">Service Cost</option>
                                        <option value="part">Store Part</option>
                                      </select>
                                    ) : (
                                      <span className="text-xs text-slate-400 sm:col-span-2 px-2">
                                        Service Cost
                                      </span>
                                    )}

                                    <input
                                      type="number"
                                      min={1}
                                      max={maxStock}
                                      placeholder="Qty"
                                      className="input-field text-xs sm:col-span-1"
                                      value={item.quantity}
                                      onChange={(e) => {
                                        const rawVal = Math.max(1, Number(e.target.value) || 1);
                                        const nextVal = maxStock ? Math.min(rawVal, maxStock) : rawVal;
                                        const next = [...estItems];
                                        next[idx] = { ...item, quantity: nextVal };
                                        setEstItems(next);
                                      }}
                                    />

                                    <input
                                      type="number"
                                      min={1}
                                      step="0.01"
                                      required
                                      readOnly={isPartRow}
                                      placeholder={isPartRow ? 'Store Price ₹' : 'Service Cost ₹'}
                                      className={`input-field text-xs sm:col-span-3 ${isPartRow ? 'opacity-80 cursor-not-allowed' : ''}`}
                                      value={isPartRow ? item.partsCost : item.laborCost}
                                      onChange={(e) => {
                                        if (isPartRow) return;
                                        const val = e.target.value;
                                        const next = [...estItems];
                                        next[idx] = {
                                          ...item,
                                          partsCost: 0,
                                          laborCost: val,
                                        };
                                        setEstItems(next);
                                      }}
                                    />

                                    <button
                                      type="button"
                                      onClick={() => setEstItems(estItems.filter((_, i) => i !== idx))}
                                      className="btn-danger text-xs sm:col-span-1 justify-center"
                                      disabled={estItems.length === 1}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                );
                              })}

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap gap-2">
                                  {needsPartReplacement ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEstItems([
                                          ...estItems,
                                          {
                                            title: '',
                                            itemType: 'part',
                                            quantity: 1,
                                            partsCost: 0,
                                            laborCost: 0,
                                            productId: '',
                                            sku: '',
                                          },
                                        ])
                                      }
                                      className="btn-secondary text-xs"
                                    >
                                      <Plus className="w-3.5 h-3.5" /> Add Store Part
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEstItems([
                                          ...estItems,
                                          {
                                            title: '',
                                            itemType: 'service',
                                            quantity: 1,
                                            partsCost: 0,
                                            laborCost: 0,
                                            productId: '',
                                            sku: '',
                                          },
                                        ])
                                      }
                                      className="btn-secondary text-xs"
                                    >
                                      <Plus className="w-3.5 h-3.5" /> Add Service Item
                                    </button>
                                  )}
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    placeholder="Discount (INR)"
                                    className="input-field text-xs max-w-[140px]"
                                    value={estDiscount}
                                    onChange={(e) => setEstDiscount(e.target.value)}
                                  />
                                </div>

                                <div className="text-xs text-slate-300">
                                  Subtotal:{' '}
                                  <strong className="text-white">
                                    {formatCurrency(
                                      estItems.reduce(
                                        (sum, it) =>
                                          sum +
                                          Math.max(1, Number(it.quantity) || 1) *
                                          ((Number(it.partsCost) || 0) + (Number(it.laborCost) || 0)),
                                        0
                                      )
                                    )}
                                  </strong>
                                </div>
                              </div>
                              <input
                                type="text"
                                placeholder="Estimate notes for customer..."
                                className="input-field text-xs"
                                value={estNotes}
                                onChange={(e) => setEstNotes(e.target.value)}
                              />
                              <button type="submit" className="btn-primary text-xs">
                                Submit Estimate for Customer Approval
                              </button>
                            </>
                          )}
                        </form>
                      ) : (
                        <div className="p-4 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-300 flex items-center gap-2">
                          <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                          <span>
                            {latestEstimate?.status === 'Pending Approval'
                              ? 'Estimate generation is locked while awaiting customer approval. You can submit a revised estimate only if the customer rejects this estimate and requests a re-estimate.'
                              : 'Estimate has been approved by the customer. Proceed with the repair work in the Parts & Labor Log tab.'}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                )}

                {/* Tab: Parts & Labor Repair Log */}
                {activeTab === 'repair' && (
                  <form onSubmit={handleSaveRepairLog} className="space-y-4">
                    {canMechanicWork &&
                      ['Checked In', 'Inspection', 'Awaiting Customer Approval'].includes(jc.status) && (
                        <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-300 flex items-center gap-2">
                          <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                          <span>
                            Repair notes, parts used, and labor logs unlock once the customer approves the estimate and work moves to <strong>In Progress</strong>.
                          </span>
                        </div>
                      )}

                    {canMechanicWork &&
                      ['Quality Check', 'Completed', 'Delivered', 'Cancelled'].includes(jc.status) && (
                        <div className="rounded-lg bg-slate-900 border border-slate-700 p-3 text-xs text-slate-300 flex items-center gap-2">
                          <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                          <span>
                            Repair log is locked because this job card has been submitted to Admin (Status: <strong>{jc.status}</strong>).
                          </span>
                        </div>
                      )}

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Repair Notes</label>
                      <textarea
                        rows={3}
                        disabled={!canEditRepairLog}
                        className="input-field text-xs"
                        value={repairNotes}
                        onChange={(e) => setRepairNotes(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold uppercase text-slate-400">Parts Used</h4>
                        {canEditRepairLog && (
                          <button
                            type="button"
                            onClick={() =>
                              setPartsUsed([
                                ...partsUsed,
                                {
                                  name: '',
                                  partNumber: '',
                                  quantity: 1,
                                  unitCost: 0,
                                  warrantyMonths: 6,
                                  isAuthorized: true,
                                  stockDeducted: false,
                                },
                              ])
                            }
                            className="btn-secondary text-xs"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Part
                          </button>
                        )}
                      </div>
                      {partsUsed.length === 0 && (
                        <p className="text-xs text-slate-500">No parts logged yet.</p>
                      )}
                      {partsUsed.map((part, idx) => (
                        <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">
                          <input
                            type="text"
                            disabled={!canEditRepairLog}
                            placeholder="Part name"
                            className="input-field text-xs sm:col-span-4"
                            value={part.name}
                            onChange={(e) => {
                              const next = [...partsUsed];
                              next[idx] = { ...part, name: e.target.value };
                              setPartsUsed(next);
                            }}
                          />
                          <input
                            type="text"
                            disabled={!canEditRepairLog}
                            placeholder="Part #"
                            className="input-field text-xs sm:col-span-2"
                            value={part.partNumber || ''}
                            onChange={(e) => {
                              const next = [...partsUsed];
                              next[idx] = { ...part, partNumber: e.target.value };
                              setPartsUsed(next);
                            }}
                          />
                          <input
                            type="number"
                            disabled={!canEditRepairLog}
                            step="any"
                            min={0.01}
                            placeholder="Qty"
                            className="input-field text-xs sm:col-span-2"
                            value={part.quantity}
                            onChange={(e) => {
                              const next = [...partsUsed];
                              next[idx] = { ...part, quantity: e.target.value };
                              setPartsUsed(next);
                            }}
                          />
                          <input
                            type="number"
                            disabled={!canEditRepairLog}
                            step="0.01"
                            min={0.01}
                            placeholder="Unit Cost"
                            className="input-field text-xs sm:col-span-2"
                            value={part.unitCost}
                            onChange={(e) => {
                              const next = [...partsUsed];
                              next[idx] = { ...part, unitCost: e.target.value };
                              setPartsUsed(next);
                            }}
                          />
                          <span className="text-[11px] sm:col-span-2 text-right">
                            {part.isAuthorized ? (
                              <span className="text-emerald-400">
                                {part.stockDeducted ? 'Deducted' : 'Authorized'}
                              </span>
                            ) : (
                              <span className="text-amber-400">Rejected / Unauth</span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold uppercase text-slate-400">Labor Performed</h4>
                        {canEditRepairLog && (
                          <button
                            type="button"
                            onClick={() =>
                              setLaborItems([
                                ...laborItems,
                                { description: '', hours: 1, cost: 0, isAuthorized: true },
                              ])
                            }
                            className="btn-secondary text-xs"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Labor
                          </button>
                        )}
                      </div>
                      {laborItems.length === 0 && (
                        <p className="text-xs text-slate-500">No labor items logged yet.</p>
                      )}
                      {laborItems.map((lab, idx) => (
                        <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">
                          <input
                            type="text"
                            disabled={!canEditRepairLog}
                            placeholder="Labor description"
                            className="input-field text-xs sm:col-span-6"
                            value={lab.description}
                            onChange={(e) => {
                              const next = [...laborItems];
                              next[idx] = { ...lab, description: e.target.value };
                              setLaborItems(next);
                            }}
                          />
                          <input
                            type="number"
                            disabled={!canEditRepairLog}
                            step="any"
                            min={0.01}
                            placeholder="Hours"
                            className="input-field text-xs sm:col-span-2"
                            value={lab.hours}
                            onChange={(e) => {
                              const next = [...laborItems];
                              next[idx] = { ...lab, hours: e.target.value };
                              setLaborItems(next);
                            }}
                          />
                          <input
                            type="number"
                            disabled={!canEditRepairLog}
                            step="0.01"
                            min={0.01}
                            placeholder="Cost INR"
                            className="input-field text-xs sm:col-span-2"
                            value={lab.cost}
                            onChange={(e) => {
                              const next = [...laborItems];
                              next[idx] = { ...lab, cost: e.target.value };
                              setLaborItems(next);
                            }}
                          />
                          <span className="text-[11px] sm:col-span-2 text-right">
                            {lab.isAuthorized ? (
                              <span className="text-emerald-400">Authorized</span>
                            ) : (
                              <span className="text-amber-400">Pending Auth</span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>

                    {canEditRepairLog && (
                      <button type="submit" className="btn-primary text-xs">
                        Save Repair Log
                      </button>
                    )}
                  </form>
                )}

                {/* Tab: Final Quality Check */}
                {activeTab === 'quality' && (
                  <div className="space-y-4">
                    {!jc.qualityCheck?.completed && !isAdmin ? (
                      <div className="p-6 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
                        {jc.status === 'Quality Check'
                          ? 'Awaiting Garage Admin to complete the final quality check before vehicle handover.'
                          : 'Final quality check will be performed by Garage Admin once repairs are finished.'}
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2">
                          {qcChecklist.map((qc, idx) => (
                            <label
                              key={idx}
                              className={`flex items-center justify-between p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-xs ${isAdmin && !jc.qualityCheck?.completed ? 'cursor-pointer' : ''
                                }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  disabled={!isAdmin || jc.qualityCheck?.completed}
                                  checked={qc.passed}
                                  onChange={(e) => {
                                    const next = [...qcChecklist];
                                    next[idx] = { ...qc, passed: e.target.checked };
                                    setQcChecklist(next);
                                  }}
                                  className="rounded border-slate-700 bg-slate-900 text-emerald-500"
                                />
                                <span className="text-slate-200">{qc.item}</span>
                              </div>
                              <span className={qc.passed ? 'text-emerald-400' : 'text-amber-400'}>
                                {qc.passed ? 'Passed' : 'Unchecked'}
                              </span>
                            </label>
                          ))}
                        </div>

                        <textarea
                          rows={2}
                          disabled={!isAdmin || jc.qualityCheck?.completed}
                          placeholder="Final quality inspection remarks..."
                          className="input-field text-xs"
                          value={qcNotes}
                          onChange={(e) => setQcNotes(e.target.value)}
                        />

                        {jc.qualityCheck?.completed ? (
                          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300">
                            Quality check passed on {formatDateTime(jc.qualityCheck.checkedAt)}
                          </div>
                        ) : jc.status === 'Quality Check' ? (
                          <button
                            type="button"
                            onClick={() => handleCompleteQualityCheck(true)}
                            className="btn-primary text-xs"
                          >
                            <CheckCircle2 className="w-4 h-4" /> Pass Quality Check & Mark Completed
                          </button>
                        ) : (
                          <p className="text-xs text-slate-400">
                            Final quality check becomes active once the Mechanic marks repairs complete.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}