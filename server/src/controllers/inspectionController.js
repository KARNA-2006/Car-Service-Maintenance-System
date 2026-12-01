const fs = require('fs');
const path = require('path');
const Inspection = require('../models/Inspection');
const JobCard = require('../models/JobCard');
const Booking = require('../models/Booking');
const { DEFAULT_CHECKLIST_COMPONENTS, INSPECTION_ITEM_STATUSES } = require('../models/Inspection');

function verifyInspectionWriteAccess(user, jobCard) {
  if (user.role !== 'mechanic') return false;
  return Boolean(
    jobCard.assignedMechanic && jobCard.assignedMechanic.toString() === user._id.toString()
  );
}

async function getInspectionByJobCard(req, res, next) {
  try {
    const jobCard = await JobCard.findById(req.params.jobCardId);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    if (req.user.role === 'customer' && jobCard.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (
      req.user.role === 'mechanic' &&
      (!jobCard.assignedMechanic || jobCard.assignedMechanic.toString() !== req.user._id.toString())
    ) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const inspection = await Inspection.findOne({ jobCard: jobCard._id }).populate('inspectedBy', 'name role');
    return res.json({ inspection });
  } catch (error) {
    next(error);
  }
}

async function upsertInspection(req, res, next) {
  try {
    const jobCard = await JobCard.findById(req.params.jobCardId);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    if (!verifyInspectionWriteAccess(req.user, jobCard)) {
      return res.status(403).json({ message: 'Only the assigned mechanic can update the inspection' });
    }

    if (!['Checked In', 'Inspection'].includes(jobCard.status)) {
      return res.status(400).json({
        message: `Inspection is locked while job card is ${jobCard.status}`,
      });
    }

    const { checklist, identifiedProblems, partReplacementRequired, overallSummary, isCompleted } = req.body;

    let inspection = await Inspection.findOne({ jobCard: jobCard._id });
    if (!inspection) {
      inspection = new Inspection({
        jobCard: jobCard._id,
        booking: jobCard.booking,
        vehicle: jobCard.vehicle,
        inspectedBy: req.user._id,
        checklist: DEFAULT_CHECKLIST_COMPONENTS.map((c) => ({
          component: c,
          status: 'Not Checked',
          notes: '',
        })),
      });
    }

    if (Array.isArray(checklist)) {
      inspection.checklist = checklist.map((item) => ({
        component: String(item.component || '').trim(),
        status: INSPECTION_ITEM_STATUSES.includes(item.status) ? item.status : 'Not Checked',
        notes: String(item.notes || '').trim(),
      }));
    }

    if (Array.isArray(identifiedProblems)) {
      inspection.identifiedProblems = identifiedProblems.map((p) => String(p).trim()).filter(Boolean);
    }

    if (partReplacementRequired !== undefined) {
      inspection.partReplacementRequired = Boolean(partReplacementRequired);
    }

    if (overallSummary !== undefined) {
      inspection.overallSummary = String(overallSummary).trim();
    }

    inspection.inspectedBy = req.user._id;
    if (isCompleted) {
      inspection.isCompleted = true;
      inspection.completedAt = new Date();
    }

    await inspection.save();

    if (jobCard.status === 'Checked In') {
      jobCard.status = 'Inspection';
      jobCard.workflowTimestamps.inspectionStartedAt = new Date();
      if (isCompleted) jobCard.workflowTimestamps.inspectionCompletedAt = new Date();
      await jobCard.save();
      await Booking.findByIdAndUpdate(jobCard.booking, { status: 'Inspection' });
    } else if (isCompleted && !jobCard.workflowTimestamps.inspectionCompletedAt) {
      jobCard.workflowTimestamps.inspectionCompletedAt = new Date();
      await jobCard.save();
    }

    const populated = await Inspection.findById(inspection._id).populate('inspectedBy', 'name role');
    return res.json({ message: 'Inspection saved', inspection: populated });
  } catch (error) {
    next(error);
  }
}

async function uploadInspectionImage(req, res, next) {
  try {
    const jobCard = await JobCard.findById(req.params.jobCardId);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    if (!verifyInspectionWriteAccess(req.user, jobCard)) {
      return res.status(403).json({ message: 'Only the assigned mechanic can upload inspection images' });
    }

    if (!['Checked In', 'Inspection'].includes(jobCard.status)) {
      return res.status(400).json({
        message: `Inspection photos are locked while job card is ${jobCard.status}`,
      });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'Image file is required' });
    }

    let inspection = await Inspection.findOne({ jobCard: jobCard._id });
    if (!inspection) {
      inspection = await Inspection.create({
        jobCard: jobCard._id,
        booking: jobCard.booking,
        vehicle: jobCard.vehicle,
        inspectedBy: req.user._id,
        checklist: DEFAULT_CHECKLIST_COMPONENTS.map((c) => ({
          component: c,
          status: 'Not Checked',
          notes: '',
        })),
      });
    }

    const url = `/uploads/inspections/${req.file.filename}`;
    inspection.images.push({
      url,
      caption: req.body.caption ? String(req.body.caption).trim() : '',
    });
    await inspection.save();

    const populated = await Inspection.findById(inspection._id).populate('inspectedBy', 'name role');

    return res.status(201).json({
      message: 'Inspection image uploaded',
      image: populated.images[populated.images.length - 1],
      inspection: populated,
    });
  } catch (error) {
    next(error);
  }
}

async function deleteInspectionImage(req, res, next) {
  try {
    const jobCard = await JobCard.findById(req.params.jobCardId);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    if (!verifyInspectionWriteAccess(req.user, jobCard)) {
      return res.status(403).json({ message: 'Only the assigned mechanic can remove inspection images' });
    }

    if (!['Checked In', 'Inspection'].includes(jobCard.status)) {
      return res.status(400).json({
        message: `Inspection photos are locked while job card is ${jobCard.status}`,
      });
    }

    const inspection = await Inspection.findOne({ jobCard: jobCard._id });
    if (!inspection) return res.status(404).json({ message: 'Inspection not found' });

    if (inspection.isCompleted) {
      return res.status(400).json({ message: 'Cannot remove photos after inspection is completed' });
    }

    const idx = Number(req.params.imageIndex);
    if (Number.isNaN(idx) || idx < 0 || idx >= inspection.images.length) {
      return res.status(400).json({ message: 'Invalid image index' });
    }

    const [removed] = inspection.images.splice(idx, 1);
    await inspection.save();

    if (removed?.url) {
      const filename = path.basename(removed.url);
      const filePath = path.join(__dirname, '../../uploads/inspections', filename);
      fs.promises.unlink(filePath).catch(() => { });
    }

    const populated = await Inspection.findById(inspection._id).populate('inspectedBy', 'name role');

    return res.json({
      message: 'Inspection photo removed',
      inspection: populated,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getInspectionByJobCard,
  upsertInspection,
  uploadInspectionImage,
  deleteInspectionImage,
};