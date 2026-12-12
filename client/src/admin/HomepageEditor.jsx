import { useContext, useState } from 'react';
import {
  Home,
  Plus,
  Trash2,
  Edit3,
  MoveUp,
  MoveDown,
  Sparkles,
  Layers,
  Mail
} from 'lucide-react';
import ImagePickerModal from './ImagePickerModal';
import { resolveImage } from '../utils/resolveImage'
import { ResortContext } from '../context/ResortContext.js'
import { defaultDestinations, defaultExperiences, homestays as defaultHomestays } from '../data/resortData'

// Mirrors ResortContext.reconcileHomestays so the editor shows exactly the stays
// rendered on the live homepage (saved stays merged over the built-in defaults).
function reconcileHomestays(savedHomestays = []) {
  const matchedSavedIndexes = new Set()
  const completedDefaults = defaultHomestays.map((defaultStay) => {
    const defaultName = (defaultStay.name || '').trim().toLowerCase()
    const savedIndex = savedHomestays.findIndex((stay, index) => (
      !matchedSavedIndexes.has(index) &&
      ((stay.slug && stay.slug === defaultStay.slug) || (stay.name || '').trim().toLowerCase() === defaultName)
    ))
    if (savedIndex === -1) return defaultStay
    matchedSavedIndexes.add(savedIndex)
    const savedStay = savedHomestays[savedIndex]
    return { ...defaultStay, ...savedStay, contact: { ...defaultStay.contact, ...savedStay.contact } }
  })
  return [...completedDefaults, ...savedHomestays.filter((_, index) => !matchedSavedIndexes.has(index))]
}

// Default welcome popup values (matching server/db.js defaults)
const defaultWelcomePopup = {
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
}

export default function HomepageEditor({ content, publishedContent, onChange, onNavigate, readOnly = false }) {
  const { reviews = [] } = useContext(ResortContext)
  const [activeSectionKey, setActiveSectionKey] = useState('hero');
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageTargetCallback, setImageTargetCallback] = useState(null);

  const homepage = content.homepage || {};
  const welcomePopup = homepage.welcomePopup || defaultWelcomePopup
  const homepageStays = reconcileHomestays(content.homestays || [])
  const destinationItems = Array.isArray(homepage.destinations?.items)
    ? homepage.destinations.items
    : Array.isArray(publishedContent?.homepage?.destinations?.items)
      ? publishedContent.homepage.destinations.items
      : defaultDestinations.items
  const experienceItems = Array.isArray(homepage.experiences?.items)
    ? homepage.experiences.items
    : Array.isArray(publishedContent?.homepage?.experiences?.items)
      ? publishedContent.homepage.experiences.items
      : defaultExperiences.items

  // The hero slideshow must mirror what the live website shows. Prefer the draft's
  // own list, but fall back to the published list when the draft has none, so the
  // portal never appears empty while the website still renders images.
  const draftHeroImages = Array.isArray(homepage.hero?.images) ? homepage.hero.images : []
  const publishedHeroImages = Array.isArray(publishedContent?.homepage?.hero?.images)
    ? publishedContent.homepage.hero.images
    : []
  const heroImages = draftHeroImages.length > 0 ? draftHeroImages : publishedHeroImages

  const persistHomestays = (stays) => onChange({ ...content, homestays: stays, homestayDefaultsReconciled: true })

  const addHomestay = () => {
    const newStay = {
      slug: `homestay-${Date.now()}`,
      name: 'New Hillside Stay',
      location: 'Kalimpong Hills, West Bengal',
      tagline: 'A quiet mountain sanctuary surrounded by nature and bird songs.',
      description: 'Handcrafted rooms, local organic farm meals, and cozy verandas.',
      detail: 'Perfect for long peaceful stays, remote working, and valley outlooks.',
      mainImage: '',
      gallery: [],
      points: ['Mountain valley views', 'Bonfire and BBQ', 'Warm host family'],
      amenities: ['Wi-Fi', 'Balcony', 'Breakfast Included'],
      attractions: ['Pine trails', 'Viewpoint'],
      priceStarting: 100,
      originalPrice: 0,
      currency: 'INR',
      priceLabel: 'per night',
      badge: 'New Stay',
      rooms: [{ name: 'Valley Room', description: 'Serene mountain views with pine wood interior.', price: 100 }],
      contact: { phone: '+91 98765 43210', email: 'stay@newhomestay.com', whatsapp: '+91 98765 43210', address: 'Location, State' }
    }
    persistHomestays([...homepageStays, newStay])
  }

  const removeHomestay = (idx) => {
    if (homepageStays.length <= 1) {
      alert('You must keep at least one homestay on the website.')
      return
    }
    if (!window.confirm(`Remove ${homepageStays[idx].name || 'this homestay'}?`)) return
    persistHomestays(homepageStays.filter((_, i) => i !== idx))
  }

  const moveHomestay = (idx, dir) => {
    const targetIdx = idx + dir
    if (targetIdx < 0 || targetIdx >= homepageStays.length) return
    const next = [...homepageStays]
    const [moved] = next.splice(idx, 1)
    next.splice(targetIdx, 0, moved)
    persistHomestays(next)
  }

  const openImagePicker = (callback) => {
    setImageTargetCallback(() => callback);
    setImageModalOpen(true);
  };

  const handleImageSelected = (url) => {
    if (imageTargetCallback) {
      imageTargetCallback(url);
    }
  };

  const updateHp = (section, key, val) => {
    const updated = {
      ...homepage,
      [section]: {
        ...homepage[section],
        [key]: val
      }
    };
    onChange({ ...content, homepage: updated });
  };

  const updateGalleryItem = (idx, changes) => {
    const items = [...(homepage.gallerySection?.items || [])];
    items[idx] = { ...items[idx], ...changes };
    updateHp('gallerySection', 'items', items);
  };

  const updateDestinationItem = (idx, changes) => {
    const items = [...destinationItems];
    items[idx] = { ...items[idx], ...changes };
    updateHp('destinations', 'items', items);
  };

  const addDestination = () => {
    updateHp('destinations', 'items', [
      ...destinationItems,
      {
        name: 'New Excursion',
        desc: 'Add excursion details and mountain scenery.',
        image: defaultDestinations.items[0].image,
        tags: [],
      },
    ]);
  };

  const removeDestination = (idx) => {
    updateHp('destinations', 'items', destinationItems.filter((_, index) => index !== idx));
  };

  const updateExperienceItem = (idx, changes) => {
    const items = [...experienceItems];
    items[idx] = { ...items[idx], ...changes };
    updateHp('experiences', 'items', items);
  };

  const addExperience = () => {
    updateHp('experiences', 'items', [
      ...experienceItems,
      {
        number: String(experienceItems.length + 1).padStart(2, '0'),
        title: 'New Mountain Experience',
        desc: 'Details about this curated activity and landscape view.',
        image: defaultExperiences.items[0].image,
        alt: 'Experience photo',
      },
    ]);
  };

  const removeExperience = (idx) => {
    updateHp('experiences', 'items', experienceItems.filter((_, index) => index !== idx));
  };

  // Section Ordering & Visibility
  const defaultOrder = [
    'hero',
    'welcomePopup',
    'stays',
    'reasons',
    'experiences',
    'destinations',
    'clusters',
    'gallery',
    'reviews',
    'contactPage'
  ];
  
  // Merge saved order with defaults, ensuring welcomePopup is included
  const savedOrder = homepage.sectionsOrder || [];
  const hasWelcomePopup = savedOrder.includes('welcomePopup');
  const mergedOrder = hasWelcomePopup
    ? savedOrder
    : [...savedOrder.filter(s => defaultOrder.includes(s)), ...defaultOrder.filter(s => !savedOrder.includes(s))];
  
  const configuredOrder = mergedOrder.filter((section) => section !== 'faq' && section !== 'contact');
  const sectionsOrder = [...configuredOrder, ...['stays', 'reviews'].filter((section) => !configuredOrder.includes(section))];
  const displayedSectionsOrder = readOnly
    ? [...sectionsOrder, ...defaultOrder.filter((section) => !sectionsOrder.includes(section))]
    : sectionsOrder;

  const moveSection = (idx, dir) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= sectionsOrder.length) return;
    const newOrder = [...sectionsOrder];
    const [moved] = newOrder.splice(idx, 1);
    newOrder.splice(targetIdx, 0, moved);
    onChange({
      ...content,
      homepage: {
        ...homepage,
        sectionsOrder: newOrder
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#10281e] p-5 rounded-2xl border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Home className="w-5 h-5 text-[#caa34b]" />
            Homepage Section Builder & Content Manager
          </h2>
          <p className="text-xs text-white/60 mt-1">
            Edit text, headings, hero sliders, experiences, day trips, and section layouts on the homepage.
          </p>
        </div>
      </div>

      {/* Section Reordering Pill Navigator */}
      <div className="bg-[#10281e] p-4 rounded-2xl border border-white/10">
        <h3 className="text-xs font-bold uppercase tracking-wider text-white/70 mb-3 flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-[#caa34b]" />
          Section Order & Layout Architecture
        </h3>
        <div className="flex flex-wrap gap-2">
          {displayedSectionsOrder.map((sec, idx) => (
            <div
              key={sec}
              onClick={() => setActiveSectionKey(sec)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                activeSectionKey === sec
                  ? 'bg-[#caa34b] text-[#10281e] border-[#caa34b]'
                  : 'bg-[#0a1711] text-white/80 border-white/10 hover:border-white/30'
              }`}
            >
              <span className="capitalize">{sec}</span>
              {(sec === 'stays' || sec === 'gallery') && (
                <span className="text-[10px] opacity-75">
                  ({sec === 'stays' ? homepageStays.length : homepage.gallerySection?.items?.length || 0})
                </span>
              )}
              <div className="flex items-center gap-0.5 ml-1">
                <button
                  type="button"
                  disabled={readOnly || idx === 0}
                  onClick={(e) => {
                    e.stopPropagation();
                    moveSection(idx, -1);
                  }}
                  className="hover:text-white disabled:opacity-20"
                >
                  <MoveUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={readOnly || idx === displayedSectionsOrder.length - 1}
                  onClick={(e) => {
                    e.stopPropagation();
                    moveSection(idx, 1);
                  }}
                  className="hover:text-white disabled:opacity-20"
                >
                  <MoveDown className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Editor by Section */}
      <fieldset disabled={readOnly} className="min-w-0 border-0 p-0">
        <legend className="sr-only">Homepage section content</legend>

      {/* 1. HERO SECTION */}
      {activeSectionKey === 'hero' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#caa34b]" />
              Hero Banner Section
            </h3>
            <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={homepage.hero?.visible !== false}
                onChange={(e) => updateHp('hero', 'visible', e.target.checked)}
                className="rounded accent-[#caa34b]"
              />
              <span>Section Visible on Homepage</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Top Tagline / Subtitle Pill</label>
              <input
                type="text"
                value={homepage.hero?.tagline || ''}
                onChange={(e) => updateHp('hero', 'tagline', e.target.value)}
                className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Primary Call to Action Text</label>
              <input
                type="text"
                value={homepage.hero?.primaryButtonText || ''}
                onChange={(e) => updateHp('hero', 'primaryButtonText', e.target.value)}
                className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-white/70 mb-1">Main Headline (H1)</label>
            <input
              type="text"
              value={homepage.hero?.title || ''}
              onChange={(e) => updateHp('hero', 'title', e.target.value)}
              className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white font-medium focus:outline-none focus:border-[#caa34b]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-white/70 mb-1">Hero Description Paragraph</label>
            <textarea
              rows={3}
              value={homepage.hero?.subtitle || ''}
              onChange={(e) => updateHp('hero', 'subtitle', e.target.value)}
              className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
            />
          </div>

          {/* Hero Slider Images */}
          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold uppercase text-white/80">Hero Background Slideshow Images</h4>
              <button
                type="button"
                onClick={() => {
                  openImagePicker((newUrl) => {
                    updateHp('hero', 'images', [...heroImages, newUrl]);
                  });
                }}
                className="px-3 py-1.5 bg-[#caa34b] text-[#10281e] font-semibold text-xs rounded-lg flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Slide Image
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {heroImages.map((imgUrl, i) => (
                <div key={i} className="group relative rounded-xl overflow-hidden border border-white/15 h-28 bg-black/40">
                  <img
                    key={`${i}-${imgUrl}`}
                    src={resolveImage(imgUrl, `hero-slide-${i}`)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onError={(event) => {
                      if (event.currentTarget.dataset.fallback === 'true') return
                      event.currentTarget.dataset.fallback = 'true'
                      event.currentTarget.src = i % 2 === 0
                        ? '/images/field-notes/morning-view.jpg'
                        : '/images/field-notes/village-path.jpg'
                    }}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 transition">
                    <button
                      type="button"
                      onClick={() => {
                        openImagePicker((repUrl) => {
                          const updated = [...heroImages];
                          updated[i] = repUrl;
                          updateHp('hero', 'images', updated);
                        });
                      }}
                      className="p-1.5 bg-[#caa34b] text-[#10281e] rounded-lg text-xs"
                      title="Replace Image"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = heroImages.filter((_, idx) => idx !== i);
                        updateHp('hero', 'images', updated);
                      }}
                      className="p-1.5 bg-red-500 text-white rounded-lg text-xs"
                      title="Remove Slide"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Welcome Popup Section */}
      {activeSectionKey === 'welcomePopup' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#caa34b]" />
              Welcome Popup
            </h3>
            <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={welcomePopup.visible !== false}
                onChange={(e) => updateHp('welcomePopup', 'visible', e.target.checked)}
                className="rounded accent-[#caa34b]"
              />
              <span>Popup Visible on Homepage</span>
            </label>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0a1711] p-4 space-y-4">
            <h4 className="text-xs font-bold uppercase text-white/70 border-b border-white/10 pb-2">Basic Content</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Top Kicker</label>
                <input
                  type="text"
                  value={welcomePopup.kicker}
                  onChange={(e) => updateHp('welcomePopup', 'kicker', e.target.value)}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Main Title</label>
                <input
                  type="text"
                  value={welcomePopup.title}
                  onChange={(e) => updateHp('welcomePopup', 'title', e.target.value)}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Tagline</label>
                <input
                  type="text"
                  value={welcomePopup.tagline}
                  onChange={(e) => updateHp('welcomePopup', 'tagline', e.target.value)}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Logo Image URL</label>
                <input
                  type="text"
                  value={welcomePopup.logo}
                  onChange={(e) => updateHp('welcomePopup', 'logo', e.target.value)}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                  placeholder="/favicon.png or https://..."
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Description</label>
              <textarea
                value={welcomePopup.description}
                onChange={(e) => updateHp('welcomePopup', 'description', e.target.value)}
                rows={3}
                className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0a1711] p-4 space-y-4">
            <h4 className="text-xs font-bold uppercase text-white/70 border-b border-white/10 pb-2">Highlights / Feature List</h4>
            <p className="text-[11px] text-white/50">Each highlight appears with a checkmark icon in the popup.</p>
            {(welcomePopup.highlights || []).map((highlight, idx) => (
              <div key={idx} className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#10281e] p-2">
                <input
                  type="text"
                  value={highlight}
                  onChange={(e) => {
                    const updated = [...(homepage.welcomePopup?.highlights || [])];
                    updated[idx] = e.target.value;
                    updateHp('welcomePopup', 'highlights', updated);
                  }}
                  className="flex-1 bg-[#0a1711] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const updated = (welcomePopup.highlights || []).filter((_, i) => i !== idx);
                    updateHp('welcomePopup', 'highlights', updated);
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
                const items = welcomePopup.highlights || [];
                updateHp('welcomePopup', 'highlights', [...items, 'New highlight']);
              }}
              className="px-3 py-1.5 bg-[#caa34b] text-[#10281e] font-semibold text-xs rounded-lg flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Highlight
            </button>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0a1711] p-4 space-y-4">
            <h4 className="text-xs font-bold uppercase text-white/70 border-b border-white/10 pb-2">Action Buttons</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Primary Button Text</label>
                <input
                  type="text"
                  value={welcomePopup.primaryButtonText}
                  onChange={(e) => updateHp('welcomePopup', 'primaryButtonText', e.target.value)}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Primary Button Link</label>
                <input
                  type="text"
                  value={welcomePopup.primaryButtonLink}
                  onChange={(e) => updateHp('welcomePopup', 'primaryButtonLink', e.target.value)}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                  placeholder="/#homestays"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Secondary Button Text</label>
                <input
                  type="text"
                  value={welcomePopup.secondaryButtonText}
                  onChange={(e) => updateHp('welcomePopup', 'secondaryButtonText', e.target.value)}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. REASONS / WHY STAY */}
      {activeSectionKey === 'reasons' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <h3 className="text-base font-bold text-white">Why Guests Stay With Us (Features & Benefits)</h3>
            <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={homepage.reasons?.visible !== false}
                onChange={(e) => updateHp('reasons', 'visible', e.target.checked)}
                className="rounded accent-[#caa34b]"
              />
              <span>Section Visible</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Section Heading</label>
              <input
                type="text"
                value={homepage.reasons?.heading || ''}
                onChange={(e) => updateHp('reasons', 'heading', e.target.value)}
                className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Subheading</label>
              <input
                type="text"
                value={homepage.reasons?.subheading || ''}
                onChange={(e) => updateHp('reasons', 'subheading', e.target.value)}
                className="w-full bg-[#0a1711] border border-white/10 rounded-xl px-4 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="space-y-4 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase text-white/80">Feature Cards</h4>
              <button
                type="button"
                onClick={() => {
                  const items = homepage.reasons?.items || [];
                  updateHp('reasons', 'items', [...items, { title: 'New Benefit Title', desc: 'Description of the service or feature.' }]);
                }}
                className="px-3 py-1.5 bg-[#caa34b] text-[#10281e] font-semibold text-xs rounded-lg flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Feature Card
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(homepage.reasons?.items || []).map((item, idx) => (
                <div key={idx} className="bg-[#0a1711] p-4 rounded-xl border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#caa34b] uppercase">Feature #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = homepage.reasons.items.filter((_, i) => i !== idx);
                        updateHp('reasons', 'items', updated);
                      }}
                      className="text-red-400 hover:text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) => {
                      const updated = [...homepage.reasons.items];
                      updated[idx].title = e.target.value;
                      updateHp('reasons', 'items', updated);
                    }}
                    placeholder="Feature Title"
                    className="w-full bg-[#10281e] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white font-medium"
                  />
                  <textarea
                    rows={2}
                    value={item.desc}
                    onChange={(e) => {
                      const updated = [...homepage.reasons.items];
                      updated[idx].desc = e.target.value;
                      updateHp('reasons', 'items', updated);
                    }}
                    placeholder="Description..."
                    className="w-full bg-[#10281e] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white/80"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. EXPERIENCES */}
      {activeSectionKey === 'experiences' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-6">
          <div className="flex flex-col gap-4 border-b border-white/10 pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="w-full">
              <h3 className="text-base font-bold text-white">Curated Hill Experiences</h3>
              <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-white/70">
                <input
                  type="checkbox"
                  checked={homepage.experiences?.visible !== false}
                  onChange={(e) => updateHp('experiences', 'visible', e.target.checked)}
                  className="accent-[#caa34b]"
                />
                Show section
              </label>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-white/70">
                  Section label
                  <input
                    type="text"
                    value={homepage.experiences?.subheading || defaultExperiences.subheading}
                    onChange={(e) => updateHp('experiences', 'subheading', e.target.value)}
                    className="mt-1 w-full bg-[#0a1711] border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="block text-xs font-semibold text-white/70">
                  Section heading
                  <input
                    type="text"
                    value={homepage.experiences?.heading || defaultExperiences.heading}
                    onChange={(e) => updateHp('experiences', 'heading', e.target.value)}
                    className="mt-1 w-full bg-[#0a1711] border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </label>
              </div>
            </div>
            <button
              type="button"
              onClick={addExperience}
              className="self-start px-3 py-1.5 bg-[#caa34b] text-[#10281e] font-semibold text-xs rounded-lg flex items-center gap-1.5 sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Experience
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {experienceItems.map((exp, idx) => (
              <div key={idx} className="bg-[#0a1711] p-4 rounded-xl border border-white/10 flex gap-4">
                <div className="w-24 h-24 rounded-lg overflow-hidden shrink-0 border border-white/15 relative group">
                  <img src={resolveImage(exp.image, exp.title || exp.id || idx)} alt={exp.alt || exp.title || ''} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    aria-label={`Change image for experience ${idx + 1}`}
                    onClick={() => openImagePicker((newImg) => updateExperienceItem(idx, { image: newImg }))}
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[#caa34b] text-xs font-bold"
                  >
                    Change
                  </button>
                </div>

                <div className="flex-1 space-y-2">
                  <div className="flex items-center justify-between">
                    <input
                      type="text"
                      value={exp.number || ''}
                      aria-label={`Experience ${idx + 1} number`}
                      onChange={(e) => updateExperienceItem(idx, { number: e.target.value })}
                      className="w-16 bg-[#10281e] border border-white/10 rounded-lg px-2 py-1 text-xs font-mono font-bold text-[#caa34b]"
                    />
                    <button
                      type="button"
                      aria-label={`Delete experience ${idx + 1}`}
                      onClick={() => removeExperience(idx)}
                      className="text-red-400 hover:text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={exp.title || ''}
                    aria-label={`Experience ${idx + 1} title`}
                    onChange={(e) => updateExperienceItem(idx, { title: e.target.value })}
                    className="w-full bg-[#10281e] border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white font-medium"
                  />
                  <textarea
                    rows={2}
                    value={exp.desc || ''}
                    aria-label={`Experience ${idx + 1} description`}
                    onChange={(e) => updateExperienceItem(idx, { desc: e.target.value })}
                    className="w-full bg-[#10281e] border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white/80"
                  />
                  <input
                    type="text"
                    value={exp.alt || ''}
                    aria-label={`Experience ${idx + 1} image description`}
                    placeholder="Image alt text"
                    onChange={(e) => updateExperienceItem(idx, { alt: e.target.value })}
                    className="w-full bg-[#10281e] border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white/80"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. DESTINATIONS & DAY TRIPS */}
      {activeSectionKey === 'destinations' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-6">
          <div className="flex flex-col gap-4 border-b border-white/10 pb-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h3 className="text-base font-bold text-white">Day Trips & Excursions (Destinations)</h3>
              <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-white/70">
                <input
                  type="checkbox"
                  checked={homepage.destinations?.visible !== false}
                  onChange={(e) => updateHp('destinations', 'visible', e.target.checked)}
                  className="accent-[#caa34b]"
                />
                Show section
              </label>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-white/70">
                  Section label
                  <input
                    type="text"
                    value={homepage.destinations?.sectionKicker || 'Day trips & surrounding trails'}
                    onChange={(e) => updateHp('destinations', 'sectionKicker', e.target.value)}
                    className="mt-1 w-full bg-[#0a1711] border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="block text-xs font-semibold text-white/70">
                  Section heading
                  <input
                    type="text"
                    value={homepage.destinations?.sectionHeading || 'Excursions and Mountain Drives'}
                    onChange={(e) => updateHp('destinations', 'sectionHeading', e.target.value)}
                    className="mt-1 w-full bg-[#0a1711] border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </label>
              </div>
            </div>
            <button
              type="button"
              onClick={addDestination}
              className="self-start px-3 py-1.5 bg-[#caa34b] text-[#10281e] font-semibold text-xs rounded-lg flex items-center gap-1.5 lg:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Excursion
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {destinationItems.map((dest, idx) => (
              <div key={idx} className="bg-[#0a1711] p-4 rounded-xl border border-white/10 space-y-3">
                <div className="h-32 rounded-lg overflow-hidden border border-white/15 relative group">
                  <img src={resolveImage(dest.image, dest.name || dest.id || idx)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => {
                      openImagePicker((newImg) => updateDestinationItem(idx, { image: newImg }));
                    }}
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[#caa34b] text-xs font-bold"
                  >
                    Change Image
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <input
                    type="text"
                    value={dest.name || ''}
                    aria-label={`Excursion ${idx + 1} name`}
                    onChange={(e) => updateDestinationItem(idx, { name: e.target.value })}
                    className="w-full bg-[#10281e] border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white font-bold"
                  />
                  <button
                    type="button"
                    aria-label={`Delete excursion ${idx + 1}`}
                    onClick={() => removeDestination(idx)}
                    className="ml-2 text-red-400 hover:text-red-300"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <textarea
                  rows={2}
                  value={dest.desc || ''}
                  aria-label={`Excursion ${idx + 1} description`}
                  onChange={(e) => updateDestinationItem(idx, { desc: e.target.value })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white/80"
                />

                <input
                  type="text"
                  placeholder="Tags (comma separated)"
                  value={(dest.tags || []).join(', ')}
                  aria-label={`Excursion ${idx + 1} tags`}
                  onChange={(e) => updateDestinationItem(idx, { tags: e.target.value.split(',').map((t) => t.trim()) })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-lg px-2.5 py-1 text-[11px] text-white/60"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. GALLERIES SECTION */}
      {activeSectionKey === 'clusters' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-5">
          <div className="border-b border-white/10 pb-4">
            <h3 className="text-base font-bold text-white">Regional Highlights Colors</h3>
            <p className="mt-1 text-xs text-white/60">Customize the section, attraction cards, headings, and place tags. Defaults keep the current website colors.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              ['backgroundColor', 'Section background', '#faf8f1'],
              ['headingColor', 'Heading text', '#10281e'],
              ['accentColor', 'Section label & accent', '#9b782d'],
              ['cardBackgroundColor', 'Card background', '#fffdf8'],
              ['cardBorderColor', 'Card border', '#e5dfd1'],
              ['cardHeadingColor', 'Card heading', '#1b3527'],
              ['numberBackgroundColor', 'Number badge background', '#f5f0e1'],
              ['numberBorderColor', 'Number badge border', '#e5dbc0'],
              ['tagBackgroundColor', 'Place tag background', '#f8f6ef'],
              ['tagBorderColor', 'Place tag border', '#e8e2d5'],
              ['tagTextColor', 'Place tag text', '#73766d'],
            ].map(([key, label, defaultColor]) => (
              <label key={key} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0a1711] px-3 py-2.5 text-xs text-white/80">
                <span>{label}</span>
                <input
                  type="color"
                  aria-label={label}
                  value={homepage.clusters?.[key] || defaultColor}
                  onChange={(e) => updateHp('clusters', key, e.target.value)}
                  className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* 6. GALLERIES SECTION */}
      {activeSectionKey === 'gallery' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <h3 className="text-base font-bold text-white">Moments from the Hills Cards</h3>
            <button
              type="button"
              onClick={() => {
                openImagePicker((newImg) => {
                  const items = homepage.gallerySection?.items || [];
                  updateHp('gallerySection', 'items', [
                    ...items,
                    { title: 'New Place', type: 'Views', description: '', image: newImg }
                  ]);
                });
              }}
              className="px-3 py-1.5 bg-[#caa34b] text-[#10281e] font-semibold text-xs rounded-lg flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Card
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {(homepage.gallerySection?.items || []).map((item, idx) => (
              <div key={idx} className="bg-[#0a1711] rounded-xl border border-white/10 overflow-hidden flex flex-col">
                <div className="h-28 relative group">
                  <img src={resolveImage(item.image, item.title || item.name || item.id || idx)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => {
                      openImagePicker((repImg) => updateGalleryItem(idx, { image: repImg }));
                    }}
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[#caa34b] text-xs font-bold"
                  >
                    Change
                  </button>
                </div>
                <div className="p-2 space-y-1 flex-1 flex flex-col justify-between">
                  <input
                    type="text"
                    value={item.title || ''}
                    aria-label={`Card ${idx + 1} place name`}
                    onChange={(e) => updateGalleryItem(idx, { title: e.target.value })}
                    className="w-full bg-[#10281e] border border-white/10 rounded px-2 py-1 text-[11px] text-white"
                  />
                  <textarea
                    value={item.description || (item.type ? `${item.type} moments from our hillside stays.` : 'A glimpse of life in the hills.')}
                    aria-label={`Card ${idx + 1} description`}
                    onChange={(e) => updateGalleryItem(idx, { description: e.target.value })}
                    placeholder="Card caption"
                    rows={3}
                    className="w-full resize-y bg-[#10281e] border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/40"
                  />
                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      aria-label={`Delete card ${idx + 1}`}
                      onClick={() => {
                        const updated = homepage.gallerySection.items.filter((_, i) => i !== idx);
                        updateHp('gallerySection', 'items', updated);
                      }}
                      className="text-red-400 hover:text-red-300 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeSectionKey === 'stays' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div><h3 className="text-base font-bold text-white">Homepage Stays Section</h3><p className="mt-1 text-xs text-white/60">These are the stays currently displayed on the homepage. Edit their details in Homestays & Pricing.</p></div>
            <label className="flex items-center gap-2 text-xs text-white/80"><input type="checkbox" checked={homepage.staysSection?.visible !== false} onChange={(e) => updateHp('staysSection', 'visible', e.target.checked)} className="accent-[#caa34b]" />Visible</label>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0a1711] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-white/80">Currently shown stays ({homepageStays.length})</p>
              <button type="button" onClick={addHomestay} className="inline-flex items-center gap-1.5 rounded-lg bg-[#caa34b] px-3 py-1.5 text-[11px] font-bold text-[#10281e] transition hover:bg-[#d8b85e]">
                <Plus className="h-3.5 w-3.5" />Add Stay
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {homepageStays.map((stay, idx) => (
                <div key={stay.slug || stay.name || idx} className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#10281e] p-3">
                  <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/40">
                    <img
                      src={resolveImage(stay.mainImage || stay.image, `${stay.slug || stay.name}-main`)}
                      alt={stay.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{stay.name}</p>
                    <p className="truncate text-[11px] text-white/50">{stay.location || 'Homestay'}</p>
                    <button
                      type="button"
                      onClick={() => {
                        openImagePicker((newImg) => {
                          const baseStays = content.homestays?.length ? content.homestays : defaultHomestays;
                          const updatedStays = baseStays.map((s, sIdx) => (
                            (s.slug && stay.slug ? s.slug === stay.slug : sIdx === idx)
                              ? { ...s, mainImage: newImg }
                              : s
                          ));
                          onChange({ ...content, homestays: updatedStays, homestayDefaultsReconciled: true });
                        });
                      }}
                      className="mt-2 rounded-lg bg-[#caa34b] px-2.5 py-1 text-[11px] font-bold text-[#10281e] transition hover:bg-[#d8b85e]"
                    >
                      Change Main Image
                    </button>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <button type="button" onClick={() => moveHomestay(idx, -1)} disabled={idx === 0} aria-label={`Move ${stay.name} up`} className="rounded p-1 text-white/70 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30">
                      <MoveUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => moveHomestay(idx, 1)} disabled={idx === homepageStays.length - 1} aria-label={`Move ${stay.name} down`} className="rounded p-1 text-white/70 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30">
                      <MoveDown className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => removeHomestay(idx)} aria-label={`Remove ${stay.name}`} className="rounded p-1 text-red-300 transition hover:bg-red-500/15">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => onNavigate?.('homestays')} className="mt-4 rounded-lg bg-[#caa34b] px-3 py-2 text-xs font-semibold text-[#10281e]">Manage stays, photos & pricing</button>
          </div>
        </div>
      )}

      {activeSectionKey === 'reviews' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4"><div><h3 className="text-base font-bold text-white">Homepage Guest Reviews</h3><p className="mt-1 text-xs text-white/60">This is the same live review list rendered on the homepage.</p></div><label className="flex items-center gap-2 text-xs text-white/80"><input type="checkbox" checked={homepage.reviewsSection?.visible !== false} onChange={(e) => updateHp('reviewsSection', 'visible', e.target.checked)} className="accent-[#caa34b]" />Visible</label></div>
          <div className="space-y-2">{reviews.length ? reviews.slice(0, 8).map((review) => <div key={review.id} className="rounded-xl border border-white/10 bg-[#0a1711] p-3"><div className="flex justify-between gap-3 text-xs"><strong className="text-white">{review.author}</strong><span className="text-[#caa34b]">{'★'.repeat(review.rating || 5)}</span></div><p className="mt-1 line-clamp-2 text-xs text-white/65">{review.text}</p></div>) : <p className="rounded-xl border border-white/10 bg-[#0a1711] p-4 text-xs text-white/55">No reviews are currently published on the homepage.</p>}</div>
          <button type="button" onClick={() => onNavigate?.('reviews')} className="rounded-lg bg-[#caa34b] px-3 py-2 text-xs font-semibold text-[#10281e]">Manage homepage reviews</button>
        </div>
      )}

      {/* Contact Page Section */}
      {activeSectionKey === 'contactPage' && (
        <div className="bg-[#10281e] p-6 rounded-2xl border border-white/10 space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#caa34b]" />
              Contact Page
            </h3>
            <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={content.contactPage?.visible !== false}
                onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, visible: e.target.checked } })}
                className="rounded accent-[#caa34b]"
              />
              <span>Contact Page Visible</span>
            </label>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0a1711] p-4 space-y-4">
            <h4 className="text-xs font-bold uppercase text-white/70 border-b border-white/10 pb-2">Main Form Section</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Top Kicker</label>
                <input
                  type="text"
                  value={content.contactPage?.kicker || ''}
                  onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, kicker: e.target.value } })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Main Title</label>
                <input
                  type="text"
                  value={content.contactPage?.title || ''}
                  onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, title: e.target.value } })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Subtitle / Description</label>
              <textarea
                rows={3}
                value={content.contactPage?.subtitle || ''}
                onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, subtitle: e.target.value } })}
                className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0a1711] p-4 space-y-4">
            <h4 className="text-xs font-bold uppercase text-white/70 border-b border-white/10 pb-2">Homestay Contacts Section</h4>
            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Section Heading</label>
              <input
                type="text"
                value={content.contactPage?.contactsHeading || ''}
                onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, contactsHeading: e.target.value } })}
                className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0a1711] p-4 space-y-4">
            <h4 className="text-xs font-bold uppercase text-white/70 border-b border-white/10 pb-2">Message Us Section</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Section Heading</label>
                <input
                  type="text"
                  value={content.contactPage?.messageUsHeading || ''}
                  onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, messageUsHeading: e.target.value } })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Main Title</label>
                <input
                  type="text"
                  value={content.contactPage?.messageUsTitle || ''}
                  onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, messageUsTitle: e.target.value } })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-white/70 mb-1">Description</label>
              <textarea
                rows={3}
                value={content.contactPage?.messageUsDescription || ''}
                onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, messageUsDescription: e.target.value } })}
                className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Button Text</label>
                <input
                  type="text"
                  value={content.contactPage?.messageUsButtonText || ''}
                  onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, messageUsButtonText: e.target.value } })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Button Link</label>
                <input
                  type="text"
                  value={content.contactPage?.messageUsButtonLink || ''}
                  onChange={(e) => onChange({ ...content, contactPage: { ...content.contactPage, messageUsButtonLink: e.target.value } })}
                  className="w-full bg-[#10281e] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#caa34b]"
                  placeholder="/homestays"
                />
              </div>
            </div>
          </div>
        </div>
      )}
      </fieldset>

      {/* Image Picker Modal */}
      <ImagePickerModal
        isOpen={imageModalOpen && !readOnly}
        onClose={() => setImageModalOpen(false)}
        onSelect={handleImageSelected}
      />
    </div>
  );
}

