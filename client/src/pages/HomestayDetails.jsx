import { useContext, useEffect, useMemo, useRef, useState } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router-dom"
import { ResortContext } from "../context/ResortContext.js"
import { useUserAuth } from "../context/UserAuthContext.js"
import HomestayImage from "../components/HomestayImage"
import { resolveImage } from "../utils/resolveImage"
import { getVideoEmbedUrl, normalizeGalleryMedia } from "../utils/galleryMedia"
import { homestays as defaultHomestays } from "../data/resortData"
import { formatPrice, applyDiscount, normalizeDiscount } from "../utils/currency"
import { ShoppingBag, Check, ArrowRight } from "lucide-react"

export default function HomestayDetails() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { toggleWishlist, addRecentView, wishlist, reviews, homestays, foodItems, discount } = useContext(ResortContext)
  const { addToCart, recordRecentView, isAuthenticated, loading: authLoading } = useUserAuth()

  const [selectedRoom, setSelectedRoom] = useState(null)
  const [checkIn, setCheckIn] = useState(() => {
    const d = new Date(Date.now() + 86400000)
    return d.toISOString().split("T")[0]
  })
  const [checkOut, setCheckOut] = useState(() => {
    const d = new Date(Date.now() + 86400000 * 3)
    return d.toISOString().split("T")[0]
  })
  const [adults, setAdults] = useState(2)
  const [childAges, setChildAges] = useState([])
  const [cartSuccess, setCartSuccess] = useState(false)
  const [cartError, setCartError] = useState("")
  const [addingToCart, setAddingToCart] = useState(false)
  const [showAuthWarning, setShowAuthWarning] = useState(false)
  const authWarningTimer = useRef(null)
  const pendingCartHandled = useRef(false)

  const stay = useMemo(() => {
    const liveStay = (homestays || []).find((item) => item.slug === slug)
    const defaultStay = defaultHomestays.find((item) => item.slug === slug)
    if (!liveStay && !defaultStay) return undefined
    return {
      ...defaultStay,
      ...liveStay,
      rooms: liveStay?.rooms?.length ? liveStay.rooms : defaultStay?.rooms || [],
      gallery: liveStay?.galleryCustomized
        ? (Array.isArray(liveStay.gallery) ? liveStay.gallery : [])
        : liveStay?.gallery?.length ? liveStay.gallery : defaultStay?.gallery || [],
      amenities: liveStay?.amenities?.length ? liveStay.amenities : defaultStay?.amenities || [],
      attractions: liveStay?.attractions?.length ? liveStay.attractions : defaultStay?.attractions || [],
      foodHighlights: liveStay?.foodHighlights?.length ? liveStay.foodHighlights : defaultStay?.foodHighlights || [],
      contact: { ...defaultStay?.contact, ...liveStay?.contact },
    }
  }, [homestays, slug])
  const stayMenu = useMemo(
    () => (stay ? (foodItems || []).filter((item) => (item.servedAt || []).some(s => s.toLowerCase().includes(stay.name.toLowerCase()))) : []),
    [stay, foodItems],
  )
  const stayReviews = useMemo(
    () => reviews.filter((review) => review.staySlug === slug),
    [reviews, slug],
  )

  useEffect(() => {
    if (stay) {
      addRecentView(stay.slug)
      if (recordRecentView) recordRecentView(stay.slug)
    }
  }, [stay, addRecentView, recordRecentView])

  useEffect(() => () => clearTimeout(authWarningTimer.current), [])

  const currentRoom = useMemo(() => {
    if (!stay || !stay.rooms) return { price: 100, name: "Suite" }
    return stay.rooms.find((r) => r.name === selectedRoom) || stay.rooms[0]
  }, [stay, selectedRoom])

  const nights = useMemo(() => {
    const start = new Date(checkIn)
    const end = new Date(checkOut)
    const diff = Math.round((end - start) / (1000 * 60 * 60 * 24))
    return isNaN(diff) || diff < 1 ? 1 : diff
  }, [checkIn, checkOut])

  const calculatedTotal = useMemo(() => {
    const guestUnits = adults + childAges.reduce((total, age) => total + (Number(age) < 6 ? 0.5 : 1), 0)
    const base = (currentRoom?.price || 100) * nights * guestUnits
    return applyDiscount(base, discount)
  }, [currentRoom, nights, adults, childAges, discount])

  const priceBreakdown = useMemo(() => {
    const guestUnits = adults + childAges.reduce((total, age) => total + (Number(age) < 6 ? 0.5 : 1), 0)
    const basePrice = Number(currentRoom?.price) || 100
    const discountedPrice = applyDiscount(basePrice, discount)
    const baseTotal = basePrice * nights * guestUnits
    const { enabled, percent } = normalizeDiscount(discount)
    const discountAmount = enabled && percent > 0 ? baseTotal - calculatedTotal : 0
    return {
      basePrice,
      discountedPrice,
      guestUnits,
      baseTotal,
      discountAmount,
      hasDiscount: enabled && percent > 0,
    }
  }, [currentRoom, nights, adults, childAges, discount, calculatedTotal])

  useEffect(() => {
    const pendingCartItem = location.state?.pendingCartItem
    if (authLoading || !isAuthenticated || !pendingCartItem || pendingCartHandled.current) return

    pendingCartHandled.current = true
    navigate(location.pathname, { replace: true, state: null })
    setAddingToCart(true)
    setCartError("")
    addToCart(pendingCartItem)
      .then(() => {
        setCartSuccess(true)
        setTimeout(() => setCartSuccess(false), 4000)
      })
      .catch((err) => setCartError(err.message || "Could not add stay to cart."))
      .finally(() => setAddingToCart(false))
  }, [addToCart, authLoading, isAuthenticated, location.pathname, location.state, navigate])

  const handleAddToCart = async () => {
    if (addingToCart) return
    setCartError("")
    const cartItem = {
      staySlug: stay.slug,
      roomName: currentRoom.name,
      checkIn,
      checkOut,
      guests: adults + childAges.length,
      adults,
      childAges
    }
    if (!isAuthenticated) {
      navigate("/login", {
        state: {
          from: {
            pathname: `/homestays/${stay.slug}`,
            state: { pendingCartItem: cartItem }
          }
        }
      })
      return
    }
    setAddingToCart(true)
    try {
      await addToCart(cartItem)
      setCartSuccess(true)
      setTimeout(() => setCartSuccess(false), 4000)
    } catch (err) {
      setCartError(err.message || "Could not add stay to cart.")
    } finally {
      setAddingToCart(false)
    }
  }

  if (!stay) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-28 text-center sm:px-8 lg:px-12">
        <p className="text-[#5d645f]">Homestay not found.</p>
        <button
          onClick={() => navigate(-1)}
          className="mt-8 inline-flex rounded-full bg-[#caa34b] px-6 py-3 text-sm font-semibold text-[#10281e] hover:bg-[#d8b85e]"
        >
          Return back
        </button>
      </div>
    )
  }

  const directStay = {
    stay_slug: stay.slug,
    stay_name: stay.name,
    room_name: currentRoom.name,
    check_in: checkIn,
    check_out: checkOut,
    nights,
    guests: adults + childAges.length,
    adults,
    child_ages: childAges,
    price_per_night: Number(currentRoom.price) || 100,
    total_price: calculatedTotal,
    image: stay.mainImage || (typeof stay.gallery?.[0] === 'string' ? stay.gallery[0] : stay.gallery?.[0]?.url) || '',
  }
  const handlePaySecurely = () => {
    if (authLoading) return
    if (!isAuthenticated) {
      setShowAuthWarning(true)
      clearTimeout(authWarningTimer.current)
      authWarningTimer.current = setTimeout(() => setShowAuthWarning(false), 8000)
      return
    }
    navigate('/checkout', { state: { directStay } })
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-28 sm:px-8 lg:px-12">
      <div className="grid gap-10 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="space-y-6 rounded-[28px] sm:rounded-[40px] border border-[#e5dbc0] bg-white p-6 sm:p-10 shadow-sm">
          <div className="space-y-4">
            <p className="text-xs uppercase tracking-[0.4em] text-[#9b782d] font-bold">{stay.location}</p>
            <h1 className="text-4xl font-semibold text-[#10281e] font-sans">{stay.name}</h1>
            <p className="max-w-2xl text-base leading-8 text-[#5d645f]">{stay.description}</p>
            <div className="flex flex-wrap gap-3">
              {stay.amenities.map((item) => (
                <span key={item} className="rounded-full border border-[#e5dbc0] bg-[#faf7ef] px-4 py-2 text-sm text-[#5d645f]">
                  {item}
                </span>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {stay.gallery.map((item, idx) => {
              const media = normalizeGalleryMedia(item)
              const embedUrl = media.type === 'video' ? getVideoEmbedUrl(media.url) : ''
              const mediaUrl = resolveImage(media.url, `${stay.slug}-${idx}`)
              return (
                <div key={`${media.type}-${media.url || idx}`} className="h-64 overflow-hidden rounded-[28px] bg-[#10281e]">
                  {media.type === 'video' ? embedUrl ? (
                    <iframe
                      src={embedUrl}
                      title={`${stay.name} video ${idx + 1}`}
                      className="h-full w-full border-0"
                      loading="lazy"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                    />
                  ) : (
                    <video src={mediaUrl} poster={media.poster ? resolveImage(media.poster, `${stay.slug}-${idx}-poster`) : undefined} controls playsInline preload="metadata" className="h-full w-full object-cover" />
                  ) : (
                    <HomestayImage
                      src={media.url}
                      imageKey={`${stay.slug}-${idx}`}
                      alt={`${stay.name} room and property ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
              )
            })}
          </div>

          <div className="rounded-[32px] border border-[#e5dbc0] bg-[#faf7ef] p-8">
            <p className="text-xs uppercase tracking-[0.35em] text-[#9b782d] font-bold">Dining availability</p>
            <h2 className="mt-3 text-3xl font-semibold text-[#10281e] font-sans">What&apos;s served here</h2>
            <p className="mt-4 text-sm leading-7 text-[#5d645f]">Enjoy these signature dishes and curated dining experiences when you stay at this homestay.</p>
            <div className="mt-6 grid gap-3">
              {(stay.foodHighlights || []).map((highlight) => (
                <div key={highlight} className="rounded-3xl bg-[#f4efdf] px-4 py-3 text-sm text-[#5d645f]">
                  {highlight}
                </div>
              ))}
            </div>
            <div className="mt-8 space-y-4">
              {stayMenu.map((item) => (
                <div key={item.id} className="rounded-3xl border border-[#e5dbc0] bg-white p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold text-[#10281e]">{item.name}</h3>
                    <span className="text-xs uppercase tracking-[0.35em] text-[#9b782d] font-bold">{item.rating?.toFixed(1) || '4.9'} ?</span>
                  </div>
                  <p className="mt-3 text-sm leading-7 text-[#5d645f]">{item.description}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[32px] border border-[#e5dbc0] bg-[#faf7ef] p-8">
            <p className="text-xs uppercase tracking-[0.35em] text-[#9b782d] font-bold">Guest reviews</p>
            <h2 className="mt-3 text-3xl font-semibold text-[#10281e] font-sans">What guests say about this stay</h2>
            <div className="mt-6 space-y-4">
              {stayReviews.length > 0 ? (
                stayReviews.map((review) => (
                  <div key={review.id} className="rounded-3xl border border-[#e5dbc0] bg-white p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold text-[#10281e]">{review.author}</h3>
                        <p className="text-sm text-[#6c7166]">{review.location}</p>
                      </div>
                      <span className="rounded-full bg-[#f4efdf] px-3 py-2 text-sm font-semibold text-[#10281e]">{review.rating} ?</span>
                    </div>
                    <p className="mt-4 text-sm leading-7 text-[#5d645f]">{review.text}</p>
                  </div>
                ))
              ) : (
                <p className="text-sm leading-7 text-[#5d645f]">No reviews have been added for this homestay yet.</p>
              )}
            </div>
          </div>
        </section>

        <aside className="space-y-8">
          <div className="rounded-[40px] border border-[#e5dbc0] bg-white p-8 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.35em] text-[#9b782d] font-bold">Reserve your stay</p>
                <h2 className="mt-2 text-2xl font-semibold text-[#10281e] font-sans">Room & Dates</h2>
              </div>
              <button
                onClick={() => toggleWishlist(stay.slug)}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                  wishlist.includes(stay.slug) ? 'bg-[#10281e] text-white' : 'bg-[#f4efdf] text-[#10281e] hover:bg-[#e5dbc0]'
                }`}
              >
                {wishlist.includes(stay.slug) ? 'Saved' : 'Save'}
              </button>
            </div>

            <div className="mt-6 rounded-2xl bg-[#faf7ef] p-4 border border-[#e5dbc0] space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-[10px] uppercase font-bold text-[#9b782d]">Check-in</label>
                  <input
                    type="date"
                    value={checkIn}
                    onChange={(e) => {
                      const next = e.target.value
                      setCheckIn(next)
                      if (next > checkOut) setCheckOut(next)
                    }}
                    className="mt-1 w-full rounded-lg bg-white border border-[#e5dbc0] p-2 text-xs text-[#10281e] outline-none focus:border-[#caa34b]"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold text-[#9b782d]">Check-out</label>
                  <input
                    type="date"
                    min={checkIn}
                    value={checkOut}
                    onChange={(e) => setCheckOut(e.target.value)}
                    className="mt-1 w-full rounded-lg bg-white border border-[#e5dbc0] p-2 text-xs text-[#10281e] outline-none focus:border-[#caa34b]"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="text-[10px] uppercase font-bold text-[#9b782d]">Adults</label>
                <select
                  value={adults}
                  onChange={(e) => setAdults(parseInt(e.target.value, 10))}
                  className="mt-1 w-full rounded-lg bg-white border border-[#e5dbc0] p-2 text-xs text-[#10281e] outline-none focus:border-[#caa34b]"
                >
                  {[1, 2, 3, 4, 5, 6].map((num) => (
                    <option key={num} value={num}>
                      {num} {num === 1 ? 'Adult' : 'Adults'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-xs">
                <label className="text-[10px] uppercase font-bold text-[#9b782d]">Children (under 18)</label>
                <select
                  value={childAges.length}
                  onChange={(e) => setChildAges((ages) => Array.from({ length: Number(e.target.value) }, (_, index) => ages[index] ?? 6))}
                  className="mt-1 w-full rounded-lg bg-white border border-[#e5dbc0] p-2 text-xs text-[#10281e] outline-none focus:border-[#caa34b]"
                >
                  {[0, 1, 2, 3, 4].map((count) => <option key={count} value={count}>{count} {count === 1 ? 'Child' : 'Children'}</option>)}
                </select>
                {childAges.map((age, index) => (
                  <label key={index} className="mt-2 block text-[10px] font-bold text-[#59645a]">Child {index + 1} age
                    <select value={age} onChange={(e) => setChildAges((ages) => ages.map((value, childIndex) => childIndex === index ? Number(e.target.value) : value))} className="mt-1 w-full rounded-lg bg-white border border-[#e5dbc0] p-2 text-xs font-normal text-[#10281e]">
                      {Array.from({ length: 18 }, (_, childAge) => <option key={childAge} value={childAge}>{childAge} years</option>)}
                    </select>
                  </label>
                ))}
                <p className="mt-2 text-[10px] text-[#6c7166]">Under 6: half rate · Age 6 and above: full rate</p>
              </div>
            </div>

            <div className="mt-6 space-y-4">
              <p className="text-xs uppercase tracking-wider text-[#9b782d] font-semibold">Select Room Tier</p>
              {stay.rooms.map((room) => (
                <div
                  key={room.name}
                  onClick={() => setSelectedRoom(room.name)}
                  className={`rounded-2xl border p-4 cursor-pointer transition ${
                    selectedRoom === room.name
                      ? 'border-[#caa34b] bg-[#faf7ef] shadow-md ring-1 ring-[#caa34b]'
                      : 'border-[#e5dbc0] bg-white hover:border-[#caa34b]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-[#10281e]">{room.name}</h3>
                      <p className="mt-1 text-xs leading-5 text-[#6c7166]">{room.description}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-[#10281e]">{formatPrice(applyDiscount(room.price, discount))}</p>
                      <span className="text-[10px] text-[#6c7166]">/ guest / night</span>
                    </div>
                  </div>
                  {Array.isArray(room.gallery) && room.gallery.length > 0 && (
                    <div className="mt-4 grid grid-cols-2 gap-3" onClick={(event) => event.stopPropagation()}>
                      {room.gallery.map((item, index) => {
                        const media = normalizeGalleryMedia(item)
                        const embedUrl = media.type === 'video' ? getVideoEmbedUrl(media.url) : ''
                        const mediaUrl = resolveImage(media.url, `${stay.slug}-${room.name}-${index}`)
                        return (
                          <div key={`${media.type}-${media.url || index}`} className="h-36 overflow-hidden rounded-xl bg-[#10281e]">
                            {media.type === 'video' ? embedUrl ? (
                              <iframe
                                src={embedUrl}
                                title={`${room.name} video ${index + 1}`}
                                className="h-full w-full border-0"
                                loading="lazy"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                allowFullScreen
                              />
                            ) : (
                              <video src={mediaUrl} poster={media.poster ? resolveImage(media.poster, `${stay.slug}-${room.name}-${index}-poster`) : undefined} controls playsInline preload="metadata" className="h-full w-full object-cover" />
                            ) : (
                              <HomestayImage
                                src={media.url}
                                imageKey={`${stay.slug}-${room.name}-${index}`}
                                alt={`${stay.name} ${room.name} photo ${index + 1}`}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-2xl bg-[#f4efdf] border border-[#caa34b]/30 p-4 space-y-2">
              <div className="flex justify-between text-[10px] text-[#5d645f]">
                <span>Room rate per night</span>
                <span className={priceBreakdown.hasDiscount
                  ? 'flex items-baseline gap-1 text-[#caa34b] font-semibold'
                  : 'text-[#5d645f]'}>
                  {priceBreakdown.hasDiscount && (
                    <span className="line-through text-[#9ca3af] text-xs mr-1">{formatPrice(priceBreakdown.basePrice)}</span>
                  )}
                  {formatPrice(priceBreakdown.discountedPrice)}
                </span>
              </div>
              <div className="flex justify-between text-[10px] text-[#5d645f]">
                <span>{nights} {nights === 1 ? 'night' : 'nights'} × {priceBreakdown.guestUnits} guest{priceBreakdown.guestUnits !== 1 ? 's' : ''}</span>
                <span>{formatPrice(priceBreakdown.basePrice * priceBreakdown.guestUnits)} / night</span>
              </div>
              {priceBreakdown.hasDiscount && (
                <div className="flex justify-between text-[10px] text-[#59645a]">
                  <span>Discount ({Math.round(normalizeDiscount(discount).percent)}% off)</span>
                  <span className="text-[#10281e] font-semibold">−{formatPrice(priceBreakdown.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2 border-t border-[#e5dbc0] text-sm font-bold text-[#10281e]">
                <span>Estimated Total</span>
                <span className="text-lg text-[#caa34b]">{formatPrice(calculatedTotal)}</span>
              </div>
              <p className="mt-1 text-[9px] text-[#9ca3af] leading-tight">
                Children under 6: half rate · Age 6 and above: full rate
              </p>
            </div>

            {cartSuccess && (
              <div className="mt-3 rounded-xl bg-[#f0fdf4] border border-[#86efac] p-3 text-xs text-[#166534] flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-[#22c55e]" />
                  <span>Added to your cart!</span>
                </span>
                <Link to="/dashboard?tab=cart" className="font-bold underline hover:text-[#14532d]">
                  View Cart
                </Link>
              </div>
            )}

            {cartError && (
              <div className="mt-3 rounded-xl bg-[#fef2f2] border border-[#fecaca] p-3 text-xs text-[#991b1b]">
                {cartError}
              </div>
            )}

            {showAuthWarning && (
              <p role="alert" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
                Please create an account or sign in before continuing to secure checkout.
              </p>
            )}

            <div className={`mt-6 grid gap-3 ${isAuthenticated ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {isAuthenticated && (
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={addingToCart}
                  className="flex items-center justify-center gap-2 rounded-full border border-[#caa34b] bg-transparent px-4 py-3.5 text-xs font-semibold text-[#caa34b] transition hover:bg-[#caa34b]/10 disabled:cursor-wait disabled:opacity-60"
                >
                  <ShoppingBag className="h-4 w-4" />
                  {addingToCart ? "Adding…" : "Add to Cart"}
                </button>
              )}
              <button
                type="button"
                onClick={handlePaySecurely}
                disabled={authLoading}
                className="flex items-center justify-center gap-2 rounded-full bg-[#caa34b] px-4 py-3.5 text-xs font-bold text-[#10281e] transition hover:bg-[#d8b85e] shadow-sm disabled:cursor-wait disabled:opacity-60"
              >
                Pay Securely
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-[40px] border border-[#e5dbc0] bg-white p-8 shadow-sm">
            <p className="text-xs uppercase tracking-[0.35em] text-[#9b782d] font-bold">Nearby attractions</p>
            <h3 className="mt-4 text-2xl font-semibold text-[#10281e] font-sans">Explore around {stay.name}</h3>
            <div className="mt-6 grid gap-3">
              {stay.attractions.map((item) => (
                <div key={item} className="rounded-3xl border border-[#e5dbc0] bg-[#faf7ef] px-5 py-4 text-sm text-[#5d645f]">
                  {item}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[40px] border border-[#e5dbc0] bg-white p-8 shadow-sm">
            <p className="text-xs uppercase tracking-[0.35em] text-[#9b782d] font-bold">Need help?</p>
            <h3 className="mt-4 text-2xl font-semibold text-[#10281e] font-sans">Plan your perfect stay.</h3>
            <p className="mt-4 text-sm leading-7 text-[#5d645f]">Contact the host to customize your itinerary, dining preferences, and arrival details.</p>
            <Link to="/contact" className="mt-8 inline-flex rounded-full bg-[#10281e] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1f4233]">
              Contact host
            </Link>
          </div>
        </aside>
      </div>

      <div className="mt-12 sm:mt-16 rounded-[28px] sm:rounded-[40px] border border-[#e5dbc0] bg-white p-6 sm:p-10 shadow-sm">
        <p className="text-xs uppercase tracking-[0.35em] text-[#9b782d] font-bold">Stay essentials</p>
        <h2 className="mt-4 text-3xl font-semibold text-[#10281e] font-sans">Room rates, meals and arrival details.</h2>
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <div className="rounded-[32px] bg-[#faf7ef] border border-[#e5dbc0] p-6 text-[#5d645f]">
            <p className="text-sm font-semibold text-[#10281e]">Selected room</p>
            <p className="mt-3 text-sm leading-7 text-[#5d645f]">{selectedRoom || stay.rooms?.[0]?.name || 'Suite'}</p>
          </div>
          <div className="rounded-[32px] bg-[#faf7ef] border border-[#e5dbc0] p-6 text-[#5d645f]">
            <p className="text-sm font-semibold text-[#10281e]">Meals included</p>
            <p className="mt-3 text-sm leading-7 text-[#5d645f]">Breakfast and dinner with local seasonal dishes.</p>
          </div>
          <div className="rounded-[32px] bg-[#faf7ef] border border-[#e5dbc0] p-6 text-[#5d645f]">
            <p className="text-sm font-semibold text-[#10281e]">Arrival support</p>
            <p className="mt-3 text-sm leading-7 text-[#5d645f]">Travel coordination and host pickup can be arranged on request.</p>
          </div>
        </div>
      </div>

    </div>
  )
}
