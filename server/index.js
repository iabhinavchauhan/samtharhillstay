import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import crypto from 'crypto';
import Razorpay from 'razorpay';

import {
  connectDb,
  Admin,
  User,
  CartItem,
  Booking,
  Payment,
  SiteContent,
  Media,
  Revision,
  ContactSubmission,
  GuestReview,
  getDefaultSiteData,
  getPersistenceStatus
} from './db.js';
import { sanitiseContentFonts } from './utils/theme.js';
import { describeRazorpayError, validateRazorpayCredentials, cleanCredential, razorpaySetupInstructions, checkRazorpayCredentials } from './utils/razorpay.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_FILE = path.join(__dirname, '.env');

// Load the server's local file independently of the working directory. Render
// injects its environment values before startup; dotenv's default behavior
// preserves those values rather than replacing them with file contents.
dotenv.config({ path: ENV_FILE, override: false });

export const app = express();
const PORT = parseInt(process.env.PORT, 10) || 3000;
const JWT_SECRET = process.env.JWT_SECRET?.trim() || (process.env.NODE_ENV === 'production' ? '' : 'local-development-only-jwt-secret-change-before-deploy');
export function assertJwtSecret(secret, environment = process.env.NODE_ENV) {
  if (environment === 'production' && secret.length < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 characters before starting in production.');
  }
}
assertJwtSecret(JWT_SECRET);

let RAZORPAY_KEY_ID = cleanCredential(process.env.RAZORPAY_KEY_ID);
let RAZORPAY_KEY_SECRET = cleanCredential(process.env.RAZORPAY_KEY_SECRET);
let razorpayCredentialProblems = [];
let razorpayConfigured = false;
let razorpayInstance = null;

function configureRazorpay() {
  RAZORPAY_KEY_ID = cleanCredential(process.env.RAZORPAY_KEY_ID);
  RAZORPAY_KEY_SECRET = cleanCredential(process.env.RAZORPAY_KEY_SECRET);
  razorpayCredentialProblems = validateRazorpayCredentials(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET);
  razorpayConfigured = razorpayCredentialProblems.length === 0;
  razorpayInstance = null;

  if (razorpayConfigured) {
    try {
      razorpayInstance = new Razorpay({
        key_id: RAZORPAY_KEY_ID,
        key_secret: RAZORPAY_KEY_SECRET
      });
      console.log('[Razorpay] Initialized with live/test API keys.');
    } catch (err) {
      console.warn('[Razorpay] Initialization warning:', describeRazorpayError(err));
    }
  } else {
    console.warn(`[Razorpay] ${razorpaySetupInstructions(razorpayCredentialProblems)}`);
  }
}

configureRazorpay();

// Reload only local Razorpay settings in development. Never overwrite Render's
// injected database, administrator, or signing-secret configuration.
function watchEnvFile() {
  if (!fs.existsSync(ENV_FILE)) return;
  let reloadTimer = null;
  try {
    fs.watch(ENV_FILE, () => {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        try {
          const fileConfig = dotenv.parse(fs.readFileSync(ENV_FILE));
          for (const key of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET']) {
            if (Object.prototype.hasOwnProperty.call(fileConfig, key)) {
              process.env[key] = fileConfig[key];
            }
          }
          configureRazorpay();
          console.log('[Server] Reloaded local Razorpay configuration');
        } catch (err) {
          console.warn('[Server] Could not reload .env:', err.message);
        }
      }, 250);
    });
  } catch (err) {
    console.warn('[Server] Could not watch .env for changes:', err.message);
  }
}

if (!['test', 'production'].includes(process.env.NODE_ENV)) watchEnvFile();

// Central CORS configuration — registered once, before all routes and auth
// middleware, so OPTIONS preflight requests (including PATCH) succeed.
app.use(cors({
  origin: (origin, callback) => callback(null, true),
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept']
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static uploads directory
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Uploaded files are written to disk for fast local serving, but the host's
// disk can be ephemeral (e.g. Render free tier wipes it on restart/sleep).
// To make uploads permanent we also persist the bytes in MongoDB and serve
// from there whenever the disk copy is missing.
const MAX_INLINE_UPLOAD_BYTES = 15 * 1024 * 1024;

function readUploadAsBase64(filePath) {
  try {
    if (!fs.existsSync(filePath)) return '';
    const buffer = fs.readFileSync(filePath);
    if (buffer.length > MAX_INLINE_UPLOAD_BYTES) return '';
    return buffer.toString('base64');
  } catch {
    return '';
  }
}

app.get('/uploads/:filename', async (req, res) => {
  const filename = path.basename(req.params.filename || '');
  if (!filename) return res.status(404).json({ error: 'Not found.' });

  const diskPath = path.join(uploadsDir, filename);
  if (fs.existsSync(diskPath)) {
    return res.sendFile(diskPath);
  }

  try {
    const item = await Media.findOne({ filename }).lean();
    if (item && item.data) {
      const buffer = Buffer.from(item.data, 'base64');
      res.set('Content-Type', item.mimetype || 'application/octet-stream');
      res.set('Cache-Control', 'public, max-age=31536000, immutable');
      return res.send(buffer);
    }
  } catch (err) {
    console.warn('[Uploads] Could not read media from database:', err.message);
  }

  return res.status(404).json({ error: 'Media file not found.' });
});

// Multer Storage Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const safeName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9-_]/g, '_');
    cb(null, `${safeName}-${Date.now()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only images and PDFs are allowed.'));
    }
  }
});

const homestayGalleryUpload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Upload an image or video.'));
    }
  }
});

// Admin Authentication Middleware
export function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized. Admin token is missing.' });
  }

  jwt.verify(token, JWT_SECRET, async (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Session expired or invalid token. Please log in again.' });
    }
    try {
      const admin = await Admin.findById(user.id);
      if (!admin || Number(user.authVersion || 0) !== Number(admin.auth_version || 0)) {
        return res.status(401).json({ error: 'Admin session is no longer valid. Please sign in again.' });
      }
      req.user = user;
      next();
    } catch (lookupError) {
      console.error('[Admin Auth] Could not verify the current session:', lookupError);
      res.status(503).json({ error: 'Admin authentication is temporarily unavailable.' });
    }
  });
}

export function requireAdminRole(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required.' });
  }
  next();
}

export function requireAdminOrViewerRole(req, res, next) {
  if (!['admin', 'viewer'].includes(req.user?.role)) {
    return res.status(403).json({ error: 'Administrator or viewer access required.' });
  }
  next();
}

export function requireWritableRole(req, res, next) {
  if (!['admin', 'editor'].includes(req.user?.role)) {
    return res.status(403).json({ error: 'Viewer access is read-only.' });
  }
  next();
}

// User Customer Authentication Middleware
export function authenticateUser(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Please log in to access this feature.' });
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err || !decoded || !decoded.id) {
      return res.status(403).json({ error: 'Your session has expired. Please sign in again.' });
    }
    req.user = decoded;
    next();
  });
}

// Converts a Mongoose document (or a plain object from the in-memory store)
// into a plain object so schema fields survive object spreading.
function toPlain(doc) {
  if (!doc) return doc;
  return typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
}

// Helper to look up authoritative room price & details from current published content
async function getAuthoritativeStayAndRoom(staySlug, roomName) {
  const publishedDoc = await SiteContent.findOne({ id: 'published' }).lean();
  const siteData = publishedDoc?.data || getDefaultSiteData();
  const homestays = siteData.homestays || getDefaultSiteData().homestays;

  const normalizedSlug = (staySlug || '').toLowerCase();
  let stay = homestays.find(h => h.slug === normalizedSlug)
    || homestays.find(h => (h.name || '').toLowerCase() === normalizedSlug)
    || homestays.find(h => normalizedSlug.includes((h.slug || '').toLowerCase()) || (h.slug || '').toLowerCase().includes(normalizedSlug))
    || homestays[0];

  if (!stay) {
    throw new Error(`Homestay with slug '${staySlug}' not found.`);
  }

  const normalizedRoomName = (roomName || '').toLowerCase();
  const rooms = stay.rooms && stay.rooms.length > 0
    ? stay.rooms
    : [{ name: 'Mountain View Room', price: 95, description: 'Tranquil room with panoramic pine valley views' }];

  const room = rooms.find(r => (r.name || '').toLowerCase() === normalizedRoomName)
    || rooms.find(r => (r.name || '').toLowerCase().includes(normalizedRoomName) || normalizedRoomName.includes((r.name || '').toLowerCase()))
    || rooms[0];

  return { stay, room, discount: siteData.discount };
}

function calculateNights(checkIn, checkOut) {
  const start = new Date(checkIn);
  const end = new Date(checkOut);
  const diffTime = end.getTime() - start.getTime();
  const nights = Math.max(1, Math.round(diffTime / (1000 * 60 * 60 * 24)));
  return isNaN(nights) ? 1 : nights;
}

function normalizeChildAges(ages) {
  return Array.isArray(ages)
    ? ages.map((age) => Math.max(0, Math.min(17, Math.floor(Number(age) || 0))))
    : [];
}

function calculateStayTotal(pricePerNight, nights, guests, adults, childAges = [], discount = null) {
  const ages = normalizeChildAges(childAges);
  const guestCount = Math.max(1, Number(guests) || 1);
  const adultCount = Math.max(0, Math.min(guestCount - ages.length, Number(adults) || guestCount - ages.length));
  const childRateUnits = ages.reduce((total, age) => total + (age < 6 ? 0.5 : 1), 0);
  const baseTotal = Number(pricePerNight || 0) * Math.max(1, Number(nights) || 1) * (adultCount + childRateUnits);
  const rawPercent = Number(discount?.percent);
  const percent = discount?.enabled && Number.isFinite(rawPercent)
    ? Math.min(100, Math.max(0, rawPercent))
    : 0;
  return percent > 0 ? Math.round(baseTotal * (1 - percent / 100) * 100) / 100 : baseTotal;
}

// -------------------------------------------------------------
// USER CUSTOMER AUTHENTICATION ENDPOINTS
// -------------------------------------------------------------

// 1. User Signup
app.post('/api/user/signup', async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Full name, email, and password are required.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const existingUser = await User.findOne({ email: email.trim().toLowerCase() });
    if (existingUser) {
      return res.status(400).json({ error: 'An account with this email already exists. Please log in.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await User.create({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password: hashedPassword,
      phone: phone ? phone.trim() : '',
      role: 'user'
    });

    const token = jwt.sign(
      { id: newUser._id, email: newUser.email, name: newUser.name, role: 'user' },
      JWT_SECRET,
      { expiresIn: '14d' }
    );

    res.json({
      success: true,
      token,
      user: {
        id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        phone: newUser.phone,
        role: 'user',
        created_at: newUser.created_at
      }
    });
  } catch (err) {
    console.error('[Error] User Signup:', err);
    res.status(500).json({ error: 'Account registration failed. Please try again.' });
  }
});

// 2. User Login
app.post('/api/user/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
      return res.status(401).json({ error: 'No account found with this email address.' });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.status(401).json({ error: 'Incorrect password. Please try again.' });
    }

    const token = jwt.sign(
      { id: user._id, email: user.email, name: user.name, role: 'user' },
      JWT_SECRET,
      { expiresIn: '14d' }
    );

    res.json({
      success: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: 'user',
        created_at: user.created_at
      }
    });
  } catch (err) {
    console.error('[Error] User Login:', err);
    res.status(500).json({ error: 'Authentication failed. Please try again.' });
  }
});

// 3. Current User Profile
app.get('/api/user/me', authenticateUser, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    res.json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: user.role || 'user',
        recent_views: user.recent_views || [],
        created_at: user.created_at
      }
    });
  } catch (err) {
    console.error('[Error] Fetch User Profile:', err);
    res.status(500).json({ error: 'Failed to retrieve profile.' });
  }
});

// 4. Update Profile
app.put('/api/user/profile', authenticateUser, async (req, res) => {
  try {
    const { name, phone, email } = req.body;
    const updates = {};
    if (name) updates.name = name.trim();
    if (phone !== undefined) updates.phone = phone.trim();

    if (email && email.trim().toLowerCase() !== req.user.email?.toLowerCase()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email.trim())) {
        return res.status(400).json({ error: 'Invalid email address.' });
      }
      const existing = await User.findOne({ email: email.trim().toLowerCase() });
      if (existing && existing._id?.toString() !== req.user.id?.toString()) {
        return res.status(400).json({ error: 'This email is already taken by another account.' });
      }
      updates.email = email.trim().toLowerCase();
    }

    const updatedUser = await User.findByIdAndUpdate(req.user.id, updates, { returnDocument: 'after' });
    if (!updatedUser) {
      return res.status(404).json({ error: 'User account not found.' });
    }
    res.json({
      success: true,
      message: 'Profile updated successfully!',
      user: {
        id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
        phone: updatedUser.phone || '',
        role: updatedUser.role || 'user',
        created_at: updatedUser.created_at
      }
    });
  } catch (err) {
    console.error('[Error] Updating profile:', err);
    res.status(500).json({ error: 'Failed to update profile details.' });
  }
});

// 5. Change Password
app.put('/api/user/password', authenticateUser, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Both current password and new password are required.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    await User.findByIdAndUpdate(req.user.id, { password: hashed });

    res.json({ success: true, message: 'Password changed successfully!' });
  } catch (err) {
    console.error('[Error] Changing password:', err);
    res.status(500).json({ error: 'Failed to change password.' });
  }
});

// 6. Record & Fetch Recently Viewed Stays
app.post('/api/user/recent-views', authenticateUser, async (req, res) => {
  try {
    const { staySlug } = req.body;
    if (!staySlug) return res.status(400).json({ error: 'staySlug is required.' });

    const user = await User.findById(req.user.id);
    if (user) {
      const views = (user.recent_views || []).filter(s => s !== staySlug);
      views.unshift(staySlug);
      const capped = views.slice(0, 10);
      await User.findByIdAndUpdate(req.user.id, { recent_views: capped });
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record view.' });
  }
});

app.get('/api/user/recent-views', authenticateUser, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    const slugs = user?.recent_views || [];

    const publishedDoc = await SiteContent.findOne({ id: 'published' }).lean();
    const homestays = publishedDoc?.data?.homestays || getDefaultSiteData().homestays;

    const matchedStays = slugs
      .map(slug => homestays.find(h => h.slug === slug))
      .filter(Boolean);

    res.json({ success: true, stays: matchedStays });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch recent views.' });
  }
});

// -------------------------------------------------------------
// USER CART ENDPOINTS (PERSISTENT & VALIDATED)
// -------------------------------------------------------------

// 1. Get User's Cart
app.get('/api/cart', authenticateUser, async (req, res) => {
  try {
    const items = await CartItem.find({ user_id: req.user.id });
    const formatted = await Promise.all((Array.isArray(items) ? items : []).map(async (i) => {
      const item = toPlain(i);
      const { room, discount } = await getAuthoritativeStayAndRoom(item.stay_slug, item.room_name);
      const nights = calculateNights(item.check_in, item.check_out);
      const child_ages = normalizeChildAges(item.child_ages);
      const guests = Math.max(1, Number(item.guests) || 1);
      const adults = child_ages.length ? Math.max(1, Number(item.adults) || guests - child_ages.length) : guests;
      const totalGuests = Math.max(guests, adults + child_ages.length);
      const total_price = calculateStayTotal(room.price, nights, totalGuests, adults, child_ages, discount);
      if (item.nights !== nights || item.guests !== totalGuests || item.adults !== adults || Number(item.total_price) !== total_price || Number(item.price_per_night) !== Number(room.price)) {
        await CartItem.findByIdAndUpdate(item._id, { nights, guests: totalGuests, adults, child_ages, total_price, price_per_night: room.price });
      }
      return { ...item, nights, guests: totalGuests, adults, child_ages, total_price, price_per_night: room.price, id: i._id };
    }));
    const totalAmount = formatted.reduce((acc, item) => acc + (Number(item.total_price) || 0), 0);

    res.json({
      success: true,
      items: formatted,
      count: formatted.length,
      totalAmount
    });
  } catch (err) {
    console.error('[Error] Fetching Cart:', err);
    res.status(500).json({ error: 'Failed to load your cart.' });
  }
});

// 2. Add Stay to Cart
app.post('/api/cart', authenticateUser, async (req, res) => {
  try {
    const { staySlug, roomName, checkIn, checkOut, guests, adults, childAges } = req.body;
    if (!staySlug) {
      return res.status(400).json({ error: 'staySlug is required.' });
    }

    const { stay, room, discount } = await getAuthoritativeStayAndRoom(staySlug, roomName);

    const defaultCheckIn = checkIn || new Date(Date.now() + 86400000).toISOString().split('T')[0];
    const defaultCheckOut = checkOut || new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0];
    const nights = calculateNights(defaultCheckIn, defaultCheckOut);
    const ages = normalizeChildAges(childAges);
    const adultCount = Math.max(1, parseInt(adults || guests || 2, 10));
    const guestCount = adultCount + ages.length;
    const totalPrice = calculateStayTotal(room.price, nights, guestCount, adultCount, ages, discount);

    const cartItem = await CartItem.create({
      user_id: req.user.id,
      stay_slug: stay.slug,
      stay_name: stay.name,
      room_name: room.name,
      price_per_night: room.price,
      currency: stay.currency || 'INR',
      check_in: defaultCheckIn,
      check_out: defaultCheckOut,
      nights,
      guests: guestCount,
      adults: adultCount,
      child_ages: ages,
      total_price: totalPrice,
      image: stay.mainImage || (stay.gallery && stay.gallery[0]) || ''
    });

    const allItems = await CartItem.find({ user_id: req.user.id });
    const formatted = allItems.map(i => ({ ...toPlain(i), id: i._id }));
    const totalAmount = formatted.reduce((acc, i) => acc + Number(i.total_price || 0), 0);

    res.json({
      success: true,
      message: `${stay.name} (${room.name}) added to your cart!`,
      item: { ...toPlain(cartItem), id: cartItem._id },
      items: formatted,
      totalAmount
    });
  } catch (err) {
    console.error('[Error] Adding to cart:', err);
    res.status(400).json({ error: err.message || 'Failed to add stay to cart.' });
  }
});

// 3. Update Cart Item Dates or Guests
app.put('/api/cart/:id', authenticateUser, async (req, res) => {
  try {
    const item = await CartItem.findById(req.params.id);
    if (!item || item.user_id?.toString() !== req.user.id?.toString()) {
      return res.status(404).json({ error: 'Cart item not found.' });
    }

    const { checkIn, checkOut, guests, adults, childAges } = req.body;
    const newCheckIn = checkIn || item.check_in;
    const newCheckOut = checkOut || item.check_out;
    const nights = calculateNights(newCheckIn, newCheckOut);
    const ages = childAges === undefined ? normalizeChildAges(item.child_ages) : normalizeChildAges(childAges);
    const adultCount = adults !== undefined ? Math.max(1, parseInt(adults, 10)) : (ages.length ? Math.max(1, Number(item.adults) || Number(item.guests) - ages.length) : Math.max(1, Number(guests) || Number(item.guests) || 1));
    const guestCount = adultCount + ages.length;

    // Recalculate price using authoritative room price
    const { room, discount } = await getAuthoritativeStayAndRoom(item.stay_slug, item.room_name);
    const totalPrice = calculateStayTotal(room.price, nights, guestCount, adultCount, ages, discount);

    const updated = await CartItem.findByIdAndUpdate(req.params.id, {
      check_in: newCheckIn,
      check_out: newCheckOut,
      nights,
      guests: guestCount,
      adults: adultCount,
      child_ages: ages,
      price_per_night: room.price,
      total_price: totalPrice
    }, { returnDocument: 'after' });

    const allItems = await CartItem.find({ user_id: req.user.id });
    const formatted = allItems.map(i => ({ ...toPlain(i), id: i._id }));
    const totalAmount = formatted.reduce((acc, i) => acc + Number(i.total_price || 0), 0);

    res.json({
      success: true,
      message: 'Cart item updated.',
      item: { ...toPlain(updated), id: updated._id },
      items: formatted,
      totalAmount
    });
  } catch (err) {
    console.error('[Error] Updating cart item:', err);
    res.status(400).json({ error: err.message || 'Failed to update cart item.' });
  }
});

// 4. Remove Item from Cart
app.delete('/api/cart/:id', authenticateUser, async (req, res) => {
  try {
    const item = await CartItem.findById(req.params.id);
    if (!item || item.user_id?.toString() !== req.user.id?.toString()) {
      return res.status(404).json({ error: 'Cart item not found.' });
    }

    await CartItem.findByIdAndDelete(req.params.id);
    const allItems = await CartItem.find({ user_id: req.user.id });
    const formatted = allItems.map(i => ({ ...toPlain(i), id: i._id }));
    const totalAmount = formatted.reduce((acc, i) => acc + Number(i.total_price || 0), 0);

    res.json({
      success: true,
      message: 'Stay removed from cart.',
      items: formatted,
      totalAmount
    });
  } catch (err) {
    console.error('[Error] Removing cart item:', err);
    res.status(500).json({ error: 'Failed to remove item.' });
  }
});

// 5. Clear Entire Cart
app.delete('/api/cart', authenticateUser, async (req, res) => {
  try {
    await CartItem.deleteMany({ user_id: req.user.id });
    res.json({ success: true, message: 'Cart cleared.', items: [], totalAmount: 0 });
  } catch (err) {
    res.status(500).json({ error: 'Failed to clear cart.' });
  }
});

// -------------------------------------------------------------
// RAZORPAY PAYMENT & BOOKINGS WORKFLOW
// -------------------------------------------------------------

// 1. Get Public Razorpay Configuration (Never expose Key Secret)
app.get('/api/payments/config', (req, res) => {
  res.json({
    keyId: razorpayConfigured ? RAZORPAY_KEY_ID : '',
    currency: 'INR',
    paymentMode: razorpayConfigured ? 'razorpay' : 'simulation'
  });
});

// 1b. Admin: verify the configured Razorpay credentials against the gateway
app.get('/api/admin/payments/verify-credentials', authenticateToken, requireAdminRole, async (req, res) => {
  try {
    const result = await checkRazorpayCredentials(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET);
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[Error] Verifying Razorpay credentials:', err);
    res.status(500).json({ success: false, ok: false, error: err.message });
  }
});

// 2. Create Order & Booking (Server-calculated price validation)
app.post('/api/bookings/create-order', authenticateUser, async (req, res) => {
  try {
    const { staySlug, roomName, checkIn, checkOut, guests, adults, childAges, fromCart } = req.body;

    let bookingItems = [];
    if (fromCart) {
      const cartItems = await CartItem.find({ user_id: req.user.id });
      if (!cartItems || cartItems.length === 0) {
        return res.status(400).json({ error: 'Your cart is empty. Please choose a homestay first.' });
      }
      bookingItems = await Promise.all(cartItems.map(async (item) => {
        const data = toPlain(item);
        const { room, discount } = await getAuthoritativeStayAndRoom(data.stay_slug, data.room_name);
        const nights = calculateNights(data.check_in, data.check_out);
        const child_ages = normalizeChildAges(data.child_ages);
        const adults = child_ages.length ? Math.max(1, Number(data.adults) || Number(data.guests) - child_ages.length) : Math.max(1, Number(data.guests) || 1);
        const guests = adults + child_ages.length;
        const total_price = calculateStayTotal(room.price, nights, guests, adults, child_ages, discount);
        await CartItem.findByIdAndUpdate(data._id, { nights, guests, adults, child_ages, price_per_night: room.price, total_price });
        return { ...data, nights, guests, adults, child_ages, price_per_night: room.price, total_price };
      }));
    } else {
      if (!staySlug) {
        return res.status(400).json({ error: 'staySlug is required.' });
      }
      const { stay, room, discount } = await getAuthoritativeStayAndRoom(staySlug, roomName);
      const defaultCheckIn = checkIn || new Date(Date.now() + 86400000).toISOString().split('T')[0];
      const defaultCheckOut = checkOut || new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0];
      const nights = calculateNights(defaultCheckIn, defaultCheckOut);
      const child_ages = normalizeChildAges(childAges);
      const adultCount = Math.max(1, parseInt(adults || guests || 2, 10));
      const guestCount = adultCount + child_ages.length;
      const totalPrice = calculateStayTotal(room.price, nights, guestCount, adultCount, child_ages, discount);

      bookingItems = [{
        stay_slug: stay.slug,
        stay_name: stay.name,
        room_name: room.name,
        price_per_night: room.price,
        check_in: defaultCheckIn,
        check_out: defaultCheckOut,
        nights,
        guests: guestCount,
        adults: adultCount,
        child_ages,
        total_price: totalPrice,
        image: stay.mainImage || (stay.gallery && stay.gallery[0]) || ''
      }];
    }

    // Authoritative total price calculation on backend
    const totalAmount = bookingItems.reduce((acc, item) => acc + Number(item.total_price), 0);
    const primaryItem = bookingItems[0];
    const bookingRef = `ST-${Math.floor(100000 + Math.random() * 900000)}-${Math.random().toString(36).substr(2, 3).toUpperCase()}`;

    // Razorpay amount in subunits (paise). Convert fractional INR to paise
    // without prematurely rounding the rupee total.
    const amountInPaise = Math.round(totalAmount * 100);

    let razorpayOrderId = `order_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    // The client only opens the live Razorpay widget for a real gateway order.
    // Anything else falls back to the built-in simulation checkout.
    let paymentMode = 'simulation';

    if (razorpayInstance) {
      try {
        const rzpOrder = await razorpayInstance.orders.create({
          amount: amountInPaise,
          currency: 'INR',
          receipt: bookingRef,
          notes: {
            bookingRef,
            userId: req.user.id,
            userEmail: req.user.email
          }
        });
        razorpayOrderId = rzpOrder.id;
        paymentMode = 'razorpay';
      } catch (err) {
        console.warn('[Razorpay API Error, using fallback order ID]:', describeRazorpayError(err));
      }
    }

    // Create booking record with status pending
    const userDoc = await User.findById(req.user.id);
    const booking = await Booking.create({
      booking_ref: bookingRef,
      user_id: req.user.id,
      user_name: userDoc?.name || req.user.name,
      user_email: userDoc?.email || req.user.email,
      user_phone: userDoc?.phone || '',
      stay_slug: primaryItem.stay_slug,
      stay_name: primaryItem.stay_name + (bookingItems.length > 1 ? ` (+${bookingItems.length - 1} stays)` : ''),
      room_name: primaryItem.room_name,
      image: primaryItem.image,
      check_in: primaryItem.check_in,
      check_out: primaryItem.check_out,
      nights: primaryItem.nights,
      guests: primaryItem.guests,
      adults: primaryItem.adults || primaryItem.guests,
      child_ages: primaryItem.child_ages || [],
      price_per_night: primaryItem.price_per_night,
      total_amount: totalAmount,
      currency: 'INR',
      status: 'pending',
      payment_status: 'pending',
      payment_mode: paymentMode,
      razorpay_order_id: razorpayOrderId
    });

    res.json({
      success: true,
      bookingId: booking._id,
      bookingRef,
      razorpayOrderId,
      amount: amountInPaise,
      displayAmount: totalAmount,
      currency: 'INR',
      paymentMode,
      keyId: paymentMode === 'razorpay' ? RAZORPAY_KEY_ID : '',
      customer: {
        name: userDoc?.name || req.user.name,
        email: userDoc?.email || req.user.email,
        phone: userDoc?.phone || ''
      }
    });
  } catch (err) {
    console.error('[Error] Creating Razorpay Order:', err);
    res.status(400).json({ error: err.message || 'Failed to initiate booking order.' });
  }
});

// 3. Verify Payment Signature & Confirm Booking
app.post('/api/bookings/verify-payment', authenticateUser, async (req, res) => {
  try {
    const { bookingId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!bookingId || !razorpay_order_id || !razorpay_payment_id) {
      return res.status(400).json({ error: 'Missing payment verification credentials.' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking || booking.user_id?.toString() !== req.user.id?.toString()) {
      return res.status(404).json({ error: 'Associated booking reservation not found.' });
    }

    // The order id must match the one created for this booking, and the booking
    // must still be awaiting payment, to prevent reusing a valid signature from
    // a cheaper order on a more expensive booking (amount/order binding).
    if (booking.razorpay_order_id && booking.razorpay_order_id !== razorpay_order_id) {
      return res.status(400).json({ error: 'Payment order does not match this booking.' });
    }
    if (booking.payment_status === 'paid') {
      return res.status(409).json({ error: 'This booking has already been paid.' });
    }

    // Cryptographic HMAC SHA256 Signature Verification
    let isSignatureValid = false;
    const bodyToSign = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expectedSignature = crypto
      .createHmac('sha256', RAZORPAY_KEY_SECRET)
      .update(bodyToSign)
      .digest('hex');

    if (razorpay_signature === expectedSignature) {
      isSignatureValid = true;
    } else if (
      booking.payment_mode === 'simulation' &&
      razorpay_signature &&
      razorpay_signature.startsWith('simulated_sig_')
    ) {
      // Test-mode simulated checkout verification — only honored when the
      // booking itself was created in simulation mode.
      isSignatureValid = true;
    }

    if (!isSignatureValid) {
      await Booking.findByIdAndUpdate(bookingId, { payment_status: 'failed' });
      return res.status(400).json({
        error: 'Payment verification failed. Invalid cryptographic signature from gateway.'
      });
    }

    // Update booking to confirmed and paid
    const updatedBooking = await Booking.findByIdAndUpdate(bookingId, {
      status: 'confirmed',
      payment_status: 'paid',
      razorpay_payment_id
    }, { returnDocument: 'after' });

    // Store verified payment transaction record
    const paymentRecord = await Payment.create({
      transaction_id: razorpay_payment_id,
      booking_ref: booking.booking_ref,
      booking_id: booking._id,
      user_id: req.user.id,
      amount: booking.total_amount,
      currency: booking.currency || 'INR',
      payment_method: booking.payment_mode === 'simulation' ? 'Simulated Test Gateway' : 'Razorpay Gateway',
      payment_status: 'successful',
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature: razorpay_signature || expectedSignature
    });

    // Clear cart upon successful payment
    await CartItem.deleteMany({ user_id: req.user.id });

    res.json({
      success: true,
      message: 'Payment verified successfully and booking confirmed!',
      booking: { ...toPlain(updatedBooking), id: updatedBooking._id },
      transaction: paymentRecord
    });
  } catch (err) {
    console.error('[Error] Payment verification:', err);
    res.status(500).json({ error: 'Failed to verify payment.' });
  }
});

// 4. Get User's Bookings
app.get('/api/bookings', authenticateUser, async (req, res) => {
  try {
    const bookings = await Booking.find({ user_id: req.user.id });
    const formatted = (Array.isArray(bookings) ? bookings : []).map(b => ({ ...toPlain(b), id: b._id }));
    res.json({ success: true, bookings: formatted });
  } catch (err) {
    console.error('[Error] Fetching bookings:', err);
    res.status(500).json({ error: 'Failed to load bookings.' });
  }
});

// 5. Get Single Booking Detail
app.get('/api/bookings/:id', authenticateUser, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking || booking.user_id?.toString() !== req.user.id?.toString()) {
      return res.status(404).json({ error: 'Booking reservation not found.' });
    }
    res.json({ success: true, booking: { ...toPlain(booking), id: booking._id } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load booking details.' });
  }
});

// 6. Get User's Payment History
app.get('/api/payments', authenticateUser, async (req, res) => {
  try {
    const payments = await Payment.find({ user_id: req.user.id });
    const formatted = (Array.isArray(payments) ? payments : []).map(p => ({ ...toPlain(p), id: p._id }));
    res.json({ success: true, payments: formatted });
  } catch (err) {
    console.error('[Error] Fetching payments:', err);
    res.status(500).json({ error: 'Failed to load payment history.' });
  }
});

// -------------------------------------------------------------
// ADMIN: BOOKED HOMESTAYS (all users' bookings + payment info)
// -------------------------------------------------------------
app.get('/api/admin/bookings', authenticateToken, async (req, res) => {
  try {
    const bookings = await Booking.find().sort({ created_at: -1 }).lean();
    const payments = await Payment.find().lean();
    const paymentByRef = new Map((Array.isArray(payments) ? payments : []).map((p) => [p.booking_ref, p]));

    // Fallback images: use the homestay's main image from the live site content
    // when a booking has no room image of its own.
    const pubDoc = await SiteContent.findOne({ id: 'published' }).lean();
    const siteData = pubDoc?.data || getDefaultSiteData();
    const stays = Array.isArray(siteData.homestays) ? siteData.homestays : [];
    const imageBySlug = new Map(stays.map((s) => [s.slug, s.mainImage || s.image]).filter(([, v]) => v));
    const imageByName = new Map(stays.map((s) => [(s.name || '').trim().toLowerCase(), s.mainImage || s.image]).filter(([, v]) => v));

    const formatted = (Array.isArray(bookings) ? bookings : []).map((b) => {
      const pay = paymentByRef.get(b.booking_ref) || null;
      const fallbackImage = imageBySlug.get(b.stay_slug)
        || imageByName.get((b.stay_name || '').trim().toLowerCase())
        || '';
      return {
        ...toPlain(b),
        image: b.image || fallbackImage,
        id: b._id,
        payment: pay ? {
          transaction_id: pay.transaction_id,
          amount: pay.amount,
          currency: pay.currency || b.currency || 'INR',
          method: pay.payment_method,
          status: pay.payment_status,
          razorpay_order_id: pay.razorpay_order_id,
          razorpay_payment_id: pay.razorpay_payment_id,
          created_at: pay.created_at
        } : null
      };
    });

    res.json({ success: true, bookings: formatted });
  } catch (err) {
    console.error('[Error] Fetching all bookings:', err);
    res.status(500).json({ error: 'Failed to load bookings.' });
  }
});

app.patch('/api/admin/bookings/:id/status', authenticateToken, requireAdminRole, async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['pending', 'confirmed', 'completed', 'cancelled'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Use one of: ${allowed.join(', ')}.` });
    }
    const updated = await Booking.findByIdAndUpdate(req.params.id, { status }, { returnDocument: 'after' });
    if (!updated) return res.status(404).json({ error: 'Booking not found.' });
    res.json({ success: true, booking: { ...toPlain(updated), id: updated._id } });
  } catch (err) {
    console.error('[Error] Updating booking status:', err);
    res.status(500).json({ error: 'Failed to update booking status.' });
  }
});

app.delete('/api/admin/bookings/:id', authenticateToken, requireAdminRole, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });

    await Booking.findByIdAndDelete(req.params.id);

    // Remove the linked payment transaction record so no orphan data remains.
    const linkedPayments = await Payment.find({ booking_ref: booking.booking_ref }).lean();
    for (const pay of (Array.isArray(linkedPayments) ? linkedPayments : [])) {
      await Payment.findByIdAndDelete(pay._id);
    }

    res.json({ success: true, message: 'Booking deleted.' });
  } catch (err) {
    console.error('[Error] Deleting booking:', err);
    res.status(500).json({ error: 'Failed to delete booking.' });
  }
});

// -------------------------------------------------------------
// PUBLIC ROUTES
// -------------------------------------------------------------

// 1. Get Live Published Website Content
app.get('/api/content/published', async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  try {
    const doc = await SiteContent.findOne({ id: 'published' }).lean();
    if (!doc || !doc.data) {
      return res.status(503).type('application/json').json({
        success: false,
        error: 'Published content is missing from persistent storage. Check the backend database connection.'
      });
    }
    res.status(200).type('application/json').json(sanitiseContentFonts(doc.data));
  } catch (err) {
    console.error('[Error] Fetching published content:', err);
    res.status(503).type('application/json').json({
      success: false,
      error: 'Published site content is temporarily unavailable.'
    });
  }
});

app.get('/api/health', (req, res) => {
  const persistence = getPersistenceStatus();
  const ready = persistence === 'mongodb' || process.env.ALLOW_EPHEMERAL_DB === 'true';
  res.set('Cache-Control', 'no-store');
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ok' : 'unavailable',
    persistence: ready ? persistence : 'unavailable'
  });
});

app.get('/api/reviews', async (req, res) => {
  try {
    const reviews = await GuestReview.find().sort({ created_at: -1 }).lean();
    res.json(reviews.map((review) => ({ ...review, id: review._id })));
  } catch (err) {
    console.error('[Error] Fetching guest reviews:', err);
    res.status(500).json({ error: 'Failed to load guest reviews.' });
  }
});

app.post('/api/reviews', async (req, res) => {
  try {
    const author = String(req.body.author || '').trim();
    const text = String(req.body.text || '').trim();
    const rating = Number(req.body.rating ?? 5);
    if (!author || author.length > 100 || !text || text.length > 3000 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Please provide a name, a review under 3000 characters, and a rating from 1 to 5.' });
    }
    const review = await GuestReview.create({
      author,
      location: String(req.body.location || '').trim().slice(0, 120),
      stayName: String(req.body.stayName || '').trim().slice(0, 120),
      staySlug: String(req.body.staySlug || '').trim().slice(0, 120),
      rating,
      text,
      image: typeof req.body.image === 'string' ? req.body.image.slice(0, 5_000_000) : ''
    });
    res.status(201).json({ ...(review.toObject?.() ?? review), id: review._id });
  } catch (err) {
    console.error('[Error] Saving guest review:', err);
    res.status(500).json({ error: 'Failed to save your review.' });
  }
});

// 2. Submit Inquiry / Booking / Contact Form
app.post('/api/contact', async (req, res) => {
  try {
    const { name, phone, dates, homestay, guests, adults, childAges, message } = req.body;
    if (!name || !String(name).trim() || !phone || !String(phone).trim()) {
      return res.status(400).json({ error: 'Please provide your name and phone number.' });
    }
    const ages = Array.isArray(childAges) ? childAges.map((age) => Number(age)).filter((age) => Number.isInteger(age) && age >= 0 && age < 18) : [];
    const adultCount = Math.max(1, Number.parseInt(adults || guests || 1, 10));
    const submission = await ContactSubmission.create({
      name: name || '',
      phone: phone || '',
      dates: dates || '',
      homestay: homestay || '',
      guests: Math.max(1, Number(guests) || adultCount + ages.length),
      adults: adultCount,
      child_ages: ages,
      message: message || ''
    });
    res.json({ success: true, message: 'Inquiry received successfully.', id: submission._id });
  } catch (err) {
    console.error('[Error] Contact submission:', err);
    res.status(500).json({ error: 'Failed to submit inquiry.' });
  }
});

// -------------------------------------------------------------
// ADMIN AUTHENTICATION ROUTES
// -------------------------------------------------------------

// Admin Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const admin = await Admin.findOne({ username: username.trim() });
    if (!admin) {
      return res.status(401).json({ error: 'Invalid username or credentials.' });
    }

    const match = await bcrypt.compare(password, admin.password);
    if (!match) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const token = jwt.sign(
      { id: admin._id, username: admin.username, role: admin.role, name: admin.name, authVersion: admin.auth_version || 0 },
      JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      success: true,
      token,
      user: {
        id: admin._id,
        username: admin.username,
        role: admin.role,
        name: admin.name
      }
    });
  } catch (err) {
    console.error('[Error] Login error:', err);
    res.status(500).json({ error: 'Authentication failed.' });
  }
});

// Verify Admin Token
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const admin = await Admin.findById(req.user.id).select('-password');
    if (!admin) {
      return res.status(404).json({ error: 'Admin user not found.' });
    }
    res.json({ user: admin });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve profile.' });
  }
});

app.post('/api/admin/account/password', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');
    if (!currentPassword || newPassword.length < 12 || newPassword.length > 128) {
      return res.status(400).json({ error: 'Enter your current password and a new password between 12 and 128 characters.' });
    }

    const admin = await Admin.findById(req.user.id);
    if (!admin) return res.status(404).json({ error: 'Administrator account not found.' });
    if (String(admin.username || '').toLowerCase() === 'admin' && admin.role === 'admin') {
      return res.status(403).json({ error: 'The Super Administrator account is protected and cannot be edited.' });
    }
    if (!await bcrypt.compare(currentPassword, admin.password)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    if (await bcrypt.compare(newPassword, admin.password)) {
      return res.status(400).json({ error: 'Choose a new password you have not used for this account.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updatedAdmin = await Admin.updatePassword(admin._id, passwordHash);
    if (!updatedAdmin) return res.status(404).json({ error: 'Administrator account not found.' });
    const token = jwt.sign(
      {
        id: updatedAdmin._id,
        username: updatedAdmin.username,
        role: updatedAdmin.role,
        name: updatedAdmin.name,
        authVersion: updatedAdmin.auth_version || 0
      },
      JWT_SECRET,
      { expiresIn: '8h' }
    );
    res.json({ success: true, token, message: 'Password updated. Other admin sessions have been signed out.' });
  } catch (err) {
    console.error('[Error] Updating admin password:', err);
    res.status(500).json({ error: 'Failed to update administrator password.' });
  }
});

// -------------------------------------------------------------
// SECURE ADMIN CONTENT & DRAFT ROUTES
// -------------------------------------------------------------

app.get('/api/admin/content/draft', authenticateToken, async (req, res) => {
  try {
    const draftDoc = await SiteContent.findOne({ id: 'draft' }).lean();
    const pubDoc = await SiteContent.findOne({ id: 'published' }).lean();

    if (!pubDoc?.data) {
      return res.status(503).json({ error: 'Published content is missing from persistent storage.' });
    }

    const draftData = draftDoc?.data || pubDoc.data;
    const publishedData = pubDoc.data;

    res.json({
      draft: sanitiseContentFonts(draftData),
      published: sanitiseContentFonts(publishedData),
      updated_at: draftDoc ? draftDoc.updated_at : null,
      updated_by: draftDoc ? draftDoc.updated_by : null
    });
  } catch (err) {
    console.error('[Error] Fetching draft content:', err);
    res.status(500).json({ error: 'Failed to load draft content.' });
  }
});

app.post('/api/admin/content/draft', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const { data } = req.body;
    if (!data || typeof data !== 'object') {
      return res.status(400).json({ error: 'Invalid content data payload.' });
    }

    await SiteContent.findOneAndUpdate(
      { id: 'draft' },
      { data: sanitiseContentFonts(data), updated_at: new Date(), updated_by: req.user.username },
      { upsert: true, returnDocument: 'after' }
    );

    res.json({ success: true, message: 'Draft saved successfully.' });
  } catch (err) {
    console.error('[Error] Saving draft:', err);
    res.status(500).json({ error: 'Failed to save draft.' });
  }
});

app.post('/api/admin/content/publish', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const { data, note } = req.body;
    let contentToPublish = data;

    if (!contentToPublish) {
      const draftDoc = await SiteContent.findOne({ id: 'draft' }).lean();
      if (!draftDoc || !draftDoc.data) {
        return res.status(400).json({ error: 'No draft found to publish.' });
      }
      contentToPublish = draftDoc.data;
    }

    await SiteContent.findOneAndUpdate(
      { id: 'published' },
      { data: sanitiseContentFonts(contentToPublish), updated_at: new Date(), updated_by: req.user.username },
      { upsert: true, returnDocument: 'after' }
    );

    await SiteContent.findOneAndUpdate(
      { id: 'draft' },
      { data: sanitiseContentFonts(contentToPublish), updated_at: new Date(), updated_by: req.user.username },
      { upsert: true, returnDocument: 'after' }
    );

    await Revision.create({
      data: contentToPublish,
      note: note || 'Published content update',
      created_by: req.user.username
    });

    res.json({ success: true, message: 'Changes published successfully and live on the website!' });
  } catch (err) {
    console.error('[Error] Publishing content:', err);
    res.status(500).json({ error: 'Failed to publish content.' });
  }
});

app.get('/api/admin/revisions', authenticateToken, async (req, res) => {
  try {
    const revisions = await Revision.find()
      .select('note created_by created_at')
      .sort({ created_at: -1 })
      .limit(50)
      .lean();

    const formatted = revisions.map((r) => ({
      id: r._id,
      note: r.note,
      created_by: r.created_by,
      created_at: r.created_at,
      size: JSON.stringify(r).length
    }));

    res.json(formatted);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load revision history.' });
  }
});

app.post('/api/admin/revisions/:id/restore', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const revision = await Revision.findById(req.params.id);
    if (!revision || !revision.data) {
      return res.status(404).json({ error: 'Revision not found.' });
    }

    await SiteContent.findOneAndUpdate(
      { id: 'published' },
      { data: revision.data, updated_at: new Date(), updated_by: req.user.username }
    );
    await SiteContent.findOneAndUpdate(
      { id: 'draft' },
      { data: revision.data, updated_at: new Date(), updated_by: req.user.username }
    );

    await Revision.create({
      data: revision.data,
      note: `Restored from revision (${revision.note || ''})`,
      created_by: req.user.username
    });

    res.json({ success: true, message: `Successfully restored revision snapshot.` });
  } catch (err) {
    console.error('[Error] Restoring revision:', err);
    res.status(500).json({ error: 'Failed to restore revision.' });
  }
});

app.post('/api/admin/content/reset-default', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const defaultData = getDefaultSiteData();
    await SiteContent.findOneAndUpdate({ id: 'published' }, { data: defaultData, updated_at: new Date(), updated_by: req.user.username });
    await SiteContent.findOneAndUpdate({ id: 'draft' }, { data: defaultData, updated_at: new Date(), updated_by: req.user.username });
    await Revision.create({ data: defaultData, note: 'Reset to system default settings', created_by: req.user.username });

    res.json({ success: true, message: 'All website content and styles reset to system default.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to reset settings.' });
  }
});

app.get('/api/admin/backup', authenticateToken, async (req, res) => {
  try {
    const pub = await SiteContent.findOne({ id: 'published' }).lean();
    const draft = await SiteContent.findOne({ id: 'draft' }).lean();
    const media = await Media.find().lean();
    const revisions = await Revision.find().select('note created_by created_at').sort({ created_at: -1 }).limit(20).lean();

    const backupPayload = {
      version: '1.0',
      exported_at: new Date().toISOString(),
      exported_by: req.user.username,
      published: pub ? pub.data : null,
      draft: draft ? draft.data : null,
      media_count: media.length,
      revisions_count: revisions.length
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=samthar-backup-${Date.now()}.json`);
    res.send(JSON.stringify(backupPayload, null, 2));
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate backup.' });
  }
});

app.post('/api/admin/restore-backup', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const { backup } = req.body;
    if (!backup || !backup.published) {
      return res.status(400).json({ error: 'Invalid backup format.' });
    }

    await SiteContent.findOneAndUpdate({ id: 'published' }, { data: backup.published, updated_at: new Date(), updated_by: req.user.username });
    await SiteContent.findOneAndUpdate({ id: 'draft' }, { data: backup.published, updated_at: new Date(), updated_by: req.user.username });
    await Revision.create({ data: backup.published, note: `Restored from external backup (${backup.exported_at || ''})`, created_by: req.user.username });

    res.json({ success: true, message: 'Backup restored successfully!' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to restore backup.' });
  }
});

// -------------------------------------------------------------
// MEDIA LIBRARY ROUTES
// -------------------------------------------------------------

app.get('/api/admin/media', authenticateToken, async (req, res) => {
  try {
    const items = await Media.find().select('-data').sort({ created_at: -1 }).lean();
    const formatted = items.map(m => ({ ...m, id: m._id }));
    res.json(formatted);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load media.' });
  }
});

app.post('/api/admin/media/upload', authenticateToken, requireWritableRole, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    const fileUrl = `/uploads/${req.file.filename}`;
    const altText = req.body.altText || req.file.originalname;

    const mediaDoc = await Media.create({
      filename: req.file.filename,
      url: fileUrl,
      mimetype: req.file.mimetype,
      size: req.file.size,
      alt_text: altText,
      data: readUploadAsBase64(path.join(uploadsDir, req.file.filename))
    });

    res.json({
      success: true,
      media: {
        id: mediaDoc._id,
        filename: req.file.filename,
        url: fileUrl,
        mimetype: req.file.mimetype,
        size: req.file.size,
        alt_text: altText
      }
    });
  } catch (err) {
    console.error('[Error] Media upload:', err);
    res.status(500).json({ error: err.message || 'File upload failed.' });
  }
});

app.post('/api/admin/homestay-gallery/upload', authenticateToken, requireWritableRole, homestayGalleryUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No media file uploaded.' });

    const fileUrl = `/uploads/${req.file.filename}`;
    const altText = req.body.altText || req.file.originalname;
    const mediaDoc = await Media.create({
      filename: req.file.filename,
      url: fileUrl,
      mimetype: req.file.mimetype,
      size: req.file.size,
      alt_text: altText,
      data: readUploadAsBase64(path.join(uploadsDir, req.file.filename))
    });

    res.json({
      success: true,
      media: {
        id: mediaDoc._id,
        filename: req.file.filename,
        url: fileUrl,
        mimetype: req.file.mimetype,
        size: req.file.size,
        alt_text: altText
      }
    });
  } catch (err) {
    console.error('[Error] Homestay gallery media upload:', err);
    res.status(500).json({ error: err.message || 'Gallery media upload failed.' });
  }
});

app.delete('/api/admin/media/:id', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const item = await Media.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Media not found.' });
    }

    const filePath = path.join(uploadsDir, item.filename);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (e) {
        console.warn('Could not remove file from disk:', e);
      }
    }

    await Media.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Media item deleted.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete media.' });
  }
});

// -------------------------------------------------------------
// USER / ADMIN MANAGEMENT
// -------------------------------------------------------------

app.get('/api/admin/users', authenticateToken, requireAdminOrViewerRole, async (req, res) => {
  try {
    const users = await Admin.find().select('-password').sort({ created_at: 1 }).lean();
    const formatted = users.map(u => ({ ...u, id: u._id }));
    res.json(formatted);
  } catch (err) {
    res.status(500).json({ error: 'Failed to list users.' });
  }
});

app.post('/api/admin/users', authenticateToken, requireAdminRole, async (req, res) => {
  try {
    const { username, password, role, name } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }
    if (role && !['admin', 'editor', 'viewer'].includes(role)) {
      return res.status(400).json({ error: 'Role must be admin, editor, or viewer.' });
    }
    if (String(password).length < 12 || String(password).length > 128) {
      return res.status(400).json({ error: 'Administrator passwords must be between 12 and 128 characters.' });
    }

    const existing = await Admin.findOne({ username: username.trim() });
    if (existing) {
      return res.status(400).json({ error: 'Username already exists.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newAdmin = await Admin.create({
      username: username.trim(),
      password: hashedPassword,
      role: role || 'editor',
      name: name || ''
    });

    res.json({ success: true, message: 'Admin user created successfully.', id: newAdmin._id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create user.' });
  }
});

app.delete('/api/admin/users/:id', authenticateToken, requireAdminRole, async (req, res) => {
  try {
    if (req.params.id === req.user.id?.toString()) {
      return res.status(400).json({ error: 'You cannot delete your own logged-in account.' });
    }
    const targetAdmin = await Admin.findById(req.params.id);
    if (!targetAdmin) return res.status(404).json({ error: 'Administrator account not found.' });
    if (String(targetAdmin.username || '').toLowerCase() === 'admin' && targetAdmin.role === 'admin') {
      return res.status(403).json({ error: 'The Super Administrator account is protected and cannot be deleted.' });
    }
    await Admin.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'User deleted.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete user.' });
  }
});

app.get('/api/admin/inquiries', authenticateToken, async (req, res) => {
  try {
    const submissions = await ContactSubmission.find().sort({ created_at: -1 }).lean();
    const formatted = submissions.map(s => ({ ...s, id: s._id }));
    res.json(formatted);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load inquiries.' });
  }
});

app.patch('/api/admin/inquiries/:id/note', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const note = String(req.body?.admin_note ?? '').slice(0, 2000);
    const updated = await ContactSubmission.findByIdAndUpdate(
      req.params.id,
      { admin_note: note },
      { returnDocument: 'after' }
    );
    if (!updated) return res.status(404).json({ error: 'Inquiry not found.' });
    res.json({ success: true, inquiry: { ...toPlain(updated), id: updated._id } });
  } catch (err) {
    console.error('[Error] Updating inquiry note:', err);
    res.status(500).json({ error: 'Failed to update note.' });
  }
});

app.post('/api/admin/inquiries/:id/notes', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const text = String(req.body?.text ?? '').trim().slice(0, 2000);
    if (!text) return res.status(400).json({ error: 'Note text is required.' });
    const existing = await ContactSubmission.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Inquiry not found.' });
    const plain = toPlain(existing);
    const notes = Array.isArray(plain.notes) ? plain.notes.slice() : [];
    notes.push({
      id: 'note_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      text,
      created_at: new Date()
    });
    const updated = await ContactSubmission.findByIdAndUpdate(
      req.params.id,
      { notes },
      { returnDocument: 'after' }
    );
    if (!updated) return res.status(404).json({ error: 'Inquiry not found.' });
    res.json({ success: true, inquiry: { ...toPlain(updated), id: updated._id } });
  } catch (err) {
    console.error('[Error] Adding inquiry note:', err);
    res.status(500).json({ error: 'Failed to add note.' });
  }
});

app.delete('/api/admin/inquiries/:id/notes/:noteId', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const existing = await ContactSubmission.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Inquiry not found.' });
    const plain = toPlain(existing);
    const notes = (Array.isArray(plain.notes) ? plain.notes : [])
      .filter((note) => note.id?.toString() !== req.params.noteId?.toString());
    const updated = await ContactSubmission.findByIdAndUpdate(
      req.params.id,
      { notes },
      { returnDocument: 'after' }
    );
    if (!updated) return res.status(404).json({ error: 'Inquiry not found.' });
    res.json({ success: true, inquiry: { ...toPlain(updated), id: updated._id } });
  } catch (err) {
    console.error('[Error] Deleting inquiry note:', err);
    res.status(500).json({ error: 'Failed to delete note.' });
  }
});

app.delete('/api/admin/inquiries/:id', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const deleted = await ContactSubmission.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Inquiry not found.' });
    res.json({ success: true, message: 'Inquiry deleted.' });
  } catch (err) {
    console.error('[Error] Deleting inquiry:', err);
    res.status(500).json({ error: 'Failed to delete inquiry.' });
  }
});

app.get('/api/admin/reviews', authenticateToken, async (req, res) => {
  try {
    const reviews = await GuestReview.find().sort({ created_at: -1 }).lean();
    res.json(reviews.map((review) => ({ ...review, id: review._id })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to load guest reviews.' });
  }
});

app.delete('/api/admin/reviews/:id', authenticateToken, requireWritableRole, async (req, res) => {
  try {
    const deleted = await GuestReview.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Review not found.' });
    res.json({ success: true, message: 'Review deleted.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete review.' });
  }
});

// Database error handling
app.use('/api', (req, res) => {
  res.status(404).type('application/json').json({
    success: false,
    error: `API route not found: ${req.method} ${req.path}`
  });
});

app.use((err, req, res, next) => {
  if (err.name === 'MongooseError' || err.name === 'MongoNetworkError' || (err.message && err.message.includes('buffering timed out'))) {
    console.warn('[AI Studio] Database offline — returning fallback');
    return res.status(503).type('application/json').json({ error: 'Database service offline' });
  }
  console.error('[Server Error]:', err);
  res.status(500).type('application/json').json({ error: err.message || 'Internal server error' });
});

export async function startServer(port = PORT) {
  await connectDb();
  return new Promise((resolve) => {
    const server = app.listen(port, '0.0.0.0', () => {
      console.log(`[Samthar Server] Running on http://0.0.0.0:${port}`);
      resolve(server);
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer();
}
