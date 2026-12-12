import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { fixMojibakeDeep, containsMojibake } from './utils/fixEncoding.js';
import { sanitiseThemeFonts } from './utils/theme.js';

let isMongoConnected = false;

// 1. Admin Schema
const adminSchema = new mongoose.Schema({
  username: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  role: { type: String, default: 'admin' },
  name: { type: String, default: '' },
  auth_version: { type: Number, default: 0 },
  created_at: { type: Date, default: Date.now }
});

// 2. User Schema (Regular Customers)
const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, unique: true, required: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  phone: { type: String, default: '' },
  role: { type: String, default: 'user' },
  recent_views: { type: [String], default: [] },
  created_at: { type: Date, default: Date.now }
});

// 3. Site Content Schema (id: 'published' or 'draft')
const siteContentSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  data: { type: Object, required: true },
  updated_by: { type: String, default: 'admin' },
  updated_at: { type: Date, default: Date.now }
});

// 4. Media Schema
const mediaSchema = new mongoose.Schema({
  filename: { type: String, required: true },
  url: { type: String, required: true },
  mimetype: { type: String },
  size: { type: Number },
  alt_text: { type: String },
  data: { type: String },
  created_at: { type: Date, default: Date.now }
});

// 5. Revision History Schema
const revisionSchema = new mongoose.Schema({
  data: { type: Object, required: true },
  note: { type: String, default: '' },
  created_by: { type: String, default: 'admin' },
  created_at: { type: Date, default: Date.now }
});

// 6. Contact Inquiries Schema
const contactSubmissionSchema = new mongoose.Schema({
  name: { type: String, default: '' },
  phone: { type: String, default: '' },
  dates: { type: String, default: '' },
  homestay: { type: String, default: '' },
  guests: { type: Number, default: 1 },
  adults: { type: Number, default: 1 },
  child_ages: { type: [Number], default: [] },
  message: { type: String, default: '' },
  admin_note: { type: String, default: '' },
  notes: {
    type: [{
      id: { type: String },
      text: { type: String, default: '' },
      created_at: { type: Date, default: Date.now }
    }],
    default: []
  },
  created_at: { type: Date, default: Date.now }
});

const guestReviewSchema = new mongoose.Schema({
  author: { type: String, required: true, trim: true },
  location: { type: String, default: '', trim: true },
  stayName: { type: String, default: '' },
  staySlug: { type: String, default: '' },
  rating: { type: Number, min: 1, max: 5, default: 5 },
  text: { type: String, required: true, trim: true },
  image: { type: String, default: '' },
  created_at: { type: Date, default: Date.now }
});

// 7. Cart Item Schema
const cartItemSchema = new mongoose.Schema({
  user_id: { type: String, required: true, index: true },
  stay_slug: { type: String, required: true },
  stay_name: { type: String, required: true },
  room_name: { type: String, required: true },
  price_per_night: { type: Number, required: true },
  currency: { type: String, default: 'INR' },
  check_in: { type: String, required: true },
  check_out: { type: String, required: true },
  nights: { type: Number, required: true, default: 1 },
  guests: { type: Number, required: true, default: 1 },
  adults: { type: Number },
  child_ages: { type: [Number], default: [] },
  total_price: { type: Number, required: true },
  image: { type: String, default: '' },
  created_at: { type: Date, default: Date.now }
});

// 8. Booking Schema
const bookingSchema = new mongoose.Schema({
  booking_ref: { type: String, unique: true, required: true },
  user_id: { type: String, required: true, index: true },
  user_name: { type: String, required: true },
  user_email: { type: String, required: true },
  user_phone: { type: String, default: '' },
  stay_slug: { type: String, required: true },
  stay_name: { type: String, required: true },
  room_name: { type: String, required: true },
  image: { type: String, default: '' },
  check_in: { type: String, required: true },
  check_out: { type: String, required: true },
  nights: { type: Number, required: true, default: 1 },
  guests: { type: Number, required: true, default: 1 },
  adults: { type: Number },
  child_ages: { type: [Number], default: [] },
  price_per_night: { type: Number, required: true },
  total_amount: { type: Number, required: true },
  currency: { type: String, default: 'INR' },
  status: { type: String, default: 'confirmed' }, // 'confirmed', 'pending', 'cancelled'
  payment_status: { type: String, default: 'paid' }, // 'paid', 'pending', 'failed'
  razorpay_order_id: { type: String, default: '' },
  razorpay_payment_id: { type: String, default: '' },
  payment_mode: { type: String, default: 'razorpay' }, // 'razorpay' | 'simulation'
  created_at: { type: Date, default: Date.now }
});

// 9. Payment Schema
const paymentSchema = new mongoose.Schema({
  transaction_id: { type: String, unique: true, required: true },
  booking_ref: { type: String, required: true, index: true },
  booking_id: { type: String, required: true },
  user_id: { type: String, required: true, index: true },
  amount: { type: Number, required: true },
  currency: { type: String, default: 'INR' },
  payment_method: { type: String, default: 'Razorpay' },
  payment_status: { type: String, default: 'successful' }, // 'successful', 'pending', 'failed', 'refunded'
  razorpay_order_id: { type: String, default: '' },
  razorpay_payment_id: { type: String, default: '' },
  razorpay_signature: { type: String, default: '' },
  created_at: { type: Date, default: Date.now }
});

const MongoAdmin = mongoose.models.Admin || mongoose.model('Admin', adminSchema);
const MongoUser = mongoose.models.User || mongoose.model('User', userSchema);
const MongoSiteContent = mongoose.models.SiteContent || mongoose.model('SiteContent', siteContentSchema);
const MongoMedia = mongoose.models.Media || mongoose.model('Media', mediaSchema);
const MongoRevision = mongoose.models.Revision || mongoose.model('Revision', revisionSchema);
const MongoContactSubmission = mongoose.models.ContactSubmission || mongoose.model('ContactSubmission', contactSubmissionSchema);
const MongoGuestReview = mongoose.models.GuestReview || mongoose.model('GuestReview', guestReviewSchema);
const MongoCartItem = mongoose.models.CartItem || mongoose.model('CartItem', cartItemSchema);
const MongoBooking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
const MongoPayment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);

// In-Memory Storage for when MongoDB is offline
const memory = {
  admins: [],
  users: [],
  cartItems: [],
  bookings: [],
  payments: [],
  siteContent: new Map(),
  media: [],
  revisions: [],
  contactSubmissions: [],
  guestReviews: []
};

function wrapQuery(val) {
  const p = Promise.resolve(val);
  p.lean = function() {
    return wrapQuery(val ? JSON.parse(JSON.stringify(val)) : null);
  };
  p.select = function(fields) {
    if (!val) return wrapQuery(val);
    const filter = (item) => {
      const copy = { ...item };
      if (typeof fields === 'string' && fields.includes('-password')) {
        delete copy.password;
      }
      return copy;
    };
    const filtered = Array.isArray(val) ? val.map(filter) : filter(val);
    return wrapQuery(filtered);
  };
  p.sort = function(sortObj) {
    if (!Array.isArray(val) || !sortObj) return wrapQuery(val);
    const key = Object.keys(sortObj)[0];
    const dir = sortObj[key] === -1 ? -1 : 1;
    const sorted = [...val].sort((a, b) => {
      const vA = new Date(a[key]).getTime() || a[key] || 0;
      const vB = new Date(b[key]).getTime() || b[key] || 0;
      return (vA > vB ? 1 : vA < vB ? -1 : 0) * dir;
    });
    return wrapQuery(sorted);
  };
  p.limit = function(n) {
    if (!Array.isArray(val)) return wrapQuery(val);
    return wrapQuery(val.slice(0, n));
  };
  return p;
}

export const Admin = {
  findOne(query) {
    if (isMongoConnected) return MongoAdmin.findOne(query);
    const found = memory.admins.find(a => (query.username ? a.username.toLowerCase() === query.username.toLowerCase() : true));
    return wrapQuery(found ? { ...found } : null);
  },
  findById(id) {
    if (isMongoConnected) return MongoAdmin.findById(id);
    const found = memory.admins.find(a => a._id?.toString() === id?.toString());
    return wrapQuery(found ? { ...found } : null);
  },
  find(query) {
    if (isMongoConnected) return MongoAdmin.find(query);
    return wrapQuery(memory.admins.map(a => ({ ...a })));
  },
  async create(data) {
    if (isMongoConnected) return MongoAdmin.create(data);
    const doc = {
      _id: 'admin_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      ...data,
      created_at: new Date()
    };
    memory.admins.push(doc);
    return doc;
  },
  async updatePassword(id, passwordHash) {
    if (isMongoConnected) {
      return MongoAdmin.findByIdAndUpdate(id, {
        $set: { password: passwordHash },
        $inc: { auth_version: 1 }
      }, { new: true });
    }
    const admin = memory.admins.find((item) => item._id?.toString() === id?.toString());
    if (!admin) return null;
    admin.password = passwordHash;
    admin.auth_version = (admin.auth_version || 0) + 1;
    return { ...admin };
  },
  async findByIdAndDelete(id) {
    if (isMongoConnected) return MongoAdmin.findByIdAndDelete(id);
    const idx = memory.admins.findIndex(a => a._id?.toString() === id?.toString());
    if (idx !== -1) memory.admins.splice(idx, 1);
    return { success: true };
  }
};

export const User = {
  findOne(query) {
    if (isMongoConnected) return MongoUser.findOne(query);
    const found = memory.users.find(u => {
      if (query.email) return u.email?.toLowerCase() === query.email?.toLowerCase();
      if (query._id) return u._id?.toString() === query._id?.toString();
      return true;
    });
    return wrapQuery(found ? { ...found } : null);
  },
  findById(id) {
    if (isMongoConnected) return MongoUser.findById(id);
    const found = memory.users.find(u => u._id?.toString() === id?.toString());
    return wrapQuery(found ? { ...found } : null);
  },
  find(query) {
    if (isMongoConnected) return MongoUser.find(query);
    return wrapQuery(memory.users.map(u => ({ ...u })));
  },
  async create(data) {
    if (isMongoConnected) return MongoUser.create(data);
    const doc = {
      _id: 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      recent_views: [],
      role: 'user',
      ...data,
      created_at: new Date()
    };
    memory.users.push(doc);
    return doc;
  },
  async findByIdAndUpdate(id, update, options = {}) {
    if (isMongoConnected) return MongoUser.findByIdAndUpdate(id, update, options);
    const idx = memory.users.findIndex(u => u._id?.toString() === id?.toString());
    if (idx === -1) return null;
    memory.users[idx] = { ...memory.users[idx], ...update };
    return { ...memory.users[idx] };
  }
};

export const CartItem = {
  find(query = {}) {
    if (isMongoConnected) return MongoCartItem.find(query);
    const items = memory.cartItems.filter(item => {
      if (query.user_id && item.user_id?.toString() !== query.user_id?.toString()) return false;
      return true;
    });
    return wrapQuery(items.map(i => ({ ...i })));
  },
  findById(id) {
    if (isMongoConnected) return MongoCartItem.findById(id);
    const found = memory.cartItems.find(i => i._id?.toString() === id?.toString());
    return wrapQuery(found ? { ...found } : null);
  },
  async create(data) {
    if (isMongoConnected) return MongoCartItem.create(data);
    const doc = {
      _id: 'cart_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      ...data,
      created_at: new Date()
    };
    memory.cartItems.push(doc);
    return doc;
  },
  async findByIdAndUpdate(id, update, options = {}) {
    if (isMongoConnected) return MongoCartItem.findByIdAndUpdate(id, update, options);
    const idx = memory.cartItems.findIndex(i => i._id?.toString() === id?.toString());
    if (idx === -1) return null;
    memory.cartItems[idx] = { ...memory.cartItems[idx], ...update };
    return { ...memory.cartItems[idx] };
  },
  async findByIdAndDelete(id) {
    if (isMongoConnected) return MongoCartItem.findByIdAndDelete(id);
    const idx = memory.cartItems.findIndex(i => i._id?.toString() === id?.toString());
    if (idx !== -1) memory.cartItems.splice(idx, 1);
    return { success: true };
  },
  async deleteMany(query = {}) {
    if (isMongoConnected) return MongoCartItem.deleteMany(query);
    if (query.user_id) {
      memory.cartItems = memory.cartItems.filter(i => i.user_id?.toString() !== query.user_id?.toString());
    }
    return { acknowledged: true };
  }
};

export const Booking = {
  find(query = {}) {
    if (isMongoConnected) return MongoBooking.find(query);
    const items = memory.bookings.filter(b => {
      if (query.user_id && b.user_id?.toString() !== query.user_id?.toString()) return false;
      return true;
    });
    return wrapQuery(items.map(b => ({ ...b })));
  },
  findById(id) {
    if (isMongoConnected) return MongoBooking.findById(id);
    const found = memory.bookings.find(b => b._id?.toString() === id?.toString());
    return wrapQuery(found ? { ...found } : null);
  },
  findOne(query) {
    if (isMongoConnected) return MongoBooking.findOne(query);
    const found = memory.bookings.find(b => {
      if (query.booking_ref && b.booking_ref === query.booking_ref) return true;
      if (query.razorpay_order_id && b.razorpay_order_id === query.razorpay_order_id) return true;
      if (query._id && b._id === query._id) return true;
      return false;
    });
    return wrapQuery(found ? { ...found } : null);
  },
  async create(data) {
    if (isMongoConnected) return MongoBooking.create(data);
    const doc = {
      _id: 'book_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      currency: 'INR',
      status: 'confirmed',
      payment_status: 'paid',
      ...data,
      created_at: new Date()
    };
    memory.bookings.unshift(doc);
    return doc;
  },
  async findByIdAndUpdate(id, update, options = {}) {
    if (isMongoConnected) return MongoBooking.findByIdAndUpdate(id, update, options);
    const idx = memory.bookings.findIndex(b => b._id?.toString() === id?.toString());
    if (idx === -1) return null;
    memory.bookings[idx] = { ...memory.bookings[idx], ...update };
    return { ...memory.bookings[idx] };
  }
};

export const Payment = {
  find(query = {}) {
    if (isMongoConnected) return MongoPayment.find(query);
    const items = memory.payments.filter(p => {
      if (query.user_id && p.user_id?.toString() !== query.user_id?.toString()) return false;
      return true;
    });
    return wrapQuery(items.map(p => ({ ...p })));
  },
  findOne(query) {
    if (isMongoConnected) return MongoPayment.findOne(query);
    const found = memory.payments.find(p => {
      if (query.transaction_id && p.transaction_id === query.transaction_id) return true;
      if (query.booking_ref && p.booking_ref === query.booking_ref) return true;
      return false;
    });
    return wrapQuery(found ? { ...found } : null);
  },
  async create(data) {
    if (isMongoConnected) return MongoPayment.create(data);
    const doc = {
      _id: 'pay_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      payment_method: 'Razorpay',
      currency: 'INR',
      payment_status: 'successful',
      ...data,
      created_at: new Date()
    };
    memory.payments.unshift(doc);
    return doc;
  }
};

export const SiteContent = {
  findOne(query) {
    if (isMongoConnected) return MongoSiteContent.findOne(query);
    const doc = memory.siteContent.get(query.id);
    return wrapQuery(doc ? { ...doc } : null);
  },
  async findOneAndUpdate(query, update, options) {
    if (isMongoConnected) return MongoSiteContent.findOneAndUpdate(query, update, options);
    let doc = memory.siteContent.get(query.id);
    if (!doc) {
      doc = { id: query.id, _id: 'content_' + query.id };
    }
    if (update.data) doc.data = JSON.parse(JSON.stringify(update.data));
    if (update.updated_at) doc.updated_at = update.updated_at;
    if (update.updated_by) doc.updated_by = update.updated_by;
    memory.siteContent.set(query.id, doc);
    return doc;
  }
};

export const Media = {
  find(query) {
    if (isMongoConnected) return MongoMedia.find(query);
    return wrapQuery(memory.media.map(m => ({ ...m })));
  },
  findById(id) {
    if (isMongoConnected) return MongoMedia.findById(id);
    const found = memory.media.find(m => m._id?.toString() === id?.toString());
    return wrapQuery(found ? { ...found } : null);
  },
  findOne(query) {
    if (isMongoConnected) return MongoMedia.findOne(query);
    const found = memory.media.find(m => (query.filename ? m.filename === query.filename : true));
    return wrapQuery(found ? { ...found } : null);
  },
  async create(data) {
    if (isMongoConnected) return MongoMedia.create(data);
    const doc = {
      _id: 'media_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      ...data,
      created_at: new Date()
    };
    memory.media.unshift(doc);
    return doc;
  },
  async findByIdAndDelete(id) {
    if (isMongoConnected) return MongoMedia.findByIdAndDelete(id);
    const idx = memory.media.findIndex(m => m._id?.toString() === id?.toString());
    if (idx !== -1) memory.media.splice(idx, 1);
    return { success: true };
  }
};

export const Revision = {
  find(query) {
    if (isMongoConnected) return MongoRevision.find(query);
    return wrapQuery(memory.revisions.map(r => ({ ...r })));
  },
  findById(id) {
    if (isMongoConnected) return MongoRevision.findById(id);
    const found = memory.revisions.find(r => r._id?.toString() === id?.toString());
    return wrapQuery(found ? { ...found } : null);
  },
  async create(data) {
    if (isMongoConnected) return MongoRevision.create(data);
    const doc = {
      _id: 'rev_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      ...data,
      created_at: new Date()
    };
    memory.revisions.unshift(doc);
    return doc;
  }
};

export const ContactSubmission = {
  find(query) {
    if (isMongoConnected) return MongoContactSubmission.find(query);
    return wrapQuery(memory.contactSubmissions.map(c => ({ ...c })));
  },
  findById(id) {
    if (isMongoConnected) return MongoContactSubmission.findById(id);
    const found = memory.contactSubmissions.find(c => c._id?.toString() === id?.toString());
    return wrapQuery(found ? { ...found } : null);
  },
  async create(data) {
    if (isMongoConnected) return MongoContactSubmission.create(data);
    const doc = {
      _id: 'sub_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      ...data,
      created_at: new Date()
    };
    memory.contactSubmissions.unshift(doc);
    return doc;
  },
  async findByIdAndUpdate(id, update, options = {}) {
    if (isMongoConnected) return MongoContactSubmission.findByIdAndUpdate(id, update, options);
    const idx = memory.contactSubmissions.findIndex(c => c._id?.toString() === id?.toString());
    if (idx === -1) return null;
    memory.contactSubmissions[idx] = { ...memory.contactSubmissions[idx], ...update };
    return { ...memory.contactSubmissions[idx] };
  },
  async findByIdAndDelete(id) {
    if (isMongoConnected) return MongoContactSubmission.findByIdAndDelete(id);
    const idx = memory.contactSubmissions.findIndex(c => c._id?.toString() === id?.toString());
    if (idx === -1) return null;
    return memory.contactSubmissions.splice(idx, 1)[0];
  }
};

export const GuestReview = {
  find(query = {}) {
    if (isMongoConnected) return MongoGuestReview.find(query);
    return wrapQuery(memory.guestReviews.map((review) => ({ ...review })));
  },
  async create(data) {
    if (isMongoConnected) return MongoGuestReview.create(data);
    const doc = {
      _id: 'review_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      ...data,
      created_at: new Date()
    };
    memory.guestReviews.unshift(doc);
    return doc;
  },
  async findByIdAndDelete(id) {
    if (isMongoConnected) return MongoGuestReview.findByIdAndDelete(id);
    const idx = memory.guestReviews.findIndex((review) => review._id?.toString() === id?.toString());
    if (idx === -1) return null;
    return memory.guestReviews.splice(idx, 1)[0];
  }
};

/**
 * Repairs any Windows-1252 mojibake already persisted in MongoDB so that
 * legacy records render as clean English text instead of garbled symbols.
 */
async function repairStoredEncoding() {
  try {
    const siteContents = await MongoSiteContent.find({});
    let repairedContent = 0;
    for (const doc of siteContents) {
      if (!containsMojibake(doc.data)) continue;
      await MongoSiteContent.updateOne({ _id: doc._id }, { $set: { data: fixMojibakeDeep(doc.data) } });
      repairedContent += 1;
    }

    const revisions = await MongoRevision.find({});
    let repairedRevisions = 0;
    for (const doc of revisions) {
      if (!containsMojibake(doc.data)) continue;
      await MongoRevision.updateOne({ _id: doc._id }, { $set: { data: fixMojibakeDeep(doc.data) } });
      repairedRevisions += 1;
    }

    if (repairedContent || repairedRevisions) {
      console.log(`[MongoDB] Repaired garbled characters in ${repairedContent} site content document(s) and ${repairedRevisions} revision(s).`);
    }
  } catch (err) {
    console.warn('[MongoDB] Character repair skipped:', err.message);
  }
}

/**
 * Normalises legacy USD pricing records to INR so the whole site quotes rupees.
 */
async function normaliseStoredCurrency() {
  try {
    const siteContents = await MongoSiteContent.find({});
    let repairedContent = 0;
    for (const doc of siteContents) {
      const homestays = doc.data?.homestays;
      if (!Array.isArray(homestays)) continue;
      let changed = false;
      for (const stay of homestays) {
        if (stay && stay.currency !== 'INR') {
          stay.currency = 'INR';
          changed = true;
        }
      }
      if (!changed) continue;
      await MongoSiteContent.updateOne({ _id: doc._id }, { $set: { data: doc.data } });
      repairedContent += 1;
    }

    const [cart, booking, payment] = await Promise.all([
      MongoCartItem.updateMany({ currency: { $ne: 'INR' } }, { $set: { currency: 'INR' } }),
      MongoBooking.updateMany({ currency: { $ne: 'INR' } }, { $set: { currency: 'INR' } }),
      MongoPayment.updateMany({ currency: { $ne: 'INR' } }, { $set: { currency: 'INR' } })
    ]);

    const total = repairedContent + (cart.modifiedCount || 0) + (booking.modifiedCount || 0) + (payment.modifiedCount || 0);
    if (total) {
      console.log(`[MongoDB] Normalised pricing currency to INR across ${total} record(s).`);
    }
  } catch (err) {
    console.warn('[MongoDB] Currency normalisation skipped:', err.message);
  }
}

/**
 * Replaces any serif font stack stored in the theme with the site's sans-serif
 * defaults, so persisted content can never reintroduce a serif typeface.
 */
async function normaliseStoredFonts() {
  try {
    let repaired = 0;

    const siteContents = await MongoSiteContent.find({});
    for (const doc of siteContents) {
      if (!doc.data?.theme) continue;
      const theme = sanitiseThemeFonts(doc.data.theme);
      if (theme.fontFamily === doc.data.theme.fontFamily && theme.displayFont === doc.data.theme.displayFont) continue;
      await MongoSiteContent.updateOne({ _id: doc._id }, { $set: { data: { ...doc.data, theme } } });
      repaired += 1;
    }

    const revisions = await MongoRevision.find({});
    for (const doc of revisions) {
      if (!doc.data?.theme) continue;
      const theme = sanitiseThemeFonts(doc.data.theme);
      if (theme.fontFamily === doc.data.theme.fontFamily && theme.displayFont === doc.data.theme.displayFont) continue;
      await MongoRevision.updateOne({ _id: doc._id }, { $set: { data: { ...doc.data, theme } } });
      repaired += 1;
    }

    if (repaired) {
      console.log(`[MongoDB] Normalised theme fonts to sans-serif in ${repaired} document(s).`);
    }
  } catch (err) {
    console.warn('[MongoDB] Font normalisation skipped:', err.message);
  }
}

async function updateStoredCallToActionText() {
  const siteContents = await MongoSiteContent.find({ id: { $in: ['published', 'draft'] } });
  let updated = 0;

  for (const doc of siteContents) {
    const data = doc.data;
    let changed = false;

    if (data?.navigation?.ctaText === 'Book Your Stay') {
      data.navigation.ctaText = 'Plan Your Stay';
      changed = true;
    }
    if (data?.homepage?.hero?.primaryButtonText === 'Book Your Stay') {
      data.homepage.hero.primaryButtonText = 'Plan Your Stay';
      changed = true;
    }
    if (data?.homepage?.contactSection?.heading === 'Book Your Hill Stay') {
      data.homepage.contactSection.heading = 'Plan Your Stay';
      changed = true;
    }

    if (!changed) continue;
    await MongoSiteContent.updateOne({ _id: doc._id }, { $set: { data } });
    updated += 1;
  }

  if (updated) {
    console.log(`[MongoDB] Updated booking call-to-action text in ${updated} saved site content document(s).`);
  }
}

async function updateStoredWelcomePopupCopy() {
  const previousDescription = 'Find your quiet corner in the Kalimpong hills. Stay with welcoming local hosts, wake to mountain views, and take each day at your own pace.';
  const previousHighlights = [
    'Scenic mountain views',
    'Authentic homestay experience',
    'Comfortable accommodation',
    'Peaceful surroundings',
    'Family-friendly',
    'Perfect for couples and groups',
  ];
  const description = 'Escape to the quiet hills of Kalimpong. Enjoy warm local hospitality, restful rooms, and unhurried days surrounded by mountain scenery.';
  const highlights = [
    'Thoughtfully hosted stays in the hills',
    'Peaceful rooms with scenic surroundings',
    'Warm hospitality from local hosts',
    'Regional meals and local experiences',
    'Village trails and nearby viewpoints',
    'Comfortable for couples, families, and friends',
  ];
  const siteContents = await MongoSiteContent.find({ id: { $in: ['published', 'draft'] } });
  let updated = 0;

  for (const doc of siteContents) {
    const popup = doc.data?.homepage?.welcomePopup;
    if (!popup) continue;

    let changed = false;
    if (popup.description === previousDescription) {
      popup.description = description;
      changed = true;
    }
    if (
      Array.isArray(popup.highlights) &&
      popup.highlights.length === previousHighlights.length &&
      popup.highlights.every((item, index) => item === previousHighlights[index])
    ) {
      popup.highlights = highlights;
      changed = true;
    }
    if (!changed) continue;

    await MongoSiteContent.updateOne({ _id: doc._id }, { $set: { data: doc.data } });
    updated += 1;
  }

  if (updated) {
    console.log(`[MongoDB] Updated default welcome popup copy in ${updated} saved site content document(s).`);
  }
}

export async function connectDb() {
  const uri = process.env.MONGODB_URI;
  const allowEphemeralStore = process.env.ALLOW_EPHEMERAL_DB === 'true' && process.env.NODE_ENV !== 'production';
  const uriDatabaseName = uri?.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/)?.[1]?.trim();
  const databaseName = process.env.MONGODB_DB_NAME?.trim() || uriDatabaseName || 'samthar_db';

  if ((!uri || !uri.trim()) && !allowEphemeralStore) {
    throw new Error('MONGODB_URI is required. Set ALLOW_EPHEMERAL_DB=true only for temporary local development.');
  }

  if (uri && uri.trim()) {
    try {
      mongoose.set('bufferCommands', false);
      await mongoose.connect(uri.trim(), { serverSelectionTimeoutMS: 5000, dbName: databaseName });
      isMongoConnected = true;
      console.log(`[MongoDB] Connected to persistent database "${mongoose.connection.name}" successfully.`);

      const existingAdmin = await MongoAdmin.findOne({ username: 'admin' }).select('_id').lean();
      console.info(`[MongoDB] First-admin lookup: database=${mongoose.connection.name} adminRecordFound=${Boolean(existingAdmin)}`);
      if (!existingAdmin) {
        const defaultPassword = process.env.ADMIN_PASSWORD;
        const passwordDiagnostics = logAdminPasswordDiagnostics();
        if (!passwordDiagnostics.configured || !defaultPassword || defaultPassword.length < 12) {
          throw new Error('Set a unique ADMIN_PASSWORD of at least 12 characters before initializing the first administrator.');
        }
        const hashedPassword = await bcrypt.hash(defaultPassword, 10);
        await MongoAdmin.create({
          username: 'admin',
          password: hashedPassword,
          role: 'admin',
          name: 'Super Administrator'
        });
        console.log('[MongoDB] Created default administrator: admin');
      }

      const publishedContent = await MongoSiteContent.findOne({ id: 'published' });
      if (!publishedContent) {
        const defaultData = getDefaultSiteData();
        await MongoSiteContent.create({ id: 'published', data: defaultData, updated_by: 'system_init' });
        await MongoSiteContent.create({ id: 'draft', data: defaultData, updated_by: 'system_init' });
        await MongoRevision.create({ data: defaultData, note: 'Initial default setup', created_by: 'system_init' });
        console.log('[MongoDB] Seeded default published, draft and base revision in MongoDB.');
      }
      await repairStoredEncoding();
      await normaliseStoredCurrency();
      await normaliseStoredFonts();
      await updateStoredCallToActionText();
      await updateStoredWelcomePopupCopy();
      return;
    } catch (err) {
      if (mongoose.connection.readyState === 1) {
        // A connected database with a failed seed/migration is an application error,
        // not a reason to switch to volatile storage.
        isMongoConnected = true;
        throw err;
      }
      if (!allowEphemeralStore) {
        isMongoConnected = false;
        throw new Error(`MongoDB is unavailable; refusing to start with temporary storage because admin accounts would be lost on restart. ${err.message}`);
      }
      console.warn('[MongoDB] Connection failed, using in-memory store:', err.message);
      isMongoConnected = false;
    }
  }

  console.log('[AI Studio] Initializing resilient in-memory store for Samthar...');
  const defaultPassword = process.env.ADMIN_PASSWORD;
  const passwordDiagnostics = logAdminPasswordDiagnostics();
  if (!passwordDiagnostics.configured || !defaultPassword || defaultPassword.length < 12) {
    throw new Error('Set ADMIN_PASSWORD to a unique value of at least 12 characters before using the temporary admin store.');
  }
  const hashedPassword = await bcrypt.hash(defaultPassword, 10);
  memory.admins = [
    {
      _id: 'admin_default',
      username: 'admin',
      password: hashedPassword,
      role: 'admin',
      name: 'Super Administrator',
      created_at: new Date()
    }
  ];

  // Seed sample verified traveler account for immediate demonstration
  const userPassword = await bcrypt.hash('password123', 10);
  const sampleUserId = 'user_traveler_101';
  memory.users = [
    {
      _id: sampleUserId,
      name: 'Rohan Sharma',
      email: 'traveler@samthar.com',
      password: userPassword,
      phone: '+91 98765 43210',
      role: 'user',
      recent_views: ['samthar-hill-stay', 'suviksha-homestay'],
      created_at: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    }
  ];

  // Seed sample booking & payment for the traveler
  const sampleBookingRef = 'ST-829104-M9K';
  const sampleBookingId = 'book_sample_01';
  const sampleTxnId = 'pay_RzP91823901';

  memory.bookings = [
    {
      _id: sampleBookingId,
      booking_ref: sampleBookingRef,
      user_id: sampleUserId,
      user_name: 'Rohan Sharma',
      user_email: 'traveler@samthar.com',
      user_phone: '+91 98765 43210',
      stay_slug: 'samthar-hill-stay',
      stay_name: 'SAMTHAR Hill-Stay',
      room_name: 'Forest Suite',
      image: 'https://thepinegetaways.com/images/homestays/mairung.jpg',
      check_in: '2026-11-10',
      check_out: '2026-11-13',
      nights: 3,
      guests: 2,
      price_per_night: 112,
      total_amount: 336,
      currency: 'INR',
      status: 'confirmed',
      payment_status: 'paid',
      razorpay_order_id: 'order_samp_91023',
      razorpay_payment_id: sampleTxnId,
      created_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
    }
  ];

  memory.payments = [
    {
      _id: 'pay_sample_01',
      transaction_id: sampleTxnId,
      booking_ref: sampleBookingRef,
      booking_id: sampleBookingId,
      user_id: sampleUserId,
      amount: 336,
      currency: 'INR',
      payment_method: 'Razorpay UPI',
      payment_status: 'successful',
      razorpay_order_id: 'order_samp_91023',
      razorpay_payment_id: sampleTxnId,
      razorpay_signature: 'verified_sig_sample',
      created_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
    }
  ];

  const defaultData = getDefaultSiteData();
  memory.siteContent.set('published', {
    id: 'published',
    _id: 'content_published',
    data: defaultData,
    updated_by: 'system_init',
    updated_at: new Date()
  });
  memory.siteContent.set('draft', {
    id: 'draft',
    _id: 'content_draft',
    data: defaultData,
    updated_by: 'system_init',
    updated_at: new Date()
  });
  memory.revisions = [
    {
      _id: 'rev_default',
      data: defaultData,
      note: 'Initial default setup',
      created_by: 'system_init',
      created_at: new Date()
    }
  ];
  console.log('[AI Studio] In-memory store ready. Default traveler account: traveler@samthar.com / password123');
}

export function getAdminPasswordDiagnostics(value = process.env.ADMIN_PASSWORD) {
  const configured = typeof value === 'string';
  return {
    configured,
    characterLength: configured ? Array.from(value).length : 0
  };
}

function logAdminPasswordDiagnostics() {
  const diagnostics = getAdminPasswordDiagnostics();
  console.info(`[Config] ADMIN_PASSWORD configured=${diagnostics.configured} characterLength=${diagnostics.characterLength}`);
  return diagnostics;
}

export function getPersistenceStatus() {
  return isMongoConnected ? 'mongodb' : 'ephemeral';
}

export function getDefaultSiteData() {
  return {
    theme: {
      primaryColor: '#10281e',
      primaryDark: '#0b1d15',
      accentGold: '#caa34b',
      accentGoldHover: '#d8b85e',
      backgroundColor: '#faf8f1',
      textColor: '#1b2b22',
      fontFamily: 'Inter, sans-serif',
      displayFont: 'DM Sans, system-ui, sans-serif',
      borderRadius: '20px',
      buttonRadius: '10px'
    },
    seo: {
      siteTitle: 'Samthar Hill-Stay | Peaceful Mountain Homestays in Kalimpong',
      metaDescription: 'A peaceful village homestay nestled among pine forests with emerald valley views in Kalimpong, West Bengal.',
      ogImage: 'https://images.unsplash.com/photo-1615751440098-f4ae06aa209e?auto=format&fit=crop&w=2200&q=85',
      canonicalUrl: 'https://samthar.com',
      keywords: 'Kalimpong homestay, Samthar, hill stay, mountain retreat, West Bengal tourism, Darjeeling, offbeat travel'
    },
    contact: {
      phone: '+91 98046 00910',
      phoneLink: '+919804600910',
      whatsapp: '+91 98046 00910',
      whatsappLink: 'https://wa.me/919804600910',
      email: 'stay@samtharhillstay.com',
      instagram: '@samthar',
      facebookLink: 'https://www.facebook.com/share/1eZpgmQ2DU/',
      instagramLink: 'https://www.instagram.com/samtharhillstay?fqnt=MXE3Y25oOTE1cHlkdA==',
      location: 'Kalimpong District, West Bengal',
      address: 'Mairung, Kalimpong Hills, West Bengal 734301',
      brochureUrl: '/samthar-brochure.pdf'
    },
    discount: {
      enabled: false,
      percent: 0
    },
    navigation: {
      logoText: 'Samthar',
      logoSubtitle: 'Kalimpong · West Bengal',
      logoImage: '/samthar-mark.svg?v=2',
      ctaText: 'Plan Your Stay',
      ctaLink: '/#contact',
      links: [
        { label: 'Home', to: '/#home', visible: true },
        { label: 'Homestays', to: '/#homestays', visible: true },
        { label: 'Experiences', to: '/#experiences', visible: true },
        { label: 'Explore', to: '/#explore', visible: true },
        { label: 'Gallery', to: '/#gallery', visible: true },
        { label: 'Contact', to: '/#contact', visible: true }
      ]
    },
    footer: {
      aboutText: 'A peaceful mountain stay in an offbeat village in Kalimpong. Come for the views, stay for the slower rhythm of the hills.',
      copyrightText: '© 2026 Samthar. All rights reserved.',
      tagline: 'Made for slower days in the hills ✦',
      exploreLinks: [
        { label: 'Home', href: '/#home' },
        { label: 'Homestays', href: '/homestays' },
        { label: 'Experiences', href: '/#experiences' },
        { label: 'Explore', href: '/#explore' },
        { label: 'Gallery', href: '/gallery' },
        { label: 'Reviews', href: '/reviews' },
        { label: 'Blogs', href: '/blogs' },
        { label: 'Food & Dining', href: '/#food' },
        { label: 'Contact', href: '/contact' },
        { label: 'My Dashboard', href: '/dashboard' },
        { label: 'Login', href: '/login' },
        { label: 'Sign Up', href: '/signup' }
      ],
      destinations: ['Darjeeling', 'Sikkim', 'Silk Route', 'Kalimpong Town', 'Lava & Rishyap']
    },
    homepage: {
      sectionsOrder: ['hero', 'welcomePopup', 'stays', 'reasons', 'experiences', 'destinations', 'clusters', 'gallery', 'reviews', 'contactPage', 'contact'],
      hero: {
        visible: true,
        tagline: 'OFFBEAT KALIMPONG · SLOW RETREATS',
        title: 'Calm hillside stays shaped for slower days and mountain mornings.',
        subtitle: 'Breathe in pine forest air, savor home-cooked Himalayan recipes, and take in rolling cloudscapes from handcrafted hillside verandas.',
        primaryButtonText: 'Plan Your Stay',
        primaryButtonLink: '#contact',
        secondaryButtonText: 'Explore Homestays',
        secondaryButtonLink: '#homestays',
        images: [
          'https://images.unsplash.com/photo-1615751440098-f4ae06aa209e?auto=format&fit=crop&w=2200&q=85',
          'https://images.unsplash.com/photo-1763480005970-2eb7653864ce?auto=format&fit=crop&w=2200&q=85',
          'https://images.unsplash.com/photo-1756745887664-cb38d43cc1b0?auto=format&fit=crop&w=2200&q=85',
          'https://images.unsplash.com/photo-1765871319901-0aaafe3f1a2a?auto=format&fit=crop&w=2200&q=85',
          'https://images.unsplash.com/photo-1698235933866-83c6dadeff6d?auto=format&fit=crop&w=2200&q=85'
        ]
      },
      reasons: {
        visible: true,
        heading: 'Why travellers love staying with us',
        subheading: 'Crafted with care, nature, and slow mountain comfort.',
        items: [
          { title: 'Wide-open views and quiet village stays', desc: 'Enjoy forested slopes, rolling ridges and peaceful village surroundings, with room to slow down and feel at home.' },
          { title: 'An easy journey with plenty to explore', desc: 'Reach us from NJP, Bagdogra or Siliguri, then use your stay as a relaxed base for Kalimpong, Sikkim and the Silk Route.' },
          { title: 'Personal care that feels like home', desc: 'Settle into a comfortable stay for couples, families or groups, with home-cooked meals and a warm welcome from local hosts.' }
        ]
      },
      experiences: {
        visible: true,
        heading: 'Curated Hill Experiences',
        subheading: 'Moments to remember across forests, tea gardens, and mountain trails.',
        items: [
          { number: '01', title: 'Mountain mornings', desc: 'Take in the shifting clouds with a cup of tea and a view from the porch.', image: 'https://thepinegetaways.com/images/gallery/experiences-couple-sunrise.jpg', alt: 'Sunrise over the mountains' },
          { number: '02', title: 'Nature escapes', desc: 'Find pine trails, waterfalls and quiet village walks close to your stay.', image: 'https://thepinegetaways.com/images/gallery/views-changey-falls.jpg', alt: 'Changey Falls among the hills' },
          { number: '03', title: 'Scenic photography', desc: 'Catch prayer flags, terraced hills and changing light across the mountains.', image: 'https://thepinegetaways.com/images/gallery/views-kanchenjunga.jpg', alt: 'Kanchenjunga mountain view' },
          { number: '04', title: 'Local food', desc: 'Share fresh, home-cooked meals shaped by the ingredients and recipes of the hills.', image: 'https://thepinegetaways.com/images/gallery/food-generous-spread.jpg', alt: 'A spread of home-cooked food' },
          { number: '05', title: 'Road trips', desc: 'Arrange a local vehicle for day trips towards the Silk Route and Sikkim.', image: 'https://thepinegetaways.com/images/destinations/silk-route.jpg', alt: 'Scenic Silk Route mountain road' },
          { number: '06', title: 'Slow living', desc: 'Leave room in the day for a view, a conversation and a little more rest.', image: 'https://thepinegetaways.com/images/gallery/experiences-porch-chat.jpg', alt: 'A relaxed conversation on the porch' }
        ]
      },
      destinations: {
        visible: true,
        heading: 'Day Trips & Nearby Excursions',
        subheading: 'Explore scenic routes, ancient monasteries, and historic trails.',
        items: [
          {
            name: 'Darjeeling',
            desc: 'Tea country, heritage streets and Himalayan panoramas make this a rewarding day out.',
            image: 'https://thepinegetaways.com/images/destinations/darjeeling.jpg',
            tags: ['Tea gardens', 'Himalayan views', 'Heritage']
          },
          {
            name: 'Sikkim',
            desc: 'Travel towards monasteries, high mountain scenery and a distinct local culture.',
            image: 'https://thepinegetaways.com/images/destinations/sikkim.jpg',
            tags: ['Monasteries', 'Local culture', 'Mountain roads']
          },
          {
            name: 'Silk Route',
            desc: 'Follow a historic mountain road through cloud-level villages and expansive views.',
            image: 'https://thepinegetaways.com/images/destinations/silk-route.jpg',
            tags: ['Scenic drives', 'Adventure', 'Nature']
          }
        ]
      },
      clusters: {
        visible: true,
        heading: 'Attraction Clusters',
        subheading: 'Key viewpoints, heritage landmarks, and valleys across North Bengal.',
        clusters: [
          { title: 'Kalimpong', spots: ['Deolo Hill', 'Durpin Dara', 'Durpin Monastery', 'Mangal Dham', "Dr. Graham's Homes", 'Cactus and Orchid Nurseries', 'Morgan House', 'Lovers Meet View Point'] },
          { title: 'Pedong and Silk Route', spots: ['Damsang Fort', 'Sangchen Dorjee Monastery', 'Rishi Khola', 'Sillery Gaon', 'Icchey Gaon', 'Ramdhura'] },
          { title: 'Lava and Neora Valley', spots: ['Lava Monastery', 'Neora Valley National Park', 'Kolakham', 'Changey Falls', 'Loleygaon', 'Canopy Walk', 'Jhandi Dara', 'Rishop / Tiffin Dara', 'Rachela Pass'] },
          { title: 'Scenic getaways', spots: ['Teesta Valley', 'Samthar', 'Tinchuley', 'Kaffergaon'] },
          { title: 'Zuluk and Old Silk Route', spots: ['Rongli', 'Zuluk', 'Nathang Valley', 'Silent Valley'] }
        ]
      },
      gallerySection: {
        visible: true,
        heading: 'Moments from the Hills',
        subheading: 'Glances into our rooms, food, mountain view decks, and trails.',
        items: [
          { title: 'The Kanchenjunga range', type: 'Views', image: 'https://thepinegetaways.com/images/gallery/views-kanchenjunga.jpg' },
          { title: 'A quiet guest room', type: 'Rooms', image: 'https://thepinegetaways.com/images/gallery/rooms-blue-floral.jpg' },
          { title: 'A generous homemade spread', type: 'Food', image: 'https://thepinegetaways.com/images/gallery/food-generous-spread.jpg' },
          { title: 'A slow sunrise together', type: 'Experiences', image: 'https://thepinegetaways.com/images/gallery/experiences-couple-sunrise.jpg' },
          { title: 'Peaks above the clouds', type: 'Views', image: 'https://thepinegetaways.com/images/gallery/views-clouds.jpg' },
          { title: 'A warm twin-bed room', type: 'Rooms', image: 'https://thepinegetaways.com/images/gallery/rooms-twin-bed.jpg' },
          { title: 'Tea by the campfire', type: 'Food', image: 'https://thepinegetaways.com/images/gallery/food-evening-tea.jpg' },
          { title: 'Forest birdwatching', type: 'Experiences', image: 'https://thepinegetaways.com/images/gallery/experiences-birdwatching.jpg' },
          { title: 'Changey Falls', type: 'Views', image: 'https://thepinegetaways.com/images/gallery/views-changey-falls.jpg' },
          { title: 'A bright single room', type: 'Rooms', image: 'https://thepinegetaways.com/images/gallery/rooms-vibrant-single.jpg' },
          { title: 'Grilled skewers', type: 'Food', image: 'https://thepinegetaways.com/images/gallery/food-grilled-skewers.jpg' },
          { title: 'Porch time in Pradhan Gaon', type: 'Experiences', image: 'https://thepinegetaways.com/images/gallery/experiences-porch-chat.jpg' }
        ]
      },
      welcomePopup: {
        visible: true,
        kicker: 'Welcome',
        title: 'Samthar Hillstay',
        tagline: 'YOUR HOME ABOVE THE HILLS',
        description: 'Escape to the quiet hills of Kalimpong. Enjoy warm local hospitality, restful rooms, and unhurried days surrounded by mountain scenery.',
        highlights: [
          'Thoughtfully hosted stays in the hills',
          'Peaceful rooms with scenic surroundings',
          'Warm hospitality from local hosts',
          'Regional meals and local experiences',
          'Village trails and nearby viewpoints',
          'Comfortable for couples, families, and friends',
        ],
        primaryButtonText: 'Explore Homestays',
        primaryButtonLink: '/#homestays',
        secondaryButtonText: 'Maybe later',
        logo: '/favicon.png',
      },
    },
    homestays: [
      {
        slug: 'samthar-hill-stay',
        name: 'SAMTHAR Hill-Stay',
        location: 'Mairung, Kalimpong',
        tagline: 'A luxury hill stay nestled among pine forests with emerald valley views.',
        description: 'An intimate homestay with handcrafted rooms, refined local cuisine, and slow mornings surrounded by greenery.',
        detail: 'Ideal for slow weekends, family escapes, and unhurried mornings with tea, clouds, and forest air.',
        mainImage: 'https://thepinegetaways.com/images/homestays/mairung.jpg',
        gallery: [
          'https://thepinegetaways.com/images/gallery/views-kanchenjunga.jpg',
          'https://thepinegetaways.com/images/gallery/rooms-blue-floral.jpg',
          'https://thepinegetaways.com/images/gallery/food-generous-spread.jpg',
          'https://thepinegetaways.com/images/gallery/experiences-couple-sunrise.jpg'
        ],
        points: ['Quiet mountain village setting', 'Cloud views from the property', 'Camping and bonfire on request', 'Welcoming for couples and families'],
        amenities: ['Private balconies', 'Fireplace seating', 'Organic breakfast', 'Guided forest walk'],
        attractions: ['Tea plantations', 'Sunrise viewpoints', 'Local spice market', 'Birdwatching trails'],
        priceStarting: 112,
        currency: 'INR',
        priceLabel: 'per night',
        badge: 'Popular Choice',
        rooms: [
          { name: 'Forest Suite', description: 'A luxury suite with woven fabrics, views over cedar trees, and a private terrace.', price: 112 },
          { name: 'River View Suite', description: 'Soft-light interiors, open-air bathroom, and quiet river sounds after sundown.', price: 128 }
        ],
        contact: {
          phone: '+91 98046 00910',
          email: 'stay@samtharhillstay.com',
          whatsapp: '+91 98046 00910',
          address: 'Mairung, Kalimpong Hills, West Bengal'
        }
      },
      {
        slug: 'suviksha-homestay',
        name: 'Suviksha Homestay',
        location: 'Damsang Valley, Kalimpong',
        tagline: 'A warm homestay on a green plateau with calm mountain views.',
        description: 'A cozy hideaway for travelers seeking calm, local homestyle dining, and slow afternoons beneath cedar canopies.',
        detail: 'Best for travellers who want a quieter hill stay with open views, easy mornings, and room to unwind.',
        mainImage: 'https://thepinegetaways.com/images/homestays/damsang-valley.png',
        gallery: [
          'https://thepinegetaways.com/images/gallery/views-clouds.jpg',
          'https://thepinegetaways.com/images/gallery/rooms-twin-bed.jpg',
          'https://thepinegetaways.com/images/gallery/food-evening-tea.jpg'
        ],
        points: ['Valley-facing rooms', 'Open lawn with mountain views', 'Sunrise and sunset outlooks', 'Quiet natural surroundings'],
        amenities: ['Heated floors', 'Evening tea service', 'Private garden', 'Guided village walk'],
        attractions: ['Local pottery village', 'Canyon overlooks', 'Herbal spa treatments', 'Sunset ridge'],
        priceStarting: 98,
        currency: 'INR',
        priceLabel: 'per night',
        badge: 'Valley Vista',
        rooms: [
          { name: 'Meadow Room', description: 'A spacious suite with handcrafted wood furniture and natural light throughout.', price: 98 },
          { name: 'Terrace Room', description: 'Private terrace and refined details designed for couples and quiet recollection.', price: 104 }
        ],
        contact: {
          phone: '+91 98046 00910',
          email: 'hello@suvikshahomestay.com',
          whatsapp: '+91 98046 00910',
          address: 'Damsang Valley, Kalimpong, West Bengal'
        }
      },
      {
        slug: 'asher-homestay',
        name: 'Asher Homestay',
        location: 'Pradhan Gaon, Kalimpong',
        tagline: 'A premium homestay with sweeping cedar vistas and mountain calm.',
        description: 'A calm retreat surrounded by lush hills, pine forests, and serene valley views.',
        detail: 'A cozy base for nature lovers, short getaways, and golden-hour walks through the hills and nearby viewpoints.',
        mainImage: 'https://thepinegetaways.com/images/homestays/pradhan-gaon.jpg',
        gallery: [
          'https://thepinegetaways.com/images/gallery/views-changey-falls.jpg',
          'https://thepinegetaways.com/images/gallery/rooms-wood-paneled.jpg',
          'https://thepinegetaways.com/images/gallery/experiences-bonfire.jpg'
        ],
        points: ['A cozy village experience', 'Forest all around', 'Close to Duka Falls', 'A restful weekend base'],
        amenities: ['Private cedar deck', 'Wood stove heating', 'Himalayan breakfast', 'Forest trail access'],
        attractions: ['Duka Falls', 'Pine Ridge walk', 'Monastery view point'],
        priceStarting: 105,
        currency: 'INR',
        priceLabel: 'per night',
        badge: 'Peaceful Retreat',
        rooms: [
          { name: 'Cloud Suite', description: 'A high-floor suite with panoramic glazing, private lounge, and soft mountain fiber bedding.', price: 105 },
          { name: 'Pine Haven', description: 'Cozy wood-lined room looking straight into tall pine canopies.', price: 118 }
        ],
        contact: {
          phone: '+91 98046 00910',
          email: 'stay@asherhomestay.com',
          whatsapp: '+91 98046 00910',
          address: 'Pradhan Gaon, Kalimpong, West Bengal'
        }
      }
    ]
  ,
  contactPage: {
    visible: true,
    kicker: 'Contact',
    title: 'Let\'s plan your homestay escape.',
    subtitle: 'Tell us your travel dates, party size, and preferences, and we will help craft a calm mountain retreat experience.',
    contactsHeading: 'Homestay contacts',
    messageUsHeading: 'Message us',
    messageUsTitle: 'Book the right homestay',
    messageUsDescription: 'Tell us which stay you prefer and we will connect you to the right host and package.',
    messageUsButtonText: 'Browse homestays',
    messageUsButtonLink: '/homestays',
  }
};
}
