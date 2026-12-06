import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/db.js';
import {
  Availability,
  Policy,
  Provider,
  Service,
  User,
  type UserRole,
} from '../models/index.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

interface SeedUserSpec {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  walletBalancePkr: number;
  phone: string;
  area: string;
  city: string;
}

const DEMO_USERS: SeedUserSpec[] = [
  {
    name: 'Ayesha Khan',
    email: 'customer@sahulat.pk',
    password: 'Customer@123',
    role: 'customer',
    walletBalancePkr: 10000,
    phone: '+92-300-1112233',
    area: 'Gulshan-e-Iqbal',
    city: 'Karachi',
  },
  {
    name: 'Bilal Ahmed',
    email: 'provider@sahulat.pk',
    password: 'Provider@123',
    role: 'provider',
    walletBalancePkr: 10000,
    phone: '+92-321-4445566',
    area: 'DHA Phase 6',
    city: 'Karachi',
  },
  {
    name: 'Tariq Mahmood',
    email: 'pending.provider@sahulat.pk',
    password: 'Provider@123',
    role: 'provider',
    walletBalancePkr: 10000,
    phone: '+92-333-7778899',
    area: 'Clifton',
    city: 'Karachi',
  },
  {
    name: 'Sahulat Admin',
    email: 'admin@sahulat.pk',
    password: 'Admin@123',
    role: 'admin',
    walletBalancePkr: 10000,
    phone: '+92-300-0000001',
    area: 'Headquarters',
    city: 'Karachi',
  },
];

const DEMO_SERVICES = [
  {
    externalServiceId: 'SRV-001',
    category: 'Plumbing',
    serviceName: 'Leak Repair & Pipe Fitting',
    description: 'Fix leaking taps, bathroom fittings, and concealed pipe joints.',
    minPricePkr: 1200,
    maxPricePkr: 3500,
  },
  {
    externalServiceId: 'SRV-002',
    category: 'Electrical',
    serviceName: 'UPS & Breaker Installation',
    description: 'Circuit breaker diagnostics, UPS wiring, and switchboard repair.',
    minPricePkr: 1500,
    maxPricePkr: 4500,
  },
  {
    externalServiceId: 'SRV-003',
    category: 'AC & Appliances',
    serviceName: 'Split AC General Service',
    description: 'Indoor/outdoor unit deep wash, coil cleaning, and gas check.',
    minPricePkr: 2000,
    maxPricePkr: 5000,
  },
  {
    externalServiceId: 'SRV-004',
    category: 'Carpentry',
    serviceName: 'Door Lock & Hinge Repair',
    description: 'Furniture assembly, hinge alignment, and door lock replacement.',
    minPricePkr: 1000,
    maxPricePkr: 3000,
  },
  {
    externalServiceId: 'SRV-005',
    category: 'Cleaning',
    serviceName: 'Deep Home Cleaning',
    description: 'Full apartment/house deep sanitation and kitchen degreasing.',
    minPricePkr: 3500,
    maxPricePkr: 9000,
  },
  {
    externalServiceId: 'SRV-006',
    category: 'Painting',
    serviceName: 'Interior Wall Touch-Up',
    description: 'Wall putty repair, primer application, and interior paint coat.',
    minPricePkr: 2500,
    maxPricePkr: 8000,
  },
];

const DEMO_POLICIES = [
  {
    slug: 'booking-lifecycle',
    title: 'Sahulat Booking Lifecycle',
    category: 'FAQ' as const,
    content:
      'Every booking receives a unique tracking number (SH-YYYY-NNNN) and follows strict stages: Requested -> Accepted -> On the way -> In Progress -> Completed (or Cancelled). Every transition is permanently logged in append-only booking history.',
  },
  {
    slug: 'cancellation-refund-policy',
    title: 'Cancellation & Refund Policy',
    category: 'Policy' as const,
    content:
      'Customers may cancel a Requested or Accepted booking before work begins. Paid bookings that are cancelled before service delivery are eligible for a full refund back to their Sahulat Wallet.',
  },
  {
    slug: 'provider-verification',
    title: 'Provider Verification Standards',
    category: 'Policy' as const,
    content:
      'All service providers must submit experience details, contact info, and supporting verification documents. Admins review each application and update status from Pending to Verified or Rejected.',
  },
  {
    slug: 'sahulat-wallet-rules',
    title: 'Sahulat Wallet & Idempotent Payments',
    category: 'Terms' as const,
    content:
      'New customers start with a simulated Rs. 10,000 Sahulat Wallet balance. Each booking payment requires a unique idempotency key so duplicate network retries never charge a customer twice.',
  },
];

async function upsertUser(spec: SeedUserSpec) {
  const existing = await User.findOne({ email: spec.email });
  if (existing) {
    return existing;
  }

  const passwordHash = await bcrypt.hash(spec.password, 12);
  return User.create({
    name: spec.name,
    email: spec.email,
    passwordHash,
    role: spec.role,
    walletBalancePkr: spec.walletBalancePkr,
    phone: spec.phone,
    area: spec.area,
    city: spec.city,
  });
}

async function runSeed() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.error('Missing MONGODB_URI in server/.env');
    process.exit(1);
  }

  await connectDatabase(uri);
  console.log('Connected to MongoDB for seeding');

  // Seed Services
  const seededServices = [];
  for (const svc of DEMO_SERVICES) {
    const doc = await Service.findOneAndUpdate(
      { category: svc.category, serviceName: svc.serviceName },
      { $setOnInsert: svc },
      { upsert: true, new: true }
    );
    seededServices.push(doc);
  }
  console.log(`Seeded/verified ${seededServices.length} services`);

  // Seed Users
  const userMap = new Map<string, Awaited<ReturnType<typeof upsertUser>>>();
  for (const u of DEMO_USERS) {
    const doc = await upsertUser(u);
    userMap.set(u.email, doc);
  }
  console.log(`Seeded/verified ${userMap.size} demo users`);

  // Seed Verified & Pending Providers
  const verifiedUser = userMap.get('provider@sahulat.pk')!;
  const pendingUser = userMap.get('pending.provider@sahulat.pk')!;
  const adminUser = userMap.get('admin@sahulat.pk')!;
  const acService = seededServices.find((s) => s.category === 'AC & Appliances') ?? seededServices[0];
  const plumbingService = seededServices.find((s) => s.category === 'Plumbing') ?? seededServices[0];

  const verifiedProvider = await Provider.findOneAndUpdate(
    { userId: verifiedUser._id },
    {
      $setOnInsert: {
        userId: verifiedUser._id,
        externalProviderId: 'PRV-001',
        providerName: verifiedUser.name,
        serviceId: acService._id,
        category: acService.category,
        areasServed: ['DHA Phase 6', 'Clifton', 'Gulshan-e-Iqbal'],
        yearsExperience: 6,
        description: 'Certified split & inverter AC technician serving Karachi.',
        contactPhone: verifiedUser.phone || '+92-321-4445566',
        contactEmail: verifiedUser.email,
        verificationStatus: 'Verified',
        reviewedBy: adminUser._id,
        reviewedAt: new Date(),
        ratingAvg: 4.8,
        ratingCount: 12,
      },
    },
    { upsert: true, new: true }
  );

  await Provider.findOneAndUpdate(
    { userId: pendingUser._id },
    {
      $setOnInsert: {
        userId: pendingUser._id,
        externalProviderId: 'PRV-002',
        providerName: pendingUser.name,
        serviceId: plumbingService._id,
        category: plumbingService.category,
        areasServed: ['Clifton', 'Saddar'],
        yearsExperience: 4,
        description: 'Residential plumbing and sanitary maintenance specialist.',
        contactPhone: pendingUser.phone || '+92-333-7778899',
        contactEmail: pendingUser.email,
        verificationStatus: 'Pending',
      },
    },
    { upsert: true, new: true }
  );
  console.log('Seeded/verified demo provider profiles');

  // Seed upcoming availability slots for the verified provider
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const slots = ['09:00-11:00', '12:00-14:00', '15:00-17:00'];
  for (const slot of slots) {
    await Availability.findOneAndUpdate(
      { providerId: verifiedProvider._id, date: tomorrow, slot },
      { $setOnInsert: { providerId: verifiedProvider._id, date: tomorrow, slot, isBooked: false } },
      { upsert: true, new: true }
    );
  }
  console.log(`Seeded/verified ${slots.length} availability slots for ${tomorrow}`);

  // Seed Policies
  for (const policy of DEMO_POLICIES) {
    await Policy.findOneAndUpdate(
      { slug: policy.slug },
      { $setOnInsert: policy },
      { upsert: true, new: true }
    );
  }
  console.log(`Seeded/verified ${DEMO_POLICIES.length} policies`);

  await mongoose.disconnect();
  console.log('Seeding complete.');
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
