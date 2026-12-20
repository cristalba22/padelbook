import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { MONGODB_DB_NAME, MONGODB_URI, PADELBOOK_OPERATING_MODE } from "./config.mjs";
import { assertTenantIndexesReady } from "../scripts/migrate-tenant-indexes-lib.mjs";
import { bookingSlotStarts, canonicalCourtId } from "../src/utils/bookingDomain.js";
import { COURTS as DEFAULT_COURTS, DURATION_OPTIONS } from "../src/data/bookingConfig.js";

const today = new Date();
const addDays = (days) => {
  const date = new Date(today);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

const baseOptions = {
  timestamps: true,
  versionKey: false,
  toJSON: {
    virtuals: true,
    transform(_doc, ret) {
      ret.id = String(ret._id);
      delete ret._id;
      delete ret.passwordHash;
      return ret;
    },
  },
};

const organizationSchema = new mongoose.Schema({
  slug: { type: String, required: true, lowercase: true, trim: true, unique: true },
  name: { type: String, required: true, trim: true },
  status: { type: String, enum: ["active", "suspended"], default: "active" },
}, baseOptions);

const venueSchema = new mongoose.Schema({
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
  slug: { type: String, required: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  address: { type: String, default: "" },
  timeZone: { type: String, default: "America/Argentina/Cordoba" },
  active: { type: Boolean, default: true },
}, baseOptions);
venueSchema.index({ organizationId: 1, slug: 1 }, { unique: true });

const membershipSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
  role: { type: String, enum: ["admin", "receptionist", "teacher", "player"], required: true },
  venueIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  active: { type: Boolean, default: true },
}, baseOptions);
membershipSchema.index({ organizationId: 1, userId: 1 }, { unique: true });

const invitationSchema = new mongoose.Schema({
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  role: { type: String, enum: ["admin", "receptionist", "teacher"], required: true },
  venueIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  tokenHash: { type: String, required: true, unique: true },
  status: { type: String, enum: ["pending", "accepted", "revoked"], default: "pending" },
  expiresAt: { type: Date, required: true },
  acceptedAt: { type: Date, default: null },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, baseOptions);
invitationSchema.index({ organizationId: 1, email: 1, status: 1 }, {
  unique: true, partialFilterExpression: { status: "pending" }, name: "pending_org_email_invite_unique",
});
invitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const scopeFields = {
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization" },
  venueId: { type: mongoose.Schema.Types.ObjectId, ref: "Venue" },
};

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["admin", "receptionist", "teacher", "player"], default: "player" },
  active: { type: Boolean, default: true },
  sessionVersion: { type: Number, default: 0, select: false },
  phone: { type: String, default: "" },
  category: { type: String, default: "Sin categoria" },
}, baseOptions);

const passwordResetSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });

passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const courtSchema = new mongoose.Schema({
  ...scopeFields,
  courtId: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: "", trim: true },
  tag: { type: String, default: "", trim: true },
  active: { type: Boolean, default: true },
  sortOrder: { type: Number, default: 0 },
  openingTime: { type: String, default: "09:00" },
  closingTime: { type: String, default: "22:00" },
  slotIntervalMinutes: { type: Number, enum: [30, 60], default: 30 },
  allowedDurations: { type: [Number], default: () => DURATION_OPTIONS.map((item) => item.minutes) },
  basePrice: { type: Number, default: 18000 },
  nightPrice: { type: Number, default: 24000 },
  weekendExtra: { type: Number, default: 3000 },
}, baseOptions);
courtSchema.index({ organizationId: 1, venueId: 1, courtId: 1 }, {
  unique: true, name: "venue_court_id_unique",
});

const bookingSchema = new mongoose.Schema({
  ...scopeFields,
  date: { type: String, required: true },
  time: { type: String, required: true },
  endTime: { type: String, default: "" },
  durationMinutes: { type: Number, default: 60 },
  courtId: { type: String, required: true },
  occupiedSlots: { type: [Number], default: undefined },
  courtName: { type: String, required: true },
  type: { type: String, default: "court" },
  teacherId: { type: String, default: null },
  teacherName: { type: String, default: "" },
  description: { type: String, default: "" },
  userId: { type: String, default: "" },
  userEmail: { type: String, default: "" },
  playerName: { type: String, default: "Jugador" },
  createdBy: { type: String, default: "" },
  source: { type: String, enum: ["online", "reception"], default: "online" },
  phone: { type: String, default: "" },
  price: { type: Number, default: 0 },
  paymentOption: { type: String, default: "cash" },
  paymentStatus: { type: String, default: "pendiente_pago" },
  amountPaid: { type: Number, default: 0 },
  paymentEntries: { type: [new mongoose.Schema({ id: String, idempotencyKey: String, amount: Number, method: String, note: String, actor: String, at: Date, reversalOf: String }, { _id: false })], default: [] },
  status: { type: String, enum: ["pendiente", "confirmado", "cancelado"], default: "pendiente" },
}, baseOptions);

bookingSchema.index({ organizationId: 1, venueId: 1, date: 1, time: 1, courtId: 1, status: 1 });
bookingSchema.index({ organizationId: 1, venueId: 1, date: 1, courtId: 1, occupiedSlots: 1 }, {
  unique: true, name: "venue_booking_slot_unique",
  partialFilterExpression: { occupiedSlots: { $exists: true }, status: { $in: ["pendiente", "confirmado"] } },
});
bookingSchema.index({ organizationId: 1, venueId: 1, date: 1, teacherId: 1, occupiedSlots: 1 }, {
  unique: true, name: "venue_teacher_slot_unique",
  partialFilterExpression: { type: "class", status: { $in: ["pendiente", "confirmado"] }, teacherId: { $type: "string" }, occupiedSlots: { $exists: true } },
});

const registrationSchema = new mongoose.Schema({
  userId: String,
  name: String,
  email: String,
  phone: String,
  category: String,
  partnerName: { type: String, default: "" },
  partnerPhone: { type: String, default: "" },
  status: { type: String, default: "pendiente" },
  paymentStatus: { type: String, default: "pendiente" },
  paymentEntries: { type: [new mongoose.Schema({ id: String, amount: Number, method: String, actor: String, at: Date }, { _id: false })], default: [] },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: null },
}, { _id: true, versionKey: false, toJSON: { virtuals: true } });

const tournamentSchema = new mongoose.Schema({
  ...scopeFields,
  name: { type: String, required: true },
  status: { type: String, enum: ["abierto", "lleno", "en_curso", "finalizado", "cancelado"], default: "abierto" },
  date: { type: String, required: true },
  hour: { type: String, default: "19:00" },
  category: { type: String, default: "Mixto libre" },
  surface: { type: String, default: "Mixta" },
  pricePerPlayer: { type: Number, default: 25000 },
  seededPlayers: { type: Number, default: 0 },
  currentPlayers: { type: Number, default: 0 },
  maxPlayers: { type: Number, default: 16 },
  prize: { type: String, default: "Premio del club" },
  description: { type: String, default: "" },
  registrations: [registrationSchema],
}, { ...baseOptions, versionKey: "__v", optimisticConcurrency: true });

const settingsSchema = new mongoose.Schema({
  ...scopeFields,
  clubName: { type: String, default: "PadelBook" },
  clubShortName: { type: String, default: "PadelBook" },
  address: { type: String, default: "" },
  mapsQuery: { type: String, default: "" },
  whatsapp: { type: String, default: "" },
  instagram: { type: String, default: "" },
  openingHours: { type: String, default: "09:00 a 22:00" },
  clubStatus: { type: String, default: "Reservas online" },
  homeHeadline: { type: String, default: "Nos vemos en la cancha." },
  homeSubtitle: { type: String, default: "Elegí cancha y horario. El club recibe la reserva y podés seguir su estado desde tu cuenta." },
  promoText: { type: String, default: "" },
  courtPrice: { type: Number, default: 18000 },
  nightPrice: { type: Number, default: 24000 },
  weekendExtra: { type: Number, default: 3000 },
  classPrice: { type: Number, default: 30000 },
  tournamentPrice: { type: Number, default: 25000 },
  teacherCommissionPercent: { type: Number, default: 50 },
}, baseOptions);
settingsSchema.index({ organizationId: 1, venueId: 1 }, {
  unique: true, partialFilterExpression: { organizationId: { $exists: true }, venueId: { $exists: true } },
});

const activitySchema = new mongoose.Schema({
  ...scopeFields,
  type: String,
  title: String,
  detail: String,
  actor: String,
  bookingId: String,
  actorId: { type: String, default: "" },
  actorRole: { type: String, default: "" },
  requestId: { type: String, default: "" },
  ipHash: { type: String, default: "" },
}, baseOptions);

const expenseSchema = new mongoose.Schema({
  ...scopeFields,
  date: { type: String, required: true },
  concept: { type: String, required: true },
  category: { type: String, default: "operativo" },
  amount: { type: Number, default: 0 },
  paymentMethod: { type: String, default: "efectivo" },
  note: { type: String, default: "" },
}, baseOptions);

const scheduleBlockSchema = new mongoose.Schema({
  ...scopeFields,
  date: { type: String, required: true },
  courtId: { type: String, required: true },
  hour: { type: String, required: true },
  durationMinutes: { type: Number, default: 30 },
  reason: { type: String, default: "No disponible" },
  type: { type: String, enum: ["block", "teacher"], default: "block" },
  ownerId: { type: String, default: "" },
}, baseOptions);
scheduleBlockSchema.index({ organizationId: 1, venueId: 1, date: 1, courtId: 1, hour: 1 }, { unique: true, name: "venue_block_hour_unique" });

const teacherSchema = new mongoose.Schema({
  ...scopeFields,
  name: { type: String, required: true },
  nickname: { type: String, default: "" },
  specialty: { type: String, default: "Clases de pádel" },
  status: { type: String, enum: ["activo", "vacaciones", "baja"], default: "activo" },
  price: { type: Number, default: 30000 },
  userId: { type: String, default: "" },
}, baseOptions);
teacherSchema.index({ organizationId: 1, venueId: 1, userId: 1 }, {
  unique: true, name: "venue_teacher_user_unique", partialFilterExpression: { userId: { $gt: "" } },
});

const slotClaimSchema = new mongoose.Schema({
  ...scopeFields,
  date: { type: String, required: true },
  courtId: { type: String, required: true },
  slot: { type: Number, required: true },
  ownerType: { type: String, enum: ["booking", "block"], required: true },
  ownerId: { type: String, required: true },
}, { versionKey: false });
slotClaimSchema.index({ organizationId: 1, venueId: 1, date: 1, courtId: 1, slot: 1 }, {
  unique: true, name: "venue_slot_all_unique",
});
slotClaimSchema.index({ ownerType: 1, ownerId: 1 });

export const Organization = mongoose.model("Organization", organizationSchema);
export const Venue = mongoose.model("Venue", venueSchema);
export const Membership = mongoose.model("Membership", membershipSchema);
export const Invitation = mongoose.model("Invitation", invitationSchema);
export const User = mongoose.model("User", userSchema);
export const PasswordReset = mongoose.model("PasswordReset", passwordResetSchema);
export const Court = mongoose.model("Court", courtSchema);
export const Booking = mongoose.model("Booking", bookingSchema);
export const Tournament = mongoose.model("Tournament", tournamentSchema);
export const Setting = mongoose.model("Setting", settingsSchema);
export const Activity = mongoose.model("Activity", activitySchema);
export const Expense = mongoose.model("Expense", expenseSchema);
export const ScheduleBlock = mongoose.model("ScheduleBlock", scheduleBlockSchema);
export const Teacher = mongoose.model("Teacher", teacherSchema);
export const SlotClaim = mongoose.model("SlotClaim", slotClaimSchema);

export async function connectDb({ checkData = true } = {}) {
  if (!MONGODB_URI) {
    throw new Error("Falta MONGODB_URI. Configura MongoDB Atlas o una instancia local en .env.");
  }
  if (PADELBOOK_OPERATING_MODE === "multiclub") mongoose.set("autoIndex", false);
  await mongoose.connect(MONGODB_URI, { dbName: MONGODB_DB_NAME, serverSelectionTimeoutMS: 10000 });
  if (PADELBOOK_OPERATING_MODE === "multiclub") {
    await assertTenantIndexesReady(mongoose.connection.db, { checkData });
    return;
  }
  await assertLegacySingleVenue();
  await seedDatabase();
  await seedCourts();
  await Booking.init();
  await ScheduleBlock.init();
  await migrateBookingSlots();
  await migrateLegacyPayments();
  await migrateTournamentPayments();
  await SlotClaim.init();
  await migrateSlotClaims();
}

export async function assertLegacySingleVenue() {
  const scopedModels = [Court, Booking, Tournament, Setting, Activity, Expense, ScheduleBlock, Teacher, SlotClaim];
  const [organizations, venues] = await Promise.all([
    Organization.find().select("_id").lean().limit(2),
    Venue.find().select("_id organizationId").lean().limit(2),
  ]);
  if (organizations.length > 1 || venues.length > 1 || organizations.length !== venues.length ||
    (venues.length === 1 && String(venues[0].organizationId) !== String(organizations[0]._id))) {
    throw new Error("La API actual solo admite una organización y una sede. No se puede iniciar sobre una base multiclub.");
  }
  if (!organizations.length) {
    if (await Membership.exists({})) throw new Error("La base heredada no puede contener membresías sin organización.");
    for (const model of scopedModels) {
      if (await model.exists({ $or: [{ organizationId: { $exists: true } }, { venueId: { $exists: true } }] })) {
        throw new Error(`La base heredada contiene datos de sede sin organización en ${model.modelName}.`);
      }
    }
    return;
  }
  const organizationId = organizations[0]._id;
  const venueId = venues[0]._id;
  if (await Membership.exists({ organizationId: { $ne: organizationId } })) {
    throw new Error("La API actual no admite membresías de otra organización.");
  }
  for (const model of scopedModels) {
    const foreign = await model.exists({ $or: [
      { organizationId: { $exists: true, $nin: [null, organizationId] } },
      { venueId: { $exists: true, $nin: [null, venueId] } },
    ] });
    if (foreign) throw new Error(`La API actual no admite datos de otra sede en ${model.modelName}.`);
  }
}

export function dbState() {
  return mongoose.connection.readyState === 1 ? "connected" : "disconnected";
}

export function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function addActivity(item) {
  const { requestContext } = await import("./requestContext.mjs");
  const context = requestContext.getStore() || {};
  await Activity.create({ ...item, actorId: item.actorId || context.actorId || "", actorRole: item.actorRole || context.actorRole || "", requestId: context.requestId || "", ipHash: context.ipHash || "" });
  const scope = item.organizationId
    ? { organizationId: item.organizationId, ...(item.venueId ? { venueId: item.venueId } : { venueId: { $exists: false } }) }
    : { organizationId: { $exists: false } };
  const count = await Activity.countDocuments(scope);
  if (count > 5000) {
    const old = await Activity.find(scope).sort({ createdAt: -1 }).skip(5000).select("_id");
    await Activity.deleteMany({ ...scope, _id: { $in: old.map((item) => item._id) } });
  }
}

async function seedDatabase() {
  if (await User.countDocuments()) return;

  if (process.env.PADELBOOK_DEMO_SEED !== "true") {
    const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const password = String(process.env.ADMIN_PASSWORD || "");
    if (!email.includes("@") || password.length < 12 || password.length > 72) {
      throw new Error("Para iniciar una base vacía, configurá ADMIN_EMAIL y ADMIN_PASSWORD (12 a 72 caracteres), o activá PADELBOOK_DEMO_SEED=true solo en desarrollo.");
    }
    await User.create({ name: process.env.ADMIN_NAME || "Administrador del club", email, passwordHash: bcrypt.hashSync(password, 12), role: "admin" });
    await Setting.create({});
    return;
  }

  await User.insertMany([
    { name: "Admin Club", email: "admin@club.com", passwordHash: bcrypt.hashSync("admin123", 10), role: "admin", phone: "+5493510000000", category: "Gestión" },
    { name: "Recepción Club", email: "recepcion@club.com", passwordHash: bcrypt.hashSync("recepcion123", 10), role: "receptionist", phone: "+5493510000001", category: "Recepción" },
    { name: "Lucio Profe", email: "lucio@club.com", passwordHash: bcrypt.hashSync("profe123", 10), role: "teacher", phone: "+5493511111111", category: "Profesor" },
    { name: "Cristian Alba", email: "crisalba@test.com", passwordHash: bcrypt.hashSync("player123", 10), role: "player", phone: "+5493512222222", category: "6ta" },
  ]);

  await Booking.insertMany([
    { date: addDays(0), time: "19:00", courtId: "1", courtName: "Cancha 1 - Césped sintético", type: "court", playerName: "Laura Lencina", userEmail: "laura@test.com", phone: "+5493511111111", price: 24000, paymentOption: "full", paymentStatus: "pagado", status: "confirmado" },
    { date: addDays(0), time: "21:00", courtId: "3", courtName: "Cancha 3 - Techada", type: "court", playerName: "Bruno Pérez", userEmail: "bruno@test.com", phone: "+5493512222222", price: 24000, paymentOption: "cash", paymentStatus: "a_pagar_en_club", status: "pendiente" },
    { date: addDays(0), time: "09:00", courtId: "1", courtName: "Clase con profesor (Lucio)", type: "class", teacherId: "teacher-1", teacherName: "Lucio Profe", playerName: "Grupo intermedio", userEmail: "grupo@test.com", phone: "+5493513333333", price: 30000, paymentOption: "deposit", paymentStatus: "pendiente_pago", status: "confirmado" },
  ]);

  await Tournament.insertMany([
    { name: "Relámpago nocturno", status: "abierto", date: addDays(5), hour: "20:00", category: "Mixto hasta 7ma", surface: "Césped sintético", pricePerPlayer: 25000, seededPlayers: 12, currentPlayers: 12, maxPlayers: 16, prize: "Paletas + turno gratis", description: "Formato rápido con fase de grupos y finales.", registrations: [] },
    { name: "Ranking interno", status: "en_curso", date: addDays(12), hour: "18:00", category: "Caballeros 5ta/6ta", surface: "Mixta", pricePerPlayer: 0, seededPlayers: 40, currentPlayers: 40, maxPlayers: 64, prize: "Puntos ranking", description: "Liga interna mensual para socios.", registrations: [] },
  ]);

  const teacherUser = await User.findOne({ email: "lucio@club.com" });
  await Teacher.create({ name: "Lucio Profe", nickname: "Lucio", specialty: "Clases individuales", status: "activo", price: 30000, userId: teacherUser?.id || "" });

  await Setting.create({ courtPrice: 18000, nightPrice: 24000, weekendExtra: 3000, classPrice: 30000, tournamentPrice: 25000 });
  await Expense.insertMany([
    { date: addDays(0), concept: "Limpieza y mantenimiento diario", category: "mantenimiento", amount: 18000, paymentMethod: "efectivo" },
    { date: addDays(0), concept: "Pelotas y consumibles", category: "insumos", amount: 22000, paymentMethod: "transferencia" },
  ]);
}

async function seedCourts() {
  if (await Court.countDocuments()) return;
  const settings = await Setting.findOne().lean();
  await Court.insertMany(DEFAULT_COURTS.map((court, index) => ({
    courtId: court.id,
    name: court.name,
    description: court.description,
    tag: court.tag,
    active: true,
    sortOrder: index,
    openingTime: "09:00",
    closingTime: "22:00",
    slotIntervalMinutes: 30,
    allowedDurations: DURATION_OPTIONS.map((item) => item.minutes),
    basePrice: Number(settings?.courtPrice || 18000),
    nightPrice: Number(settings?.nightPrice || 24000),
    weekendExtra: Number(settings?.weekendExtra || 3000),
  })));
}

async function migrateBookingSlots() {
  const legacy = await Booking.find({ $or: [{ occupiedSlots: { $exists: false } }, { courtId: { $in: ["1", "2", "3"] } }] });
  for (const booking of legacy) {
    booking.courtId = canonicalCourtId(booking.courtId);
    booking.occupiedSlots = bookingSlotStarts(booking.time, booking.durationMinutes || 60);
    if (!booking.occupiedSlots.length) throw new Error(`Reserva ${booking.id} tiene una franja horaria invalida.`);
    await booking.save();
  }
}

async function migrateLegacyPayments() {
  await Booking.updateMany({ amountPaid: { $exists: false }, paymentStatus: { $ne: "pagado" } }, { $set: { amountPaid: 0, paymentEntries: [] } });
  const paid = await Booking.find({ paymentStatus: "pagado", $or: [{ amountPaid: { $exists: false } }, { amountPaid: 0 }] });
  for (const booking of paid) {
    if (Number(booking.price || 0) <= 0) continue;
    booking.amountPaid = booking.price;
    booking.paymentEntries = [{ id: `legacy-${booking.id}`, amount: booking.price, method: "otro", note: "Pago registrado antes del historial de cobros", actor: "Migración", at: booking.updatedAt || booking.createdAt || new Date() }];
    await booking.save();
  }
}

async function migrateTournamentPayments() {
  const tournaments = await Tournament.find({ "registrations.paymentStatus": "pagado" });
  for (const tournament of tournaments) {
    let changed = false;
    for (const registration of tournament.registrations) {
      if (registration.paymentStatus !== "pagado" || registration.paymentEntries.length) continue;
      registration.paymentEntries.push({ id: `legacy-${registration.id}`, amount: tournament.pricePerPlayer,
        method: "registro anterior", actor: "Migración", at: registration.updatedAt || registration.createdAt || tournament.createdAt });
      changed = true;
    }
    if (changed) await tournament.save();
  }
}

async function migrateSlotClaims() {
  const [bookings, blocks] = await Promise.all([
    Booking.find({ status: { $ne: "cancelado" } }), ScheduleBlock.find(),
  ]);
  const expected = [
    ...bookings.flatMap((booking) => bookingSlotStarts(booking.time, booking.durationMinutes || 60)
      .map((slot) => ({ date: booking.date, courtId: canonicalCourtId(booking.courtId), slot, ownerType: "booking", ownerId: booking.id }))),
    ...blocks.flatMap((block) => bookingSlotStarts(block.hour, block.durationMinutes || 30)
      .map((slot) => ({ date: block.date, courtId: canonicalCourtId(block.courtId), slot, ownerType: "block", ownerId: block.id }))),
  ];
  const claimKey = (claim) => `${claim.date}|${claim.courtId}|${claim.slot}|${claim.ownerType}|${claim.ownerId}`;
  const expectedKeys = new Set(expected.map(claimKey));
  const allClaims = await SlotClaim.find();
  const stale = allClaims.filter((claim) => !expectedKeys.has(claimKey(claim)));
  if (stale.length) await SlotClaim.deleteMany({ _id: { $in: stale.map((claim) => claim._id) } });
  for (const claim of expected) {
    const existing = await SlotClaim.findOne({ date: claim.date, courtId: claim.courtId, slot: claim.slot });
    if (!existing) await SlotClaim.create(claim);
    else if (existing.ownerType !== claim.ownerType || existing.ownerId !== claim.ownerId) {
      throw new Error(`Conflicto de agenda previo en ${claim.date} ${claim.courtId} ${claim.slot}. Requiere revisión manual.`);
    }
  }
}
