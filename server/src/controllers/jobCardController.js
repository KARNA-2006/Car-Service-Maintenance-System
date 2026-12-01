const JobCard = require('../models/JobCard');
const Booking = require('../models/Booking');
const Inspection = require('../models/Inspection');
const Estimate = require('../models/Estimate');
const Invoice = require('../models/Invoice');
const Vehicle = require('../models/Vehicle');
const Product = require('../models/Product');
const MaintenanceRecord = require('../models/MaintenanceRecord');
const Reminder = require('../models/Reminder');
const GarageSetting = require('../models/GarageSetting');
const User = require('../models/User');
const { canTransitionStatus } = require('../utils/workflow');

function assertJobCardAccess(user, jobCard) {
  if (user.role === 'admin' || user.role === 'support') return true;
  if (user.role === 'customer') {
    const custId = jobCard.customer?._id || jobCard.customer;
    return custId.toString() === user._id.toString();
  }
  if (user.role === 'mechanic') {
    const mechId = jobCard.assignedMechanic?._id || jobCard.assignedMechanic;
    return mechId && mechId.toString() === user._id.toString();
  }
  return false;
}

async function deductAcceptedStorePartsOnDelivery(jobCard, req) {
  const decremented = [];

  try {
    for (const part of jobCard.partsUsed || []) {
      const productId = part.product;
      const qty = Math.max(0, Number(part.quantity) || 0);
      const isAccepted = part.isAuthorized !== false;

      if (!productId || qty <= 0 || !isAccepted || part.stockDeducted) {
        continue;
      }

      const updatedProd = await Product.findOneAndUpdate(
        { _id: productId, isActive: true, stockQty: { $gte: qty } },
        { $inc: { stockQty: -qty } },
        { new: true }
      );

      if (!updatedProd) {
        const existingProd = await Product.findById(productId);
        const label = existingProd?.name || part.name || String(productId);
        const avail = existingProd?.stockQty ?? 0;
        throw Object.assign(
          new Error(`Insufficient store stock for "${label}" (available: ${avail}, required: ${qty})`),
          { statusCode: 400 }
        );
      }

      part.stockDeducted = true;
      decremented.push({ productId: updatedProd._id, qty });
    }

    if (decremented.length > 0 && req?.app?.get('io')) {
      req.app.get('io').emit('store:updated', { type: 'product' });
    }
  } catch (err) {
    for (const d of decremented) {
      await Product.findByIdAndUpdate(d.productId, { $inc: { stockQty: d.qty } });
    }
    throw err;
  }
}

async function listJobCards(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'mechanic') {
      filter.assignedMechanic = req.user._id;
    } else if (req.user.role === 'customer') {
      filter.customer = req.user._id;
    }
    if (req.query.status) {
      filter.status = req.query.status;
    }

    const rawJobCards = await JobCard.find(filter)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model variant year fuelType odometerReading')
      .populate('assignedMechanic', 'name email specialization')
      .populate('booking', 'bookingNumber preferredDate timeSlot concernDescription status')
      .sort({ createdAt: -1 });

    // Exclude orphaned job cards if their vehicle or booking was manually removed from MongoDB
    const jobCards = rawJobCards.filter((jc) => jc.vehicle && jc.booking);

    return res.json({ jobCards });
  } catch (error) {
    next(error);
  }
}

async function getJobCardById(req, res, next) {
  try {
    const jobCard = await JobCard.findById(req.params.id)
      .populate('customer', 'name email phone address loyaltyPoints')
      .populate('vehicle')
      .populate('assignedMechanic', 'name email phone specialization')
      .populate('booking')
      .populate('qualityCheck.checkedBy', 'name role');

    if (!jobCard || !jobCard.vehicle || !jobCard.booking) {
      return res.status(404).json({ message: 'Job card not found' });
    }
    if (!assertJobCardAccess(req.user, jobCard)) {
      return res.status(403).json({ message: 'Access denied to this job card' });
    }

    const [inspection, estimates, invoice] = await Promise.all([
      Inspection.findOne({ jobCard: jobCard._id }).populate('inspectedBy', 'name role'),
      Estimate.find({ jobCard: jobCard._id }).sort({ version: -1 }),
      Invoice.findOne({ jobCard: jobCard._id }),
    ]);

    return res.json({
      jobCard,
      inspection,
      estimates,
      invoice,
    });
  } catch (error) {
    next(error);
  }
}

async function assignMechanic(req, res, next) {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only Admin can assign mechanics' });
    }

    const { mechanicId } = req.body;
    const jobCard = await JobCard.findById(req.params.id);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    const mechanic = await User.findOne({ _id: mechanicId, role: 'mechanic', isActive: true });
    if (!mechanic) {
      return res.status(400).json({ message: 'Invalid or inactive mechanic' });
    }

    jobCard.assignedMechanic = mechanic._id;
    await jobCard.save();

    await Booking.findByIdAndUpdate(jobCard.booking, { assignedMechanic: mechanic._id });

    const updated = await JobCard.findById(jobCard._id)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model year odometerReading')
      .populate('assignedMechanic', 'name email specialization');

    return res.json({ message: `Assigned to ${mechanic.name}`, jobCard: updated });
  } catch (error) {
    next(error);
  }
}

async function updateJobWork(req, res, next) {
  try {
    if (req.user.role !== 'mechanic') {
      return res.status(403).json({
        message: 'Only the assigned mechanic can log repair notes, parts used, and labor',
      });
    }

    const jobCard = await JobCard.findById(req.params.id);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    if (!jobCard.assignedMechanic || jobCard.assignedMechanic.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only update job cards assigned to you' });
    }

    if (jobCard.status !== 'In Progress') {
      const reason = ['Quality Check', 'Completed', 'Delivered', 'Cancelled'].includes(jobCard.status)
        ? `Repair log is locked because this job card has already been submitted (${jobCard.status}).`
        : 'Repair notes, parts, and labor can only be logged while the job card is In Progress.';
      return res.status(400).json({ message: reason });
    }

    const { repairNotes, partsUsed, laborItems } = req.body;

    if (repairNotes !== undefined) {
      jobCard.repairNotes = String(repairNotes);
    }

    if (Array.isArray(partsUsed)) {
      jobCard.partsUsed = partsUsed.map((part) => {
        const qty = Math.max(0.01, Number(part.quantity) || 1);
        const unitCost = Math.max(0, Number(part.unitCost) || 0);
        return {
          product: part.product || part.productId || null,
          name: String(part.name || '').trim(),
          partNumber: String(part.partNumber || '').trim(),
          quantity: qty,
          unitCost,
          totalCost: Math.round(qty * unitCost * 100) / 100,
          warrantyMonths: Number(part.warrantyMonths) >= 0 ? Number(part.warrantyMonths) : 6,
          isAuthorized: Boolean(part.isAuthorized),
          stockDeducted: Boolean(part.stockDeducted),
        };
      });
    }

    if (Array.isArray(laborItems)) {
      jobCard.laborItems = laborItems.map((labor) => ({
        description: String(labor.description || '').trim(),
        hours: Math.max(0.01, Number(labor.hours) || 1),
        cost: Math.max(0, Number(labor.cost) || 0),
        isAuthorized: Boolean(labor.isAuthorized),
      }));
    }

    await jobCard.save();
    return res.json({ message: 'Repair notes and work log updated', jobCard });
  } catch (error) {
    next(error);
  }
}

async function completeQualityCheck(req, res, next) {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only Admin can perform the final quality check' });
    }

    const jobCard = await JobCard.findById(req.params.id);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    if (jobCard.status !== 'Quality Check') {
      return res.status(400).json({
        message: 'Final quality check can only be completed when status is "Quality Check"',
      });
    }

    const { checklist, notes, markCompleted } = req.body;
    const defaultChecks = [
      { item: 'Completed work matches authorized estimate items', passed: true, note: '' },
      { item: 'Road test / functional inspection passed', passed: true, note: '' },
      { item: 'Fluid levels & safety fasteners verified', passed: true, note: '' },
      { item: 'Vehicle interior & exterior clean for handover', passed: true, note: '' },
    ];

    const finalChecklist =
      Array.isArray(checklist) && checklist.length > 0
        ? checklist.map((c) => ({
          item: String(c.item || '').trim(),
          passed: Boolean(c.passed),
          note: String(c.note || '').trim(),
        }))
        : defaultChecks;

    const allPassed = finalChecklist.every((c) => c.passed);
    if (!allPassed) {
      return res.status(400).json({
        message: 'All final quality check items must pass before completing the service',
      });
    }

    jobCard.qualityCheck = {
      completed: true,
      checkedBy: req.user._id,
      checkedAt: new Date(),
      checklist: finalChecklist,
      notes: notes ? String(notes).trim() : '',
    };

    if (markCompleted) {
      jobCard.status = 'Completed';
      jobCard.workflowTimestamps.completedAt = new Date();
      await Booking.findByIdAndUpdate(jobCard.booking, {
        status: 'Completed',
        completedAt: jobCard.workflowTimestamps.completedAt,
      });
    }

    await jobCard.save();
    return res.json({
      message: markCompleted ? 'Quality check passed and job marked Completed' : 'Quality check recorded',
      jobCard,
    });
  } catch (error) {
    next(error);
  }
}

async function createMaintenancePassportEntry(jobCard, actorId) {
  const existing = await MaintenanceRecord.findOne({ jobCard: jobCard._id });
  if (existing) return existing;

  const settings = await GarageSetting.getSettings();
  const invoice = await Invoice.findOne({ jobCard: jobCard._id });
  const approvedEstimate = await Estimate.findOne({ jobCard: jobCard._id, status: 'Approved' }).sort({
    version: -1,
  });

  const servicesPerformed = jobCard.requestedServices.map((s) => s.name);
  const authorizedParts = jobCard.partsUsed
    .filter((p) => p.isAuthorized)
    .map((p) => ({
      name: p.name,
      quantity: p.quantity,
      warrantyMonths: p.warrantyMonths,
      cost: p.totalCost,
    }));

  const totalCost = invoice ? invoice.grandTotal : approvedEstimate ? approvedEstimate.grandTotal : 0;

  const record = await MaintenanceRecord.create({
    vehicle: jobCard.vehicle,
    customer: jobCard.customer,
    booking: jobCard.booking,
    jobCard: jobCard._id,
    invoice: invoice ? invoice._id : null,
    serviceDate: new Date(),
    odometerReading: jobCard.odometerReading,
    serviceType: servicesPerformed.join(', ') || 'General Service',
    servicesPerformed,
    partsReplaced: authorizedParts,
    repairNotes: jobCard.repairNotes || 'Service completed and quality verified.',
    totalCost,
    garageName: settings.garageName,
    recordedBy: actorId,
  });

  await Vehicle.findByIdAndUpdate(jobCard.vehicle, {
    lastServiceDate: record.serviceDate,
    lastServiceOdometer: jobCard.odometerReading,
    odometerReading: jobCard.odometerReading,
  });

  await Reminder.updateMany(
    { vehicle: jobCard.vehicle, status: { $in: ['Pending', 'Sent'] } },
    { status: 'Completed' }
  );

  return record;
}

async function transitionJobStatus(req, res, next) {
  try {
    const { nextStatus } = req.body;
    const jobCard = await JobCard.findById(req.params.id);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    if (req.user.role === 'mechanic') {
      if (!jobCard.assignedMechanic || jobCard.assignedMechanic.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'You can only update your assigned jobs' });
      }
    }

    const check = canTransitionStatus(jobCard.status, nextStatus, req.user.role);
    if (!check.allowed) {
      return res.status(400).json({ message: check.reason });
    }

    if (nextStatus === 'In Progress') {
      const hasApprovedEstimate = await Estimate.exists({
        jobCard: jobCard._id,
        status: 'Approved',
      });
      if (!hasApprovedEstimate) {
        return res.status(400).json({
          message: 'Customer authorization on an estimate is required before moving to In Progress',
        });
      }
    }

    if (nextStatus === 'Completed' && !jobCard.qualityCheck?.completed) {
      return res.status(400).json({
        message: 'Final quality check must be completed before marking the job Completed',
      });
    }

    if (nextStatus === 'Delivered') {
      const invoice = await Invoice.findOne({ jobCard: jobCard._id });
      if (!invoice) {
        return res.status(400).json({
          message: 'Generate an invoice and complete payment before marking the vehicle Delivered',
        });
      }
      if (invoice.paymentStatus !== 'Paid') {
        return res.status(400).json({
          message: `Cannot mark vehicle Delivered while invoice payment status is "${invoice.paymentStatus}"`,
        });
      }
    }

    const now = new Date();

    if (nextStatus === 'Delivered' && jobCard.status !== 'Delivered') {
      await deductAcceptedStorePartsOnDelivery(jobCard, req);
    }

    jobCard.status = nextStatus;

    if (nextStatus === 'Inspection') jobCard.workflowTimestamps.inspectionStartedAt = now;
    if (nextStatus === 'Awaiting Customer Approval') jobCard.workflowTimestamps.approvalRequestedAt = now;
    if (nextStatus === 'In Progress') jobCard.workflowTimestamps.workStartedAt = now;
    if (nextStatus === 'Quality Check') jobCard.workflowTimestamps.qualityCheckAt = now;
    if (nextStatus === 'Completed') jobCard.workflowTimestamps.completedAt = now;
    if (nextStatus === 'Delivered') jobCard.workflowTimestamps.deliveredAt = now;

    await jobCard.save();

    const bookingUpdate = { status: nextStatus };
    if (nextStatus === 'Completed') bookingUpdate.completedAt = now;
    if (nextStatus === 'Delivered') bookingUpdate.deliveredAt = now;
    await Booking.findByIdAndUpdate(jobCard.booking, bookingUpdate);

    if (nextStatus === 'Completed' || nextStatus === 'Delivered') {
      await createMaintenancePassportEntry(jobCard, req.user._id);
    }

    return res.json({
      message: `Job status updated to ${nextStatus}`,
      jobCard,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listJobCards,
  getJobCardById,
  assignMechanic,
  updateJobWork,
  completeQualityCheck,
  transitionJobStatus,
  createMaintenancePassportEntry,
};