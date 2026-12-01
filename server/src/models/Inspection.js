const mongoose = require('mongoose');

const INSPECTION_ITEM_STATUSES = ['Good', 'Needs Attention', 'Critical', 'Not Checked'];

const DEFAULT_CHECKLIST_COMPONENTS = [
  'Engine Oil & Filter',
  'Brakes & Brake Pads',
  'Battery & Charging System',
  'Tires & Wheel Alignment',
  'Suspension & Steering',
  'Coolant & Radiator',
  'Lights & Electricals',
  'AC & Cabin Air Filter',
  'Transmission & Clutch',
  'Wipers & Washer Fluid',
];

const inspectionSchema = new mongoose.Schema(
  {
    jobCard: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobCard',
      required: true,
      unique: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
    },
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
    },
    inspectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    checklist: [
      {
        component: { type: String, required: true, trim: true },
        status: {
          type: String,
          enum: INSPECTION_ITEM_STATUSES,
          default: 'Not Checked',
        },
        notes: { type: String, trim: true, default: '' },
      },
    ],
    identifiedProblems: [{ type: String, trim: true }],
    partReplacementRequired: {
      type: Boolean,
      default: false,
    },
    overallSummary: {
      type: String,
      trim: true,
      default: '',
    },
    images: [
      {
        url: { type: String, required: true },
        caption: { type: String, default: '' },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    isCompleted: {
      type: Boolean,
      default: false,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Inspection', inspectionSchema);
module.exports.INSPECTION_ITEM_STATUSES = INSPECTION_ITEM_STATUSES;
module.exports.DEFAULT_CHECKLIST_COMPONENTS = DEFAULT_CHECKLIST_COMPONENTS;