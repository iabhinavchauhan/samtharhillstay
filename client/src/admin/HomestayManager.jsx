import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Plus,
  Trash2,
  Upload,
  Link2,
  Image as ImageIcon,
  Video,
  Phone,
  Check,
} from 'lucide-react';
import ImagePickerModal from './ImagePickerModal';
import { CURRENCY_SYMBOL, formatPrice } from '../utils/currency';
import { apiFetch } from '../utils/api';
import { useAuth } from './AuthContext.js';
import { getVideoEmbedUrl, normalizeGalleryMedia } from '../utils/galleryMedia';
import { resolveImage } from '../utils/resolveImage';
import { homestays as defaultHomestays } from '../data/resortData';

const THUMB_PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="100%" height="100%" fill="#0a1711"/><text x="50%" y="50%" fill="#caa34b" font-family="sans-serif" font-size="14" text-anchor="middle" dominant-baseline="middle">Preview unavailable</text></svg>'
);

function handleThumbError(event) {
  const img = event.currentTarget;
  if (img.dataset.fallbackApplied === 'true') return;
  img.dataset.fallbackApplied = 'true';
  img.src = THUMB_PLACEHOLDER;
}

function completeHomestays(savedHomestays = []) {
  const matchedSavedIndexes = new Set();
  const completedDefaults = defaultHomestays.map((defaultStay) => {
    const defaultName = (defaultStay.name || '').trim().toLowerCase();
    const savedIndex = savedHomestays.findIndex((stay, index) => (
      !matchedSavedIndexes.has(index) &&
      ((stay.slug && stay.slug === defaultStay.slug) || (stay.name || '').trim().toLowerCase() === defaultName)
    ));
    if (savedIndex === -1) return defaultStay;
    matchedSavedIndexes.add(savedIndex);
    const savedStay = savedHomestays[savedIndex];
    const completedStay = { ...defaultStay, ...savedStay, contact: { ...defaultStay.contact, ...savedStay.contact } };
    if (!savedStay.galleryCustomized && !savedStay.gallery?.length) {
      completedStay.gallery = defaultStay.gallery || [];
    }
    return completedStay;
  });
  return [...completedDefaults, ...savedHomestays.filter((_, index) => !matchedSavedIndexes.has(index))];
}

export default function HomestayManager({ content, onChange, readOnly = false }) {
  const { token } = useAuth();
  const contentRef = useRef(content);
  useEffect(() => {
    contentRef.current = content;
  }, [content]);
  const [selectedStayIndex, setSelectedStayIndex] = useState(0);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageTargetCallback, setImageTargetCallback] = useState(null);
  const [galleryType, setGalleryType] = useState({ gallery: 'image', cardGallery: 'image' });
  const [galleryUrl, setGalleryUrl] = useState({ gallery: '', cardGallery: '' });
  const [galleryUploading, setGalleryUploading] = useState({ gallery: false, cardGallery: false, mainImage: false });
  const [galleryError, setGalleryError] = useState({ gallery: '', cardGallery: '', mainImage: '' });
  const [mainImageUrl, setMainImageUrl] = useState('');

  const homestays = completeHomestays(content.homestays || [])
  const currentStay = homestays[selectedStayIndex] || homestays[0]

  const openImagePicker = (cb) => {
    setImageTargetCallback(() => cb);
    setImageModalOpen(true);
  };

  const updateStayAt = (stayIndex, key, val) => {
    const latestContent = contentRef.current;
    const updated = completeHomestays(latestContent.homestays || []);
    if (!updated[stayIndex]) return;
    updated[stayIndex] = {
      ...updated[stayIndex],
      [key]: val
    };
    if (key === 'gallery') updated[stayIndex].galleryCustomized = true;
    onChange({ ...latestContent, homestays: updated, homestayDefaultsReconciled: true });
  };

  const updateStay = (key, val) => updateStayAt(selectedStayIndex, key, val);

  const addGalleryUrl = (field = 'gallery') => {
    const url = (galleryUrl[field] || '').trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url) && !url.startsWith('/uploads/')) {
      setGalleryError((prev) => ({ ...prev, [field]: 'Use a full http(s) URL or an uploaded /uploads/ path.' }));
      return;
    }
    const item = (galleryType[field] || 'image') === 'video' ? { type: 'video', url } : url;
    updateStay(field, [...(currentStay[field] || []), item]);
    setGalleryUrl((prev) => ({ ...prev, [field]: '' }));
    setGalleryError((prev) => ({ ...prev, [field]: '' }));
  };

  const uploadGalleryFile = async (event, field = 'gallery') => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const uploadStayIndex = selectedStayIndex;
    const isVideo = file.type.startsWith('video/');
    if (!isVideo && !file.type.startsWith('image/')) {
      setGalleryError((prev) => ({ ...prev, [field]: 'Choose an image or video file.' }));
      input.value = '';
      return;
    }

    setGalleryUploading((prev) => ({ ...prev, [field]: true }));
    setGalleryError((prev) => ({ ...prev, [field]: '' }));
    const formData = new FormData();
    formData.append('file', file);
    formData.append('altText', `${currentStay.name} gallery ${file.name}`);
    try {
      const response = await apiFetch('/api/admin/homestay-gallery/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not upload this media file.');
      const item = isVideo ? { type: 'video', url: data.media.url } : data.media.url;
      const latestContent = contentRef.current;
      const latestHomestays = completeHomestays(latestContent.homestays || []);
      const latestStay = latestHomestays[uploadStayIndex];
      if (latestStay) updateStayAt(uploadStayIndex, field, [...(latestStay[field] || []), item]);
    } catch (error) {
      setGalleryError((prev) => ({ ...prev, [field]: error.message || 'Could not upload this media file.' }));
    } finally {
      setGalleryUploading((prev) => ({ ...prev, [field]: false }));
      input.value = '';
    }
  };

  const uploadMainImageFile = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setGalleryError((prev) => ({ ...prev, mainImage: 'Choose an image file.' }));
      input.value = '';
      return;
    }

    const uploadStayIndex = selectedStayIndex;
    setGalleryUploading((prev) => ({ ...prev, mainImage: true }));
    setGalleryError((prev) => ({ ...prev, mainImage: '' }));
    const formData = new FormData();
    formData.append('file', file);
    formData.append('altText', `${currentStay.name} main image`);
    try {
      const response = await apiFetch('/api/admin/homestay-gallery/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not upload main image.');
      updateStayAt(uploadStayIndex, 'mainImage', data.media.url);
    } catch (error) {
      setGalleryError((prev) => ({ ...prev, mainImage: error.message || 'Could not upload this image.' }));
    } finally {
      setGalleryUploading((prev) => ({ ...prev, mainImage: false }));
      input.value = '';
    }
  };

  const deleteGalleryItem = (mediaIndex, field = 'gallery') => {
    updateStay(field, (currentStay[field] || []).filter((_, index) => index !== mediaIndex));
  };

  const renderGalleryBlock = (field, heading, description) => (
    <div className="space-y-4 border-t border-white/10 pt-5">
      <div>
        <h4 className="text-sm font-bold text-white">{heading}</h4>
        <p className="mt-1 text-xs text-white/50">{description}</p>
      </div>

      <div className="grid gap-3 rounded-xl border border-white/10 bg-[#0a1711] p-4 md:grid-cols-[150px_minmax(0,1fr)_auto_auto] md:items-end">
        <label className="block text-xs font-semibold text-white/70">Media type
          <select value={galleryType[field] || 'image'} onChange={(e) => setGalleryType((prev) => ({ ...prev, [field]: e.target.value }))} className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#10281e] px-3 py-2.5 text-xs text-white">
            <option value="image">Photo</option>
            <option value="video">Video</option>
          </select>
        </label>
        <label className="block text-xs font-semibold text-white/70">Media URL
          <input value={galleryUrl[field] || ''} onChange={(e) => setGalleryUrl((prev) => ({ ...prev, [field]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addGalleryUrl(field); } }} placeholder={(galleryType[field] || 'image') === 'video' ? 'MP4, YouTube, or Vimeo URL' : 'Image URL'} className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#10281e] px-3 py-2.5 text-xs text-white placeholder:text-white/35" />
        </label>
        <button type="button" onClick={() => addGalleryUrl(field)} disabled={!(galleryUrl[field] || '').trim()} className="inline-flex items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40">
          <Link2 className="h-3.5 w-3.5" />Add URL
        </button>
        <label className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold text-[#10281e] transition ${galleryUploading[field] ? 'bg-[#caa34b]/60' : 'bg-[#caa34b] hover:bg-[#d8b85e]'}`}>
          <Upload className="h-3.5 w-3.5" />{galleryUploading[field] ? 'Uploading…' : 'Upload from computer'}
          <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => uploadGalleryFile(e, field)} disabled={galleryUploading[field]} />
        </label>
      </div>
      {galleryError[field] && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">{galleryError[field]}</p>}

      {(currentStay[field] || []).length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {(currentStay[field] || []).map((item, mediaIndex) => {
            const media = normalizeGalleryMedia(item);
            const embedUrl = media.type === 'video' ? getVideoEmbedUrl(media.url) : '';
            const mediaUrl = resolveImage(media.url, `${currentStay.slug}-${field}-${mediaIndex}`);
            return (
              <div key={`${media.type}-${media.url || mediaIndex}`} className="group relative overflow-hidden rounded-xl border border-white/10 bg-black/30">
                {media.type === 'video' ? embedUrl ? (
                  <iframe src={embedUrl} title={`${currentStay.name} video ${mediaIndex + 1}`} className="h-32 w-full border-0 sm:h-40" loading="lazy" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen />
                ) : (
                  <video src={mediaUrl} poster={media.poster ? resolveImage(media.poster, `${currentStay.slug}-poster-${mediaIndex}`) : undefined} controls playsInline preload="metadata" className="h-32 w-full object-cover sm:h-40" />
                ) : (
                  <img src={mediaUrl} alt={`${currentStay.name} ${field} ${mediaIndex + 1}`} loading="lazy" decoding="async" onError={handleThumbError} className="h-32 w-full object-cover sm:h-40" />
                )}
                <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <span className="flex min-w-0 items-center gap-1.5 truncate text-[10px] font-medium text-white/70"><span className="shrink-0 text-[#caa34b]">{media.type === 'video' ? <Video className="h-3.5 w-3.5" /> : <ImageIcon className="h-3.5 w-3.5" />}</span><span className="truncate">{media.type === 'video' ? 'Video' : 'Photo'} {mediaIndex + 1}</span></span>
                  <button type="button" onClick={() => deleteGalleryItem(mediaIndex, field)} aria-label={`Remove ${field} item ${mediaIndex + 1}`} className="shrink-0 rounded-md p-1 text-red-300 transition hover:bg-red-500/15"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-white/15 px-4 py-8 text-center text-xs text-white/45">No media yet. Add a photo or video above.</div>
      )}
    </div>
  );

  const updateRoom = (roomIdx, key, val) => {
    const rooms = [...(currentStay.rooms || [])];
    rooms[roomIdx] = { ...rooms[roomIdx], [key]: val };
    updateStay('rooms', rooms);
  };

  const addRoom = () => {
    const rooms = [...(currentStay.rooms || [])];
    rooms.push({
      name: 'New Luxury Suite',
      description: 'Spacious suite with balcony, wooden finishes, and forest vistas.',
      price: 110
    });
    updateStay('rooms', rooms);
  };

  const deleteRoom = (roomIdx) => {
    const rooms = currentStay.rooms.filter((_, idx) => idx !== roomIdx);
    updateStay('rooms', rooms);
  };

  const addNewStay = () => {
    const newStay = {
      slug: `homestay-${Date.now()}`,
      name: 'New Hillside Stay',
      location: 'Kalimpong Hills, West Bengal',
      tagline: 'A quiet mountain sanctuary surrounded by nature and bird songs.',
      description: 'Handcrafted rooms, local organic farm meals, and cozy verandas.',
      detail: 'Perfect for long peaceful stays, remote working, and valley outlooks.',
      mainImage: 'https://thepinegetaways.com/images/homestays/mairung.jpg',
      gallery: [
        'https://thepinegetaways.com/images/gallery/views-kanchenjunga.jpg',
        'https://thepinegetaways.com/images/gallery/rooms-blue-floral.jpg'
      ],
      points: ['Mountain valley views', 'Bonfire and BBQ', 'Warm host family'],
      amenities: ['Wi-Fi', 'Balcony', 'Breakfast Included'],
      attractions: ['Pine trails', 'Viewpoint'],
      priceStarting: 100,
      originalPrice: 0,
      currency: 'INR',
      priceLabel: 'per night',
      badge: 'New Stay',
      rooms: [
        { name: 'Valley Room', description: 'Serene mountain views with pine wood interior.', price: 100 }
      ],
      contact: {
        phone: '+91 98765 43210',
        email: 'stay@newhomestay.com',
        whatsapp: '+91 98765 43210',
        address: 'Location, State'
      }
    };

    const updated = [...homestays, newStay];
    onChange({ ...content, homestays: updated, homestayDefaultsReconciled: true });
    setSelectedStayIndex(updated.length - 1);
  };

  const deleteCurrentStay = () => {
    if (homestays.length <= 1) {
      alert('You must keep at least one homestay on the website.');
      return;
    }
    if (!window.confirm(`Delete ${currentStay.name}?`)) return;

    const updated = homestays.filter((_, idx) => idx !== selectedStayIndex);
    onChange({ ...content, homestays: updated, homestayDefaultsReconciled: true });
    setSelectedStayIndex(0);
  };

  return (
    <div className="space-y-6">
      <fieldset disabled={readOnly} className="min-w-0 space-y-6 border-0 p-0">
        <legend className="sr-only">Homestay editing controls</legend>
      {/* Header */}
      <div className="bg-[#10281e] p-5 rounded-2xl border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#caa34b]" />
            {readOnly ? 'Homestays & Offerings' : 'Homestays & Offerings Management'}
          </h2>
          <p className="text-xs text-white/60 mt-1">
            {readOnly
              ? 'Browse homestay listings, descriptions, room categories, pricing, and photo galleries.'
              : 'Manage homestay listings, descriptions, room categories, pricing, and photo galleries.'}
          </p>
        </div>

        <button
          onClick={addNewStay}
          className="px-4 py-2.5 bg-[#caa34b] hover:bg-[#d8b85e] text-[#10281e] font-semibold text-xs rounded-xl flex items-center gap-2 transition shadow-md"
        >
          <Plus className="w-4 h-4" />
          Add New Homestay
        </button>
      </div>

      {/* Homestays page header image */}
      <div className="bg-[#10281e] p-5 rounded-2xl border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#0a1711]">
            <img
              src={resolveImage(content.homestaysPage?.headerImage || homestays[0]?.mainImage || homestays[0]?.image, window.location.origin)}
              onError={handleThumbError}
              alt="Homestays page header"
              className="h-full w-full object-cover"
            />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Homestays Page Header Image</h3>
            <p className="text-xs text-white/60 mt-1 max-w-md">
              Image shown on the right side of the “Stay collection” banner on the Homestays page. Leave empty to use the first homestay photo.
            </p>
            {!content.homestaysPage?.headerImage && (
              <p className="text-[11px] text-[#caa34b] mt-1">Currently showing the default (first homestay) image.</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openImagePicker((url) => {
              const latest = contentRef.current || content;
              onChange({ ...latest, homestaysPage: { ...latest.homestaysPage, headerImage: url } });
            })}
            className="px-4 py-2 bg-[#caa34b] text-[#10281e] font-bold text-xs rounded-xl shadow hover:bg-[#d8b85e] transition"
          >
            {content.homestaysPage?.headerImage ? 'Change Image' : 'Add Image'}
          </button>
          {content.homestaysPage?.headerImage && (
            <button
              type="button"
              onClick={() => {
                const latest = contentRef.current || content;
                onChange({ ...latest, homestaysPage: { ...latest.homestaysPage, headerImage: '' } });
              }}
              className="px-3 py-2 bg-white/10 text-white text-xs font-semibold rounded-xl hover:bg-white/20 transition"
            >
              Remove
            </button>
          )}
        </div>
      </div>

      {/* Admin-only global discount control */}
      <div className="bg-gradient-to-r from-[#1a3a2c] to-[#10281e] p-5 rounded-2xl border border-[#caa34b]/30">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <span className="text-[#caa34b]">%</span>
              Global Price Discount
            </h3>
            <p className="text-xs text-white/60 mt-1 max-w-md">
              Apply a site-wide discount on all homestay prices. This is only visible to admins and updates the prices shown on the website.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(content.discount?.enabled)}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  const currentPercent = Number(content.discount?.percent) || 0;
                  onChange({
                    ...content,
                    discount: { enabled, percent: enabled && !currentPercent ? 10 : currentPercent },
                  });
                }}
                className="h-4 w-4 accent-[#caa34b]"
              />
              Enable discount
            </label>
            <select
              value={Number(content.discount?.percent) || 0}
              onChange={(e) => {
                const percent = Number(e.target.value);
                onChange({
                  ...content,
                  discount: { enabled: percent > 0, percent },
                });
              }}
              className="bg-[#0b1d15] text-white text-xs font-semibold rounded-xl border border-white/15 px-3 py-2 focus:outline-none focus:border-[#caa34b]"
            >
              <option value={0}>No discount</option>
              <option value={10}>10% off</option>
              <option value={20}>20% off</option>
              <option value={30}>30% off</option>
              <option value={40}>40% off</option>
              <option value={50}>50% off</option>
            </select>
            {Boolean(content.discount?.enabled) && Number(content.discount?.percent) > 0 && (
              <span className="text-[11px] font-bold text-[#caa34b] bg-[#caa34b]/15 border border-[#caa34b]/40 px-3 py-1.5 rounded-full">
                {Number(content.discount.percent)}% OFF applied site-wide
              </span>
            )}
          </div>
        </div>
      </div>
      </fieldset>

      {/* Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {homestays.map((stay, idx) => (
          <button
            key={stay.slug || idx}
            onClick={() => setSelectedStayIndex(idx)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
              selectedStayIndex === idx
                ? 'bg-[#caa34b] text-[#10281e] border-[#caa34b] shadow-md'
                : 'bg-[#10281e] text-white/70 border-white/10 hover:border-white/30'
            }`}
          >
            <span>{stay.name}</span>
            <span className="text-[10px] opacity-80">
              ({formatPrice(stay.priceStarting)})
            </span>
          </button>
        ))}
      </div>

      {currentStay && (
        <fieldset disabled={readOnly} className="min-w-0 border-0 p-0">
          <legend className="sr-only">Homestay details</legend>
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>{readOnly ? 'Viewing' : 'Editing'}: {currentStay.name}</span>
                <span className="text-[10px] bg-[#caa34b]/20 text-[#caa34b] px-2 py-0.5 rounded-full border border-[#caa34b]/40">
                  {currentStay.badge || 'Featured'}
                </span>
              </h3>
              <p className="text-xs text-white/50">{currentStay.location}</p>
            </div>

            <button
              onClick={deleteCurrentStay}
              className="px-3 py-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs font-semibold rounded-lg flex items-center gap-1.5 border border-red-500/30 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Homestay
            </button>
          </div>

          {/* Core Info */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Homestay Name</label>
              <input
                type="text"
                value={currentStay.name || ''}
                onChange={(e) => updateStay('name', e.target.value)}
                className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Location Label</label>
              <input
                type="text"
                value={currentStay.location || ''}
                onChange={(e) => updateStay('location', e.target.value)}
                className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Card Badge Tag</label>
              <input
                type="text"
                value={currentStay.badge || ''}
                onChange={(e) => updateStay('badge', e.target.value)}
                placeholder="e.g. Popular Choice"
                className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
              />
            </div>
          </div>

          {/* Pricing Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-xl bg-[#0a1711] border border-white/10">
            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Starting Price Value</label>
              <input
                type="number"
                value={currentStay.priceStarting || 0}
                onChange={(e) => updateStay('priceStarting', parseFloat(e.target.value) || 0)}
                className="w-full bg-[#10281e] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Original Price (strikethrough)</label>
              <input
                type="number"
                value={currentStay.originalPrice || 0}
                onChange={(e) => updateStay('originalPrice', parseFloat(e.target.value) || 0)}
                placeholder="0 = auto"
                className="w-full bg-[#10281e] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white font-bold"
              />
              <p className="mt-1 text-[10px] text-white/40">Shown crossed out next to the price. 0 = auto-calculated.</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Currency</label>
              <select
                value={currentStay.currency || 'INR'}
                onChange={(e) => updateStay('currency', e.target.value)}
                className="w-full bg-[#10281e] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
              >
                <option value="INR">INR (₹)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Price Unit Label</label>
              <input
                type="text"
                value={currentStay.priceLabel || 'per night'}
                onChange={(e) => updateStay('priceLabel', e.target.value)}
                className="w-full bg-[#10281e] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-white/70 mb-1">Tagline</label>
            <input
              type="text"
              value={currentStay.tagline || ''}
              onChange={(e) => updateStay('tagline', e.target.value)}
              className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-white/70 mb-1">Short Description</label>
            <textarea
              rows={2}
              value={currentStay.description || ''}
              onChange={(e) => updateStay('description', e.target.value)}
              className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
            />
          </div>

          {/* Highlights / Points (Bullet points on homestay cards) */}
          <div className="pt-4 border-t border-white/10 space-y-4">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Check className="w-4 h-4 text-[#caa34b]" />
              Highlights / Key Points
            </h4>
            <p className="text-[11px] text-white/50">These appear as checkmark bullet points on the homestay card and details page.</p>
            {(currentStay.points || []).map((point, idx) => (
              <div key={idx} className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#10281e] p-2">
                <input
                  type="text"
                  value={point}
                  onChange={(e) => {
                    const updated = [...(currentStay.points || [])];
                    updated[idx] = e.target.value;
                    updateStay('points', updated);
                  }}
                  className="flex-1 bg-[#0a1711] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const updated = (currentStay.points || []).filter((_, i) => i !== idx);
                    updateStay('points', updated);
                  }}
                  className="text-red-400 hover:text-red-300 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                const items = currentStay.points || [];
                updateStay('points', [...items, 'New highlight']);
              }}
              className="px-3 py-1.5 bg-[#caa34b] text-[#10281e] font-semibold text-xs rounded-lg flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Highlight
            </button>
          </div>

          {/* Contact Details */}
          <div className="pt-4 border-t border-white/10 space-y-4">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#caa34b]" />
              Contact Details
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Phone</label>
                <input
                  type="tel"
                  value={currentStay.contact?.phone || ''}
                  onChange={(e) => updateStay('contact', { ...currentStay.contact, phone: e.target.value })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                  placeholder="+91 98765 43210"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">WhatsApp</label>
                <input
                  type="tel"
                  value={currentStay.contact?.whatsapp || ''}
                  onChange={(e) => updateStay('contact', { ...currentStay.contact, whatsapp: e.target.value })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                  placeholder="+91 98765 43210"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Email</label>
                <input
                  type="email"
                  value={currentStay.contact?.email || ''}
                  onChange={(e) => updateStay('contact', { ...currentStay.contact, email: e.target.value })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                  placeholder="stay@homestay.com"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Address</label>
                <input
                  type="text"
                  value={currentStay.contact?.address || ''}
                  onChange={(e) => updateStay('contact', { ...currentStay.contact, address: e.target.value })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                  placeholder="Location, State"
                />
              </div>
            </div>
          </div>

          {/* Featured Main Image */}
          <div className="pt-2 space-y-3">
            <label className="block text-xs font-semibold text-white/70">Featured Main Image</label>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-xl border border-white/10 bg-[#0a1711] p-4">
              <div className="w-40 h-24 rounded-xl overflow-hidden border border-white/15 bg-black/40 shrink-0">
                <img
                  src={resolveImage(currentStay.mainImage || currentStay.image, `${currentStay.slug || currentStay.name}-main`)}
                  alt={currentStay.name || 'Homestay main image'}
                  loading="lazy"
                  decoding="async"
                  onError={handleThumbError}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      openImagePicker((newImg) => updateStay('mainImage', newImg));
                    }}
                    className="px-4 py-2 bg-[#caa34b] text-[#10281e] font-bold text-xs rounded-xl shadow hover:bg-[#d8b85e] transition"
                  >
                    Change Main Image
                  </button>
                  <label className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10 ${galleryUploading.mainImage ? 'opacity-60 pointer-events-none' : ''}`}>
                    <Upload className="h-3.5 w-3.5 text-[#caa34b]" />
                    {galleryUploading.mainImage ? 'Uploading…' : 'Upload from computer'}
                    <input type="file" accept="image/*" className="hidden" onChange={uploadMainImageFile} disabled={galleryUploading.mainImage} />
                  </label>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={mainImageUrl}
                    onChange={(e) => setMainImageUrl(e.target.value)}
                    placeholder="Or paste main image URL (https://... or /uploads/...)"
                    className="flex-1 rounded-lg border border-white/10 bg-[#10281e] px-3 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#caa34b]"
                  />
                  <button
                    type="button"
                    disabled={!mainImageUrl.trim()}
                    onClick={() => {
                      const trimmed = mainImageUrl.trim();
                      if (!trimmed) return;
                      updateStay('mainImage', trimmed);
                      setMainImageUrl('');
                    }}
                    className="rounded-lg bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Apply URL
                  </button>
                </div>
                {galleryError.mainImage && (
                  <p role="alert" className="rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                    {galleryError.mainImage}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Card Gallery (shown on the Homestays card "View Gallery") */}
          {renderGalleryBlock(
            'cardGallery',
            'Card Gallery (View Gallery on cards)',
            'Photos and videos shown when a visitor clicks "View Gallery" on the homestay card. This is separate from the details page gallery.'
          )}

          {/* Homestay Details Gallery */}
          {renderGalleryBlock(
            'gallery',
            'View Details Gallery',
            'Photos and videos shown on the homestay details page. This is separate from the card gallery.'
          )}

          {/* Rooms and Pricing Table */}
          <div className="pt-4 border-t border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-white">Room Types & Pricing Tiers</h4>
                <p className="text-xs text-white/50">Each homestay can offer distinct suites or room choices.</p>
              </div>
              <button
                type="button"
                onClick={addRoom}
                className="px-3 py-1.5 bg-[#caa34b] text-[#10281e] font-semibold text-xs rounded-lg flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Room Tier
              </button>
            </div>

            <div className="space-y-3">
              {(currentStay.rooms || []).map((room, rIdx) => (
                <div key={room.name || rIdx} className="space-y-4 rounded-xl border border-white/10 bg-[#0a1711] p-4">
                  <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                    <div className="w-full flex-1 space-y-2">
                      <input
                        type="text"
                        value={room.name || ''}
                        onChange={(e) => updateRoom(rIdx, 'name', e.target.value)}
                        placeholder="Room Name"
                        className="w-full rounded-lg border border-white/10 bg-[#10281e] px-3 py-1.5 text-xs font-bold text-white"
                      />
                      <input
                        type="text"
                        value={room.description || ''}
                        onChange={(e) => updateRoom(rIdx, 'description', e.target.value)}
                        placeholder="Room Description"
                        className="w-full rounded-lg border border-white/10 bg-[#10281e] px-3 py-1.5 text-xs text-white/70"
                      />
                    </div>
                    <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-start">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-[#caa34b]">{CURRENCY_SYMBOL}</span>
                        <input
                          type="number"
                          value={room.price || 0}
                          onChange={(e) => updateRoom(rIdx, 'price', parseFloat(e.target.value) || 0)}
                          className="w-24 rounded-lg border border-white/10 bg-[#10281e] px-2 py-1.5 text-center text-xs font-bold text-white"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteRoom(rIdx)}
                        aria-label={`Delete ${room.name || 'room'}`}
                        className="rounded p-1.5 text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        </fieldset>
      )}

      <ImagePickerModal
        isOpen={imageModalOpen && !readOnly}
        onClose={() => setImageModalOpen(false)}
        onSelect={(url) => {
          if (imageTargetCallback) imageTargetCallback(url);
        }}
      />
    </div>
  );
}

