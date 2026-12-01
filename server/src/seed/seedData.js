const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const GarageSetting = require('../models/GarageSetting');
const Service = require('../models/Service');
const Vehicle = require('../models/Vehicle');
const Booking = require('../models/Booking');
const JobCard = require('../models/JobCard');
const Inspection = require('../models/Inspection');
const Estimate = require('../models/Estimate');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const MaintenanceRecord = require('../models/MaintenanceRecord');
const RewardTransaction = require('../models/RewardTransaction');
const Offer = require('../models/Offer');
const Reminder = require('../models/Reminder');
const SupportTicket = require('../models/SupportTicket');
const ChatMessage = require('../models/ChatMessage');
const Feedback = require('../models/Feedback');

async function seed() {
  await connectDB();

  console.log('Clearing existing database collections...');
  await Promise.all([
    User.deleteMany({}),
    GarageSetting.deleteMany({}),
    Service.deleteMany({}),
    Vehicle.deleteMany({}),
    Booking.deleteMany({}),
    JobCard.deleteMany({}),
    Inspection.deleteMany({}),
    Estimate.deleteMany({}),
    Invoice.deleteMany({}),
    Payment.deleteMany({}),
    MaintenanceRecord.deleteMany({}),
    RewardTransaction.deleteMany({}),
    Offer.deleteMany({}),
    Reminder.deleteMany({}),
    SupportTicket.deleteMany({}),
    ChatMessage.deleteMany({}),
    Feedback.deleteMany({}),
  ]);

  await GarageSetting.create({
    key: 'default',
    garageName: 'ApexAuto Service Centre',
    address: '42 Industrial Estate, Sector 18, Gurugram, HR 122015',
    phone: '+91 98110 45678',
    email: 'care@apexauto.local',
    gstin: '06AABCA1234F1Z5',
    taxRate: 18,
    pointsPerHundred: 2,
    pointValueInRupees: 1,
    maxRedeemPercentage: 30,
    defaultServiceIntervalDays: 180,
    defaultServiceIntervalKm: 10000,
    timeSlots: ['09:00 AM', '11:00 AM', '02:00 PM', '04:00 PM'],
    maxBookingsPerSlot: 3,
  });

  const [admin, mech1, mech2, cust1, cust2, support] = await User.create([
    {
      name: 'Vikram Singh',
      email: 'admin@apexauto.local',
      password: 'Admin@123',
      phone: '+91 98110 00001',
      address: 'ApexAuto HQ, Gurugram',
      role: 'admin',
      isVerified: true,
    },
    {
      name: 'Rohan Verma',
      email: 'mechanic@apexauto.local',
      password: 'Mechanic@123',
      phone: '+91 98110 00002',
      role: 'mechanic',
      specialization: 'Engine, Transmission & Brakes',
      isVerified: true,
    },
    {
      name: 'Priya Nair',
      email: 'priya.mech@apexauto.local',
      password: 'Mechanic@123',
      phone: '+91 98110 00003',
      role: 'mechanic',
      specialization: 'AC, Electricals & Diagnostics',
      isVerified: true,
    },
    {
      name: 'Aarav Sharma',
      email: 'customer@apexauto.local',
      password: 'Customer@123',
      phone: '+91 98110 11111',
      address: 'B-204, DLF Phase 4, Gurugram',
      role: 'customer',
      isVerified: true,
      loyaltyPoints: 180,
      marketingOptOut: false,
    },
    {
      name: 'Neha Patel',
      email: 'neha.cust@apexauto.local',
      password: 'Customer@123',
      phone: '+91 98110 22222',
      address: '14 Palm Grove, South City, Gurugram',
      role: 'customer',
      isVerified: true,
      loyaltyPoints: 90,
      marketingOptOut: true,
    },
    {
      name: 'Kabir Mehta',
      email: 'support@apexauto.local',
      password: 'Support@123',
      phone: '+91 98110 00004',
      role: 'support',
      isVerified: true,
    },
  ]);

  const services = await Service.create([
    {
      name: 'Comprehensive Periodic Service',
      category: 'Periodic Maintenance',
      description: 'Synthetic engine oil & filter change, air/cabin filter check, fluid top-up, and 40-point inspection.',
      estimatedDurationMinutes: 120,
      price: 3499,
    },
    {
      name: 'Brake Pad & Rotor Overhaul',
      category: 'Brakes & Suspension',
      description: 'Front and rear brake pad inspection/replacement, caliper cleaning, and brake fluid bleed.',
      estimatedDurationMinutes: 90,
      price: 2299,
    },
    {
      name: 'AC Gas Refill & Cooling Check',
      category: 'AC & Electrical',
      description: 'AC refrigerant recovery & recharge, compressor pressure test, and condenser coil cleaning.',
      estimatedDurationMinutes: 75,
      price: 1899,
    },
    {
      name: '3D Wheel Alignment & Balancing',
      category: 'Tires & Alignment',
      description: 'Laser 4-wheel alignment, computerized balancing, and tire rotation for even tread wear.',
      estimatedDurationMinutes: 60,
      price: 1299,
    },
    {
      name: 'OBD-II Engine Diagnostics',
      category: 'Diagnostics',
      description: 'Full ECU fault code scan, sensor telemetry verification, and battery load test.',
      estimatedDurationMinutes: 45,
      price: 899,
    },
    {
      name: 'Clutch & Transmission Service',
      category: 'Engine & Transmission',
      description: 'Transmission fluid replacement, clutch hydraulic inspection, and gear linkage tuning.',
      estimatedDurationMinutes: 180,
      price: 4499,
    },
    {
      name: 'Interior Deep Detailing & Wash',
      category: 'Detailing & Body',
      description: 'Foam exterior wash, upholstery steam sanitization, and dashboard UV protection.',
      estimatedDurationMinutes: 90,
      price: 1499,
    },
  ]);

  const now = new Date();
  const daysAgo = (n) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);
  const daysFromNow = (n) => new Date(now.getTime() + n * 24 * 60 * 60 * 1000);

  const [creta, swift, nexon] = await Vehicle.create([
    {
      owner: cust1._id,
      registrationNumber: 'DL01AB4521',
      make: 'Hyundai',
      model: 'Creta',
      variant: 'SX(O) Diesel',
      year: 2022,
      fuelType: 'Diesel',
      odometerReading: 34800,
      vin: 'MALC381RLNM109234',
      color: 'Phantom Black',
      lastServiceDate: daysAgo(45),
      lastServiceOdometer: 34200,
      nextServiceIntervalDays: 180,
      nextServiceIntervalKm: 10000,
    },
    {
      owner: cust1._id,
      registrationNumber: 'MH12CD8890',
      make: 'Maruti Suzuki',
      model: 'Swift',
      variant: 'ZXI+ AMT',
      year: 2020,
      fuelType: 'Petrol',
      odometerReading: 49600,
      vin: 'MA3EJKD1S00812345',
      color: 'Metallic Magma Grey',
      lastServiceDate: daysAgo(175),
      lastServiceOdometer: 40100,
      nextServiceIntervalDays: 180,
      nextServiceIntervalKm: 10000,
    },
    {
      owner: cust2._id,
      registrationNumber: 'GJ05EF3312',
      make: 'Tata',
      model: 'Nexon',
      variant: 'XZ+ Petrol',
      year: 2023,
      fuelType: 'Petrol',
      odometerReading: 18200,
      vin: 'MAT627123PN004411',
      color: 'Daytona Grey',
      lastServiceDate: daysAgo(60),
      lastServiceOdometer: 15000,
      nextServiceIntervalDays: 180,
      nextServiceIntervalKm: 10000,
    },
  ]);

  // 1. Delivered & Paid Historical Visit (Creta - 45 days ago)
  const bkDelivered = await Booking.create({
    bookingNumber: 'BK-2026-1001',
    customer: cust1._id,
    vehicle: creta._id,
    services: [
      {
        service: services[0]._id,
        name: services[0].name,
        price: services[0].price,
        estimatedDurationMinutes: services[0].estimatedDurationMinutes,
      },
      {
        service: services[3]._id,
        name: services[3].name,
        price: services[3].price,
        estimatedDurationMinutes: services[3].estimatedDurationMinutes,
      },
    ],
    preferredDate: daysAgo(45),
    timeSlot: '09:00 AM',
    concernDescription: 'Routine 34,000 km periodic service and slight steering pull to the left.',
    status: 'Delivered',
    assignedMechanic: mech1._id,
    checkedInAt: daysAgo(45),
    completedAt: daysAgo(45),
    deliveredAt: daysAgo(45),
  });

  const jcDelivered = await JobCard.create({
    jobNumber: 'JC-2026-1001',
    booking: bkDelivered._id,
    customer: cust1._id,
    vehicle: creta._id,
    odometerReading: 34200,
    requestedServices: [
      { service: services[0]._id, name: services[0].name, price: services[0].price },
      { service: services[3]._id, name: services[3].name, price: services[3].price },
    ],
    assignedMechanic: mech1._id,
    status: 'Delivered',
    repairNotes: 'Replaced synthetic 5W-30 oil, OEM oil filter, and corrected front camber alignment.',
    partsUsed: [
      {
        name: 'Hyundai OEM Oil Filter',
        partNumber: '26320-2A500',
        quantity: 1,
        unitCost: 650,
        totalCost: 650,
        warrantyMonths: 6,
        isAuthorized: true,
      },
      {
        name: 'Shell Helix Ultra 5W-30 (5L)',
        partNumber: 'SHU-5W30-5L',
        quantity: 1,
        unitCost: 2600,
        totalCost: 2600,
        warrantyMonths: 6,
        isAuthorized: true,
      },
    ],
    laborItems: [
      { description: 'Periodic Service & 40-Point Check', hours: 1.5, cost: 1200, isAuthorized: true },
      { description: '3D Wheel Alignment & Balancing', hours: 1, cost: 1299, isAuthorized: true },
    ],
    qualityCheck: {
      completed: true,
      checkedBy: admin._id,
      checkedAt: daysAgo(45),
      checklist: [
        { item: 'Completed work matches authorized estimate items', passed: true, note: '' },
        { item: 'Road test / functional inspection passed', passed: true, note: 'Tracking straight' },
        { item: 'Fluid levels & safety fasteners verified', passed: true, note: '' },
        { item: 'Vehicle interior & exterior clean for handover', passed: true, note: '' },
      ],
      notes: 'Ready for customer delivery.',
    },
    workflowTimestamps: {
      checkedInAt: daysAgo(45),
      inspectionStartedAt: daysAgo(45),
      inspectionCompletedAt: daysAgo(45),
      approvalRequestedAt: daysAgo(45),
      approvedAt: daysAgo(45),
      workStartedAt: daysAgo(45),
      qualityCheckAt: daysAgo(45),
      completedAt: daysAgo(45),
      deliveredAt: daysAgo(45),
    },
  });

  await Inspection.create({
    jobCard: jcDelivered._id,
    booking: bkDelivered._id,
    vehicle: creta._id,
    inspectedBy: mech1._id,
    checklist: [
      { component: 'Engine Oil & Filter', status: 'Needs Attention', notes: 'Oil dark, due for change' },
      { component: 'Brakes & Brake Pads', status: 'Good', notes: '7mm pad life remaining' },
      { component: 'Battery & Charging System', status: 'Good', notes: '12.6V resting, 14.1V alternator' },
      { component: 'Tires & Wheel Alignment', status: 'Needs Attention', notes: 'Toe-out on front left' },
      { component: 'Suspension & Steering', status: 'Good', notes: 'No leaks or play' },
    ],
    identifiedProblems: ['Periodic oil change due', 'Front left wheel alignment out of spec'],
    overallSummary: 'Vehicle in healthy mechanical condition overall.',
    isCompleted: true,
    completedAt: daysAgo(45),
  });

  const estDelivered = await Estimate.create({
    estimateNumber: 'EST-2026-1001',
    jobCard: jcDelivered._id,
    booking: bkDelivered._id,
    customer: cust1._id,
    vehicle: creta._id,
    version: 1,
    items: [
      { title: 'Comprehensive Periodic Service', itemType: 'service', quantity: 1, partsCost: 2299, laborCost: 1200, lineTotal: 3499, approved: true },
      { title: '3D Wheel Alignment & Balancing', itemType: 'service', quantity: 1, partsCost: 0, laborCost: 1299, lineTotal: 1299, approved: true },
      { title: 'Shell Helix Ultra Upgrade', itemType: 'part', quantity: 1, partsCost: 1200, laborCost: 0, lineTotal: 1200, approved: true },
    ],
    subtotal: 5998,
    discountAmount: 0,
    taxRate: 18,
    taxAmount: 1079.64,
    grandTotal: 7077.64,
    status: 'Approved',
    customerDecisionNote: 'Approved for full synthetic oil upgrade.',
    decidedAt: daysAgo(45),
    createdBy: admin._id,
  });

  const invDelivered = await Invoice.create({
    invoiceNumber: 'INV-2026-1001',
    booking: bkDelivered._id,
    jobCard: jcDelivered._id,
    customer: cust1._id,
    vehicle: creta._id,
    estimate: estDelivered._id,
    items: estDelivered.items,
    subtotal: 5998,
    discountTotal: 0,
    taxRate: 18,
    taxAmount: 1079.64,
    grandTotal: 7077.64,
    amountPaid: 7077.64,
    balanceDue: 0,
    paymentStatus: 'Paid',
    issueDate: daysAgo(45),
    issuedBy: admin._id,
    loyaltyPointsAwarded: 141,
  });

  await Payment.create({
    invoice: invDelivered._id,
    customer: cust1._id,
    amount: 7077.64,
    method: 'UPI',
    status: 'Paid',
    upiReference: 'UPI411298451234',
    notes: 'Paid at garage reception via GPay UPI',
    recordedBy: admin._id,
    paidAt: daysAgo(45),
  });

  await MaintenanceRecord.create({
    vehicle: creta._id,
    customer: cust1._id,
    booking: bkDelivered._id,
    jobCard: jcDelivered._id,
    invoice: invDelivered._id,
    serviceDate: daysAgo(45),
    odometerReading: 34200,
    serviceType: 'Comprehensive Periodic Service, 3D Wheel Alignment & Balancing',
    servicesPerformed: ['Comprehensive Periodic Service', '3D Wheel Alignment & Balancing'],
    partsReplaced: [
      { name: 'Hyundai OEM Oil Filter', quantity: 1, warrantyMonths: 6, cost: 650 },
      { name: 'Shell Helix Ultra 5W-30 (5L)', quantity: 1, warrantyMonths: 6, cost: 2600 },
    ],
    repairNotes: 'Replaced synthetic 5W-30 oil, OEM oil filter, and corrected front camber alignment.',
    totalCost: 7077.64,
    recordedBy: admin._id,
  });

  await RewardTransaction.create([
    {
      customer: cust1._id,
      type: 'adjusted',
      points: 39,
      balanceAfter: 39,
      description: 'Welcome loyalty bonus',
      createdBy: admin._id,
    },
    {
      customer: cust1._id,
      invoice: invDelivered._id,
      type: 'earned',
      points: 141,
      balanceAfter: 180,
      description: 'Earned from paid Invoice INV-2026-1001',
      createdBy: admin._id,
    },
  ]);

  await Feedback.create({
    booking: bkDelivered._id,
    jobCard: jcDelivered._id,
    customer: cust1._id,
    vehicle: creta._id,
    rating: 5,
    serviceQuality: 'Excellent',
    review: 'Transparent inspection report and the steering alignment issue was resolved in one visit.',
  });

  // 2. Active Booking Awaiting Customer Approval (Swift)
  const bkApproval = await Booking.create({
    bookingNumber: 'BK-2026-1002',
    customer: cust1._id,
    vehicle: swift._id,
    services: [
      {
        service: services[1]._id,
        name: services[1].name,
        price: services[1].price,
        estimatedDurationMinutes: services[1].estimatedDurationMinutes,
      },
      {
        service: services[0]._id,
        name: services[0].name,
        price: services[0].price,
        estimatedDurationMinutes: services[0].estimatedDurationMinutes,
      },
    ],
    preferredDate: now,
    timeSlot: '11:00 AM',
    concernDescription: 'Squealing noise from front brakes when braking at low speed.',
    status: 'Awaiting Customer Approval',
    assignedMechanic: mech1._id,
    checkedInAt: daysAgo(1),
  });

  const jcApproval = await JobCard.create({
    jobNumber: 'JC-2026-1002',
    booking: bkApproval._id,
    customer: cust1._id,
    vehicle: swift._id,
    odometerReading: 49600,
    requestedServices: [
      { service: services[1]._id, name: services[1].name, price: services[1].price },
      { service: services[0]._id, name: services[0].name, price: services[0].price },
    ],
    assignedMechanic: mech1._id,
    status: 'Awaiting Customer Approval',
    repairNotes: 'Front brake pads worn below 2mm limit; brake rotors show mild scoring and need skimming.',
    partsUsed: [
      {
        name: 'Maruti OEM Front Brake Pad Set',
        partNumber: '55810M75J00',
        quantity: 1,
        unitCost: 1650,
        totalCost: 1650,
        warrantyMonths: 12,
        isAuthorized: false,
      },
    ],
    laborItems: [
      { description: 'Front Brake Pad Replacement & Rotor Skimming', hours: 1.5, cost: 1100, isAuthorized: false },
    ],
    workflowTimestamps: {
      checkedInAt: daysAgo(1),
      inspectionStartedAt: daysAgo(1),
      inspectionCompletedAt: daysAgo(1),
      approvalRequestedAt: now,
    },
  });

  await Inspection.create({
    jobCard: jcApproval._id,
    booking: bkApproval._id,
    vehicle: swift._id,
    inspectedBy: mech1._id,
    checklist: [
      { component: 'Engine Oil & Filter', status: 'Needs Attention', notes: 'Due at 50,000 km' },
      { component: 'Brakes & Brake Pads', status: 'Critical', notes: 'Front pads worn to 1.8mm; immediate replacement advised' },
      { component: 'Battery & Charging System', status: 'Good', notes: 'Healthy cranking voltage' },
      { component: 'Tires & Wheel Alignment', status: 'Good', notes: '4.5mm tread depth' },
      { component: 'Wipers & Washer Fluid', status: 'Needs Attention', notes: 'Left wiper blade streaking' },
    ],
    identifiedProblems: [
      'Front brake pads critically worn (1.8mm)',
      '50k km periodic oil service approaching',
    ],
    overallSummary: 'Recommend immediate front brake pad replacement alongside periodic maintenance.',
    isCompleted: true,
    completedAt: daysAgo(1),
  });

  await Estimate.create({
    estimateNumber: 'EST-2026-1002',
    jobCard: jcApproval._id,
    booking: bkApproval._id,
    customer: cust1._id,
    vehicle: swift._id,
    version: 1,
    items: [
      { title: 'Comprehensive Periodic Service', itemType: 'service', quantity: 1, partsCost: 2299, laborCost: 1200, lineTotal: 3499, approved: true },
      { title: 'Maruti OEM Front Brake Pad Set', itemType: 'part', quantity: 1, partsCost: 1650, laborCost: 0, lineTotal: 1650, approved: true },
      { title: 'Brake Overhaul & Rotor Skimming Labor', itemType: 'labor', quantity: 1, partsCost: 0, laborCost: 1100, lineTotal: 1100, approved: true },
    ],
    subtotal: 6249,
    discountAmount: 0,
    taxRate: 18,
    taxAmount: 1124.82,
    grandTotal: 7373.82,
    status: 'Pending Approval',
    notes: 'Includes OEM front brake pads and 50,000 km periodic service.',
    createdBy: admin._id,
  });

  // 3. In Progress Booking (Nexon - Neha Patel)
  const bkProgress = await Booking.create({
    bookingNumber: 'BK-2026-1003',
    customer: cust2._id,
    vehicle: nexon._id,
    services: [
      {
        service: services[2]._id,
        name: services[2].name,
        price: services[2].price,
        estimatedDurationMinutes: services[2].estimatedDurationMinutes,
      },
      {
        service: services[4]._id,
        name: services[4].name,
        price: services[4].price,
        estimatedDurationMinutes: services[4].estimatedDurationMinutes,
      },
    ],
    preferredDate: now,
    timeSlot: '02:00 PM',
    concernDescription: 'AC cooling drops during afternoon traffic.',
    status: 'In Progress',
    assignedMechanic: mech2._id,
    checkedInAt: now,
  });

  const jcProgress = await JobCard.create({
    jobNumber: 'JC-2026-1003',
    booking: bkProgress._id,
    customer: cust2._id,
    vehicle: nexon._id,
    odometerReading: 18200,
    requestedServices: [
      { service: services[2]._id, name: services[2].name, price: services[2].price },
      { service: services[4]._id, name: services[4].name, price: services[4].price },
    ],
    assignedMechanic: mech2._id,
    status: 'In Progress',
    repairNotes: 'Flushing AC condenser and refilling R134a refrigerant.',
    partsUsed: [
      {
        name: 'Cabin Air Filter (Activated Carbon)',
        partNumber: 'TT-CAF-901',
        quantity: 1,
        unitCost: 550,
        totalCost: 550,
        warrantyMonths: 3,
        isAuthorized: true,
      },
    ],
    laborItems: [{ description: 'AC Recharge & Diagnostics', hours: 1.5, cost: 1899, isAuthorized: true }],
    workflowTimestamps: {
      checkedInAt: now,
      inspectionStartedAt: now,
      inspectionCompletedAt: now,
      approvalRequestedAt: now,
      approvedAt: now,
      workStartedAt: now,
    },
  });

  await Inspection.create({
    jobCard: jcProgress._id,
    booking: bkProgress._id,
    vehicle: nexon._id,
    inspectedBy: mech2._id,
    checklist: [
      { component: 'AC & Cabin Air Filter', status: 'Needs Attention', notes: 'Filter clogged, low refrigerant pressure' },
      { component: 'Battery & Charging System', status: 'Good', notes: 'OK' },
      { component: 'Engine Oil & Filter', status: 'Good', notes: 'Clean' },
    ],
    identifiedProblems: ['Low AC refrigerant pressure', 'Clogged cabin filter'],
    overallSummary: 'AC service and cabin filter replacement underway.',
    isCompleted: true,
    completedAt: now,
  });

  await Estimate.create({
    estimateNumber: 'EST-2026-1003',
    jobCard: jcProgress._id,
    booking: bkProgress._id,
    customer: cust2._id,
    vehicle: nexon._id,
    version: 1,
    items: [
      { title: 'AC Gas Refill & Cooling Check', itemType: 'service', quantity: 1, partsCost: 700, laborCost: 1199, lineTotal: 1899, approved: true },
      { title: 'OBD-II Engine Diagnostics', itemType: 'service', quantity: 1, partsCost: 0, laborCost: 899, lineTotal: 899, approved: true },
      { title: 'Cabin Air Filter (Activated Carbon)', itemType: 'part', quantity: 1, partsCost: 550, laborCost: 0, lineTotal: 550, approved: true },
    ],
    subtotal: 3348,
    discountAmount: 0,
    taxRate: 18,
    taxAmount: 602.64,
    grandTotal: 3950.64,
    status: 'Approved',
    decidedAt: now,
    createdBy: admin._id,
  });

  // 4. Upcoming Booked Appointment (Creta)
  await Booking.create({
    bookingNumber: 'BK-2026-1004',
    customer: cust1._id,
    vehicle: creta._id,
    services: [
      {
        service: services[6]._id,
        name: services[6].name,
        price: services[6].price,
        estimatedDurationMinutes: services[6].estimatedDurationMinutes,
      },
    ],
    preferredDate: daysFromNow(3),
    timeSlot: '04:00 PM',
    concernDescription: 'Pre-trip interior detailing and wash.',
    status: 'Booked',
  });

  // Offers & Coupons
  await Offer.create([
    {
      name: 'Monsoon Care 15% Off',
      description: 'Get 15% discount on Periodic Maintenance and Brake Overhauls.',
      code: 'CARE15',
      discountType: 'percentage',
      discountValue: 15,
      minOrderAmount: 1500,
      maxDiscountAmount: 1200,
      startDate: daysAgo(10),
      expiryDate: daysFromNow(45),
      eligibleServices: [services[0]._id, services[1]._id],
      isActive: true,
    },
    {
      name: 'Flat INR 500 Loyalty Special',
      description: 'Save INR 500 on any service invoice of INR 3,000 or more.',
      code: 'APEX500',
      discountType: 'fixed',
      discountValue: 500,
      minOrderAmount: 3000,
      startDate: daysAgo(5),
      expiryDate: daysFromNow(60),
      isActive: true,
    },
  ]);

  // Maintenance Reminder for Swift
  await Reminder.create({
    vehicle: swift._id,
    customer: cust1._id,
    reminderType: 'combined',
    dueDate: daysFromNow(5),
    dueOdometer: 50100,
    periodKey: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-combined`,
    status: 'Pending',
    message: 'Periodic service due in 5 day(s) | 500 km remaining until 50,100 km service',
  });

  // Support Tickets & Chat Messages
  const tkt1 = await SupportTicket.create({
    ticketNumber: 'TKT-2026-1001',
    customer: cust1._id,
    assignedAgent: support._id,
    relatedVehicle: swift._id,
    relatedBooking: bkApproval._id,
    subject: 'Question about brake rotor skimming vs replacement',
    category: 'Service Quality',
    description: 'Hi, I saw the estimate for my Swift. Can you confirm if skimming is safe or if new rotors are needed?',
    priority: 'High',
    status: 'In Progress',
  });

  await ChatMessage.create([
    {
      ticket: tkt1._id,
      sender: cust1._id,
      senderRole: 'customer',
      message: 'Hi, I saw the estimate for my Swift. Can you confirm if skimming is safe or if new rotors are needed?',
    },
    {
      ticket: tkt1._id,
      sender: support._id,
      senderRole: 'support',
      message: 'Hello Aarav! I checked with Rohan (your assigned mechanic). Rotor thickness is well above minimum spec, so skimming is completely safe and saves you replacement cost.',
    },
  ]);

  const tkt2 = await SupportTicket.create({
    ticketNumber: 'TKT-2026-1002',
    customer: cust2._id,
    relatedVehicle: nexon._id,
    relatedBooking: bkProgress._id,
    subject: 'Estimated pickup time for Tata Nexon',
    category: 'Booking',
    description: 'Could you please let me know what time my Nexon will be ready for pickup today?',
    priority: 'Medium',
    status: 'Open',
  });

  await ChatMessage.create({
    ticket: tkt2._id,
    sender: cust2._id,
    senderRole: 'customer',
    message: 'Could you please let me know what time my Nexon will be ready for pickup today?',
  });

  console.log('Database seeded successfully!');
  console.log('Demo Accounts:');
  console.log('  Admin:    admin@apexauto.local / Admin@123');
  console.log('  Mechanic: mechanic@apexauto.local / Mechanic@123');
  console.log('  Customer: customer@apexauto.local / Customer@123');
  console.log('  Support:  support@apexauto.local / Support@123');

  await mongoose.connection.close();
}

seed().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
