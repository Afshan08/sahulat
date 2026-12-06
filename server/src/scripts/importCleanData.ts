import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/db.js';
import {
  Availability,
  Booking,
  CustomerRequest,
  Payment,
  Policy,
  Provider,
  Review,
  Service,
  User,
  type BookingStatus,
  type UserRole,
} from '../models/index.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

const CLEAN_DIR = fileURLToPath(new URL('../../../clean', import.meta.url));

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function readCsv(filename: string): Array<Record<string, string>> {
  const raw = fs.readFileSync(path.join(CLEAN_DIR, filename), 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] ?? '';
    });
    return row;
  });
}

function readXlsx(filename: string): Array<Record<string, string>> {
  const filePath = path.join(CLEAN_DIR, filename);
  const pyScript = `
import json, sys, zipfile, xml.etree.ElementTree as ET
path = sys.argv[1]
with zipfile.ZipFile(path) as z:
    ss = []
    if 'xl/sharedStrings.xml' in z.namelist():
        root = ET.fromstring(z.read('xl/sharedStrings.xml'))
        ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        for si in root.findall('s:si', ns):
            ss.append(''.join(t.text or '' for t in si.iter('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t')))
    ws = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
    ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    rows = []
    for row in ws.findall('.//s:sheetData/s:row', ns):
        vals = []
        for c in row.findall('s:c', ns):
            t = c.attrib.get('t')
            v = c.find('s:v', ns)
            val = v.text if v is not None else ''
            if t == 's' and val != '':
                val = ss[int(val)]
            vals.append(val)
        rows.append(vals)
headers = rows[0] if rows else []
out = []
for r in rows[1:]:
    out.append({headers[i]: (r[i] if i < len(r) else '') for i in range(len(headers))})
print(json.dumps(out))
`;
  const stdout = execFileSync('python', ['-c', pyScript, filePath], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  return JSON.parse(stdout) as Array<Record<string, string>>;
}

function mapLegacyBookingStatus(rawStatus: string): BookingStatus {
  const normalized = rawStatus.trim().toLowerCase();
  if (normalized === 'completed') return 'Completed';
  if (normalized === 'in progress') return 'In Progress';
  if (normalized === 'on the way') return 'On the way';
  if (normalized === 'accepted' || normalized === 'confirmed') return 'Accepted';
  if (normalized === 'cancelled' || normalized === 'no-show') return 'Cancelled';
  return 'Requested';
}

async function seedDemoUsers() {
  const demoSpecs: Array<{
    name: string;
    email: string;
    password: string;
    role: UserRole;
    phone: string;
    area: string;
    city: string;
  }> = [
    {
      name: 'Sahulat Admin',
      email: 'admin@sahulat.pk',
      password: 'Admin@123',
      role: 'admin',
      phone: '+92-300-0000001',
      area: 'Headquarters',
      city: 'Karachi',
    },
    {
      name: 'Ayesha Khan',
      email: 'customer@sahulat.pk',
      password: 'Customer@123',
      role: 'customer',
      phone: '+92-300-1112233',
      area: 'Gulshan-e-Iqbal',
      city: 'Karachi',
    },
    {
      name: 'Bilal Ahmed',
      email: 'provider@sahulat.pk',
      password: 'Provider@123',
      role: 'provider',
      phone: '+92-321-4445566',
      area: 'DHA Phase 6',
      city: 'Karachi',
    },
    {
      name: 'Tariq Mahmood',
      email: 'pending.provider@sahulat.pk',
      password: 'Provider@123',
      role: 'provider',
      phone: '+92-333-7778899',
      area: 'Clifton',
      city: 'Karachi',
    },
  ];

  for (const spec of demoSpecs) {
    const existing = await User.findOne({ email: spec.email });
    if (!existing) {
      const passwordHash = await bcrypt.hash(spec.password, 10);
      await User.create({
        name: spec.name,
        email: spec.email,
        passwordHash,
        role: spec.role,
        walletBalancePkr: 10000,
        phone: spec.phone,
        area: spec.area,
        city: spec.city,
        preferredLanguage: 'English',
      });
    }
  }
}

async function runImport() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('Missing MONGODB_URI in server/.env');
  }

  await connectDatabase(uri);
  console.log('Connected to MongoDB Atlas');

  await seedDemoUsers();
  console.log('Ensured demo users exist (including admin@sahulat.pk)');

  // 1. Services
  const serviceRows = readCsv('services.csv');
  if (serviceRows.length > 0) {
    await Service.bulkWrite(
      serviceRows.map((r) => ({
        updateOne: {
          filter: { externalServiceId: r.service_id },
          update: {
            $set: {
              externalServiceId: r.service_id,
              category: r.category,
              serviceName: r.service_name,
              description: `${r.service_name} (${r.category})`,
              minPricePkr: Number(r.min_price_pkr) || 0,
              maxPricePkr: Number(r.max_price_pkr) || 0,
              isActive: true,
            },
          },
          upsert: true,
        },
      }))
    );
  }
  const allServices = await Service.find().select('_id externalServiceId');
  const serviceMap = new Map<string, mongoose.Types.ObjectId>(
    allServices
      .filter((s) => s.externalServiceId)
      .map((s) => [s.externalServiceId!, s._id as mongoose.Types.ObjectId])
  );
  console.log(`Services synced: ${serviceRows.length}`);

  // 2. Customers
  const sharedCustomerHash = await bcrypt.hash('Customer@123', 8);
  const customerRows = readCsv('customers.csv');
  if (customerRows.length > 0) {
    await User.bulkWrite(
      customerRows.map((r) => ({
        updateOne: {
          filter: { externalCustomerId: r.customer_id },
          update: {
            $setOnInsert: {
              name: r.full_name,
              email: r.email.toLowerCase(),
              passwordHash: sharedCustomerHash,
              role: 'customer',
              walletBalancePkr: 10000,
              externalCustomerId: r.customer_id,
              phone: r.phone || null,
              area: r.area || null,
              city: r.city || 'Karachi',
              gender: r.gender || null,
              preferredLanguage: r.preferred_language || 'English',
              signupDate: r.signup_date ? new Date(r.signup_date) : new Date(),
            },
          },
          upsert: true,
        },
      }))
    );
  }
  const allCustomers = await User.find({
    externalCustomerId: { $ne: null },
  }).select('_id externalCustomerId');
  const customerMap = new Map<string, mongoose.Types.ObjectId>(
    allCustomers
      .filter((c) => c.externalCustomerId)
      .map((c) => [c.externalCustomerId!, c._id as mongoose.Types.ObjectId])
  );
  console.log(`Customers synced: ${customerRows.length}`);

  // 3. Providers (Users + Providers)
  const sharedProviderHash = await bcrypt.hash('Provider@123', 8);
  const providerRows = readCsv('providers.csv');
  if (providerRows.length > 0) {
    await User.bulkWrite(
      providerRows.map((r) => ({
        updateOne: {
          filter: { email: `provider.${r.provider_id.toLowerCase()}@sahulat.pk` },
          update: {
            $setOnInsert: {
              name: r.provider_name,
              email: `provider.${r.provider_id.toLowerCase()}@sahulat.pk`,
              passwordHash: sharedProviderHash,
              role: 'provider',
              walletBalancePkr: 10000,
              area: r.areas_served.split(';')[0] || 'Karachi',
              city: 'Karachi',
              preferredLanguage: 'English',
              signupDate: r.joined_date ? new Date(r.joined_date) : new Date(),
            },
          },
          upsert: true,
        },
      }))
    );

    const provUsers = await User.find({
      email: /^provider\.p\d+@sahulat\.pk$/i,
    }).select('_id email');
    const provUserByEmail = new Map<string, mongoose.Types.ObjectId>(
      provUsers.map((u) => [u.email.toLowerCase(), u._id as mongoose.Types.ObjectId])
    );

    const providerOps = providerRows
      .map((r) => {
        const userId = provUserByEmail.get(
          `provider.${r.provider_id.toLowerCase()}@sahulat.pk`
        );
        const serviceId = serviceMap.get(r.service_id);
        if (!userId || !serviceId) return null;
        const isVerified = r.verified.trim().toLowerCase() === 'true';
        return {
          updateOne: {
            filter: { externalProviderId: r.provider_id },
            update: {
              $set: {
                userId,
                externalProviderId: r.provider_id,
                providerName: r.provider_name,
                serviceId,
                category: r.category,
                areasServed: r.areas_served
                  .split(';')
                  .map((a) => a.trim())
                  .filter(Boolean),
                yearsExperience: Number(r.years_experience) || 0,
                description: `${r.category} specialist serving ${r.areas_served.replace(/;/g, ', ')}`,
                contactPhone: '+92-300-5550000',
                contactEmail: `provider.${r.provider_id.toLowerCase()}@sahulat.pk`,
                verificationStatus: (isVerified ? 'Verified' : 'Pending') as
                  | 'Verified'
                  | 'Pending',
                ratingAvg: Number(r.rating_avg) || 0,
                joinedDate: r.joined_date ? new Date(r.joined_date) : new Date(),
              },
            },
            upsert: true,
          },
        };
      })
      .filter((op): op is NonNullable<typeof op> => op !== null);

    if (providerOps.length > 0) {
      await Provider.bulkWrite(providerOps);
    }
  }
  const allProviders = await Provider.find({
    externalProviderId: { $ne: null },
  }).select('_id externalProviderId');
  const providerMap = new Map<string, mongoose.Types.ObjectId>(
    allProviders
      .filter((p) => p.externalProviderId)
      .map((p) => [p.externalProviderId!, p._id as mongoose.Types.ObjectId])
  );

  // Ensure demo provider accounts have Provider profiles
  const demoVerifiedUser = await User.findOne({ email: 'provider@sahulat.pk' });
  const firstService = await Service.findOne({ isActive: true });
  if (demoVerifiedUser && firstService) {
    await Provider.findOneAndUpdate(
      { userId: demoVerifiedUser._id },
      {
        $setOnInsert: {
          userId: demoVerifiedUser._id,
          providerName: 'Bilal Ahmed',
          serviceId: firstService._id,
          category: firstService.category,
          areasServed: ['DHA', 'Clifton', 'Gulshan-e-Iqbal'],
          yearsExperience: 6,
          description: 'Verified Sahulat demo specialist ready for instant bookings.',
          contactPhone: '+92-321-4445566',
          contactEmail: 'provider@sahulat.pk',
          verificationStatus: 'Verified',
          ratingAvg: 4.9,
          ratingCount: 24,
        },
      },
      { upsert: true }
    );
  }
  console.log(`Providers synced: ${providerRows.length}`);

  // 4. Provider Availability
  const availRows = readCsv('provider_availability.csv');
  const availOps = availRows
    .map((r) => {
      const providerId = providerMap.get(r.provider_id);
      if (!providerId) return null;
      return {
        updateOne: {
          filter: { providerId, date: r.date, slot: r.slot },
          update: {
            $setOnInsert: {
              providerId,
              date: r.date,
              slot: r.slot,
              isBooked: false,
            },
          },
          upsert: true,
        },
      };
    })
    .filter((op): op is NonNullable<typeof op> => op !== null);
  for (let i = 0; i < availOps.length; i += 1000) {
    await Availability.bulkWrite(availOps.slice(i, i + 1000));
  }
  console.log(`Availability slots synced: ${availOps.length}`);

  // 5. Bookings + Lookup + Payments
  const lookupRows = readXlsx('bookings_lookup.xlsx');
  const refundLookup = new Map<string, boolean>(
    lookupRows.map((r) => [
      r.booking_id,
      (r.refund_eligible || '').trim().toLowerCase() === 'yes',
    ])
  );
  const paymentRows = readCsv('payments.csv');
  const paidBookingSet = new Set(paymentRows.map((p) => p.booking_id));

  const bookingRows = readCsv('bookings.csv');
  const bookingOps = bookingRows
    .map((r) => {
      const customerId = customerMap.get(r.customer_id);
      const providerId = providerMap.get(r.provider_id);
      const serviceId = serviceMap.get(r.service_id);
      if (!customerId || !providerId || !serviceId) return null;

      const status = mapLegacyBookingStatus(r.status);
      const isPaid = paidBookingSet.has(r.booking_id);
      const refundEligible =
        refundLookup.get(r.booking_id) ?? status !== 'Completed';

      return {
        updateOne: {
          filter: { externalBookingId: r.booking_id },
          update: {
            $setOnInsert: {
              trackingNumber: r.booking_id,
              externalBookingId: r.booking_id,
              customerId,
              providerId,
              serviceId,
              area: r.area,
              address: `${r.area}, Karachi`,
              bookedAt: r.booked_at ? new Date(r.booked_at) : new Date(),
              scheduledFor: r.scheduled_for ? new Date(r.scheduled_for) : new Date(),
              status,
              legacyStatus: r.status,
              quotedPricePkr: Number(r.quoted_price_pkr) || 0,
              channel: r.channel || 'App',
              paymentStatus: (isPaid ? 'Paid' : 'Unpaid') as 'Paid' | 'Unpaid',
              refundEligible,
              notes: '',
            },
          },
          upsert: true,
        },
      };
    })
    .filter((op): op is NonNullable<typeof op> => op !== null);

  for (let i = 0; i < bookingOps.length; i += 1000) {
    await Booking.bulkWrite(bookingOps.slice(i, i + 1000));
  }
  const allBookings = await Booking.find({
    externalBookingId: { $ne: null },
  }).select('_id externalBookingId customerId providerId');
  const bookingMap = new Map(
    allBookings
      .filter((b) => b.externalBookingId)
      .map((b) => [b.externalBookingId!, b])
  );
  console.log(`Bookings synced: ${bookingOps.length}`);

  // 6. Payments
  const paymentOps = paymentRows
    .map((r) => {
      const booking = bookingMap.get(r.booking_id);
      if (!booking) return null;
      return {
        updateOne: {
          filter: { paymentReference: r.payment_id },
          update: {
            $setOnInsert: {
              paymentReference: r.payment_id,
              bookingId: booking._id,
              customerId: booking.customerId,
              method: r.method || 'SahulatWallet',
              amountPkr: Number(r.amount_pkr) || 0,
              idempotencyKey: `import-${r.payment_id}`,
              status: 'Succeeded' as const,
              isFlaggedFraud: r.is_flagged_fraud === '1',
              paidAt: r.paid_at ? new Date(r.paid_at) : new Date(),
            },
          },
          upsert: true,
        },
      };
    })
    .filter((op): op is NonNullable<typeof op> => op !== null);

  for (let i = 0; i < paymentOps.length; i += 1000) {
    await Payment.bulkWrite(paymentOps.slice(i, i + 1000));
  }
  console.log(`Payments synced: ${paymentOps.length}`);

  // 7. Reviews
  const reviewRows = readCsv('reviews.csv');
  const reviewOps = reviewRows
    .map((r) => {
      const booking = bookingMap.get(r.booking_id);
      if (!booking) return null;
      const rating = Math.min(5, Math.max(1, Number(r.rating) || 5));
      return {
        updateOne: {
          filter: { bookingId: booking._id },
          update: {
            $setOnInsert: {
              externalReviewId: r.review_id,
              bookingId: booking._id,
              customerId: booking.customerId,
              providerId: booking.providerId,
              rating,
              comment: r.comment || '',
              reviewedAt: r.reviewed_at ? new Date(r.reviewed_at) : new Date(),
            },
          },
          upsert: true,
        },
      };
    })
    .filter((op): op is NonNullable<typeof op> => op !== null);

  for (let i = 0; i < reviewOps.length; i += 1000) {
    await Review.bulkWrite(reviewOps.slice(i, i + 1000));
  }
  console.log(`Reviews synced: ${reviewOps.length}`);

  // 8. Customer Requests
  const requestRows = readXlsx('customer_requests.xlsx');
  if (requestRows.length > 0) {
    const reqOps = requestRows.map((r, idx) => {
      const trackingId = (r['Booking ID'] || '').trim();
      const linkedBooking = trackingId ? bookingMap.get(trackingId) : undefined;
      const ticketId = `SUP-${1001 + idx}`;
      return {
        updateOne: {
          filter: { ticketId },
          update: {
            $setOnInsert: {
              ticketId,
              customerName: r['Customer Name'] || 'Customer',
              email: (r['Email'] || 'customer@sahulat.pk').toLowerCase(),
              bookingTrackingId: trackingId || null,
              bookingId: linkedBooking?._id ?? null,
              userId: linkedBooking?.customerId ?? null,
              subject: r['Subject'] || 'Support Inquiry',
              message: r['Message'] || '',
              status: 'Open' as const,
              submittedAt: r['Date'] ? new Date(r['Date']) : new Date(),
            },
          },
          upsert: true,
        },
      };
    });
    await CustomerRequest.bulkWrite(reqOps);
  }
  console.log(`Customer requests synced: ${requestRows.length}`);

  // 9. Policies FAQ
  const faqContent = fs.readFileSync(
    path.join(CLEAN_DIR, 'sahulat_policies_faq.md'),
    'utf8'
  );
  await Policy.findOneAndUpdate(
    { slug: 'sahulat-policies-faq' },
    {
      $set: {
        slug: 'sahulat-policies-faq',
        title: 'Sahulat Help Centre - Policies & FAQ',
        category: 'Policies',
        content: faqContent,
      },
    },
    { upsert: true }
  );
  console.log('Policies FAQ synced.');
}

runImport()
  .then(async () => {
    await mongoose.disconnect();
    console.log('Clean data import completed successfully!');
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Import failed:', err);
    await mongoose.disconnect();
    process.exit(1);
  });
