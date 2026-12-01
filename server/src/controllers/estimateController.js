const Estimate = require('../models/Estimate');
const Inspection = require('../models/Inspection');
const JobCard = require('../models/JobCard');
const Booking = require('../models/Booking');
const Product = require('../models/Product');
const GarageSetting = require('../models/GarageSetting');
const { generateRef, roundCurrency } = require('../utils/codeGenerator');

async function listEstimates(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.customer = req.user._id;
    } else if (req.user.role === 'mechanic') {
      const assignedIds = await JobCard.distinct('_id', { assignedMechanic: req.user._id });
      filter.jobCard = { $in: assignedIds };
    }
    if (req.query.jobCardId) {
      filter.jobCard = req.query.jobCardId;
    }

    const estimates = await Estimate.find(filter)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model year')
      .populate('jobCard', 'jobNumber status')
      .populate('items.product', 'name sku price stockQty warrantyMonths')
      .sort({ createdAt: -1 });

    return res.json({ estimates });
  } catch (error) {
    next(error);
  }
}

async function createEstimate(req, res, next) {
  try {
    if (req.user.role !== 'mechanic') {
      return res.status(403).json({
        message: 'Only the assigned mechanic can create or revise estimates',
      });
    }

    const { jobCardId, items, discountAmount = 0, notes = '', isAdditionalWork = false } = req.body;
    const jobCard = await JobCard.findById(jobCardId);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    if (!jobCard.assignedMechanic || jobCard.assignedMechanic.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Mechanics can only create estimates for assigned jobs' });
    }

    if (['Completed', 'Delivered', 'Cancelled'].includes(jobCard.status)) {
      return res.status(400).json({ message: 'Cannot create estimates on a closed job card' });
    }

    const latestEstimate = await Estimate.findOne({ jobCard: jobCard._id }).sort({ version: -1, createdAt: -1 });
    if (latestEstimate) {
      if (latestEstimate.status === 'Pending Approval') {
        return res.status(400).json({
          message: 'An estimate is already awaiting customer approval. You cannot generate another unless the customer rejects it and requests a re-estimate.',
        });
      }
      if (latestEstimate.status === 'Approved') {
        return res.status(400).json({
          message: 'The customer has already approved the estimate. Proceed with the repair work.',
        });
      }
      if (latestEstimate.status === 'Rejected' && latestEstimate.rejectionAction !== 're_estimate') {
        return res.status(400).json({
          message: 'Customer rejected the estimate without requesting a re-estimate. No further estimate can be generated.',
        });
      }
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'At least one estimate item is required' });
    }

    const inspection = await Inspection.findOne({ jobCard: jobCard._id });
    if (!inspection || !inspection.isCompleted) {
      return res.status(400).json({
        message: 'Complete the Digital Inspection and select whether part replacement is needed before creating an estimate.',
      });
    }

    const partReplacementRequired = Boolean(inspection.partReplacementRequired);
    const settings = await GarageSetting.getSettings();
    const taxRate = settings.taxRate ?? 18;

    const computedItems = [];
    for (let idx = 0; idx < items.length; idx += 1) {
      const item = items[idx];
      const itemType = ['service', 'part', 'labor'].includes(item.itemType) ? item.itemType : 'service';
      const qty = Math.max(1, Number(item.quantity) || 1);
      const rawPartsCost = Math.max(0, Number(item.partsCost) || 0);
      const laborCost = Math.max(0, Number(item.laborCost) || 0);

      if (!partReplacementRequired && (itemType === 'part' || rawPartsCost > 0)) {
        return res.status(400).json({
          message: 'Inspection concluded no part replacement is needed. Include only service/labor cost.',
        });
      }

      if (itemType === 'part') {
        const productId = item.productId || item.product;
        const skuInput = item.sku ? String(item.sku).trim().toUpperCase() : '';

        let storeProduct = null;
        if (productId) {
          storeProduct = await Product.findOne({ _id: productId, isActive: true });
        } else if (skuInput) {
          storeProduct = await Product.findOne({ sku: skuInput, isActive: true });
        }

        if (!storeProduct) {
          return res.status(400).json({
            message: `Line item #${idx + 1}: Replacement parts must be selected from the Spare Parts Store catalog.`,
          });
        }

        if (Number(storeProduct.stockQty) < qty) {
          return res.status(400).json({
            message: `Insufficient store stock for "${storeProduct.name}" (available: ${storeProduct.stockQty}, requested: ${qty}).`,
          });
        }

        const unitPartPrice = roundCurrency(Number(storeProduct.price) || rawPartsCost);
        if (unitPartPrice <= 0) {
          return res.status(400).json({
            message: `Replacement part "${storeProduct.name}" must have a valid store price (> 0).`,
          });
        }

        const lineTotal = roundCurrency(qty * (unitPartPrice + laborCost));
        computedItems.push({
          product: storeProduct._id,
          sku: storeProduct.sku,
          warrantyMonths: Number(storeProduct.warrantyMonths) || 6,
          title: String(item.title || storeProduct.name).trim(),
          itemType: 'part',
          quantity: qty,
          partsCost: unitPartPrice,
          laborCost,
          lineTotal,
          approved: true,
        });
      } else {
        const title = String(item.title || '').trim();
        if (!title) {
          return res.status(400).json({ message: `Line item #${idx + 1} requires a description` });
        }

        if (laborCost <= 0) {
          return res.status(400).json({
            message: `Service/labor item "${title}" must include a service cost (> 0).`,
          });
        }

        const lineTotal = roundCurrency(qty * laborCost);
        computedItems.push({
          product: null,
          sku: '',
          warrantyMonths: 0,
          title,
          itemType,
          quantity: qty,
          partsCost: 0,
          laborCost,
          lineTotal,
          approved: true,
        });
      }
    }

    const hasPartLine = computedItems.some((i) => i.itemType === 'part' && i.partsCost > 0);
    const hasServiceLine = computedItems.some((i) => i.itemType !== 'part' && i.laborCost > 0);

    if (partReplacementRequired && (!hasPartLine || !hasServiceLine)) {
      return res.status(400).json({
        message: 'Inspection requires part replacement: include both replacement part(s) from the store and service cost.',
      });
    }

    const subtotal = roundCurrency(computedItems.reduce((sum, i) => sum + i.lineTotal, 0));
    const safeDiscount = roundCurrency(Math.min(subtotal, Math.max(0, Number(discountAmount) || 0)));
    const taxableAmount = roundCurrency(subtotal - safeDiscount);
    const taxAmount = roundCurrency((taxableAmount * taxRate) / 100);
    const grandTotal = roundCurrency(taxableAmount + taxAmount);

    const latestVersion = await Estimate.countDocuments({ jobCard: jobCard._id });

    const estimate = await Estimate.create({
      estimateNumber: generateRef('EST'),
      jobCard: jobCard._id,
      booking: jobCard.booking,
      customer: jobCard.customer,
      vehicle: jobCard.vehicle,
      version: latestVersion + 1,
      isAdditionalWork: Boolean(isAdditionalWork),
      items: computedItems,
      subtotal,
      discountAmount: safeDiscount,
      taxRate,
      taxAmount,
      grandTotal,
      status: 'Pending Approval',
      rejectionAction: null,
      notes: String(notes || '').trim(),
      createdBy: req.user._id,
    });

    if (['Checked In', 'Inspection', 'In Progress'].includes(jobCard.status)) {
      jobCard.status = 'Awaiting Customer Approval';
      jobCard.workflowTimestamps.approvalRequestedAt = new Date();
      await jobCard.save();
      await Booking.findByIdAndUpdate(jobCard.booking, { status: 'Awaiting Customer Approval' });
    }

    const populated = await Estimate.findById(estimate._id)
      .populate('customer', 'name email')
      .populate('vehicle', 'registrationNumber make model')
      .populate('items.product', 'name sku price stockQty warrantyMonths');

    return res.status(201).json({
      message: 'Estimate created and sent for customer approval',
      estimate: populated,
    });
  } catch (error) {
    next(error);
  }
}

async function decideEstimate(req, res, next) {
  try {
    if (req.user.role !== 'customer') {
      return res.status(403).json({ message: 'Only the customer can approve or reject estimates' });
    }

    const { decision, rejectionAction, customerDecisionNote, approvedItemIds } = req.body;
    if (!['Approved', 'Rejected'].includes(decision)) {
      return res.status(400).json({ message: 'Decision must be either Approved or Rejected' });
    }

    if (decision === 'Rejected' && !['re_estimate', 'cancel_booking'].includes(rejectionAction)) {
      return res.status(400).json({
        message: 'When rejecting an estimate, choose either to request another estimate or cancel the booking appointment.',
      });
    }

    const estimate = await Estimate.findById(req.params.id);
    if (!estimate) return res.status(404).json({ message: 'Estimate not found' });

    if (estimate.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only authorize your own estimates' });
    }

    if (estimate.status !== 'Pending Approval') {
      return res.status(400).json({ message: `Estimate is already "${estimate.status}"` });
    }

    const now = new Date();

    if (decision === 'Approved') {
      const acceptedSet = Array.isArray(approvedItemIds)
        ? new Set(approvedItemIds.map((id) => String(id)))
        : null;

      estimate.items.forEach((item) => {
        if (acceptedSet) {
          item.approved = acceptedSet.has(String(item._id));
        } else {
          item.approved = true;
        }
      });

      const activeItems = estimate.items.filter((i) => i.approved !== false);
      if (activeItems.length === 0) {
        return res.status(400).json({
          message: 'Select at least one item to approve, or use "Reject Estimate" to reject the entire estimate.',
        });
      }

      const subtotal = roundCurrency(activeItems.reduce((sum, i) => sum + i.lineTotal, 0));
      const safeDiscount = roundCurrency(Math.min(subtotal, Math.max(0, Number(estimate.discountAmount) || 0)));
      const taxableAmount = roundCurrency(subtotal - safeDiscount);
      const taxRate = estimate.taxRate ?? 18;
      const taxAmount = roundCurrency((taxableAmount * taxRate) / 100);
      const grandTotal = roundCurrency(taxableAmount + taxAmount);

      estimate.subtotal = subtotal;
      estimate.discountAmount = safeDiscount;
      estimate.taxAmount = taxAmount;
      estimate.grandTotal = grandTotal;
      estimate.rejectionAction = null;
    } else {
      estimate.items.forEach((item) => {
        item.approved = false;
      });
      estimate.rejectionAction = rejectionAction;
    }

    estimate.status = decision;
    estimate.customerDecisionNote = customerDecisionNote ? String(customerDecisionNote).trim() : '';
    estimate.decidedAt = now;
    await estimate.save();

    const jobCard = await JobCard.findById(estimate.jobCard);
    if (jobCard) {
      if (decision === 'Approved') {
        const syncedParts = [];
        const syncedLabor = [];

        estimate.items
          .filter((item) => item.approved !== false)
          .forEach((item) => {
            const qty = Math.max(1, Number(item.quantity) || 1);
            const partsCost = Number(item.partsCost) || 0;
            const laborCost = Number(item.laborCost) || 0;

            if (item.itemType === 'part' || partsCost > 0) {
              syncedParts.push({
                product: item.product || null,
                name: item.title,
                partNumber: item.sku || '',
                quantity: qty,
                unitCost: partsCost,
                totalCost: roundCurrency(qty * partsCost),
                warrantyMonths: Number(item.warrantyMonths) || 6,
                isAuthorized: true,
                stockDeducted: false,
              });
            }

            if (item.itemType === 'labor' || item.itemType === 'service' || laborCost > 0) {
              if (laborCost > 0) {
                syncedLabor.push({
                  description: item.title,
                  hours: 1,
                  cost: roundCurrency(qty * laborCost),
                  isAuthorized: true,
                });
              }
            }
          });

        if (estimate.isAdditionalWork) {
          jobCard.partsUsed = [...jobCard.partsUsed, ...syncedParts];
          jobCard.laborItems = [...jobCard.laborItems, ...syncedLabor];
        } else {
          jobCard.partsUsed = syncedParts;
          jobCard.laborItems = syncedLabor;
        }

        jobCard.workflowTimestamps.approvedAt = now;
        if (jobCard.status === 'Awaiting Customer Approval') {
          jobCard.status = 'In Progress';
          jobCard.workflowTimestamps.workStartedAt = now;
          await Booking.findByIdAndUpdate(jobCard.booking, { status: 'In Progress' });
        }
        await jobCard.save();
      } else if (rejectionAction === 'cancel_booking') {
        jobCard.status = 'Cancelled';
        jobCard.workflowTimestamps.cancelledAt = now;
        await jobCard.save();

        await Booking.findByIdAndUpdate(jobCard.booking, {
          status: 'Cancelled',
          cancellationReason:
            estimate.customerDecisionNote || 'Customer rejected estimate and cancelled booking appointment',
          cancelledAt: now,
        });
      } else {
        // rejectionAction === 're_estimate': return job card to Inspection so mechanic can submit a revised estimate
        if (jobCard.status === 'Awaiting Customer Approval') {
          jobCard.status = 'Inspection';
          await jobCard.save();
          await Booking.findByIdAndUpdate(jobCard.booking, { status: 'Inspection' });
        }
      }
    }

    const rejectedPartCount = estimate.items.filter(
      (i) => i.itemType === 'part' && i.approved === false
    ).length;

    const responseMsg =
      decision === 'Approved'
        ? rejectedPartCount > 0
          ? 'Estimate approved with part replacement declined — proceeding with normal service flow'
          : 'Estimate approved and repair work authorized'
        : rejectionAction === 'cancel_booking'
          ? 'Estimate rejected and booking appointment cancelled'
          : 'Estimate rejected — mechanic has been notified to prepare a revised estimate';

    return res.json({
      message: responseMsg,
      estimate,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listEstimates,
  createEstimate,
  decideEstimate,
};