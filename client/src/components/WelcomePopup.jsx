import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ResortContext } from '../context/ResortContext.js'
import { useContext } from 'react'

export default function WelcomePopup() {
  const { pathname } = useLocation()
  const { siteData } = useContext(ResortContext)
  const [dismissed, setDismissed] = useState(false)
  const [visible, setVisible] = useState(false)

  const popupData = siteData?.homepage?.welcomePopup || {}
  const kicker = popupData.kicker || 'Welcome'
  const title = popupData.title || 'Samthar Hillstay'
  const tagline = popupData.tagline || 'YOUR HOME ABOVE THE HILLS'
  const description = popupData.description || 'Escape to the quiet hills of Kalimpong. Enjoy warm local hospitality, restful rooms, and unhurried days surrounded by mountain scenery.'
  const highlights = popupData.highlights || [
    'Thoughtfully hosted stays in the hills',
    'Peaceful rooms with scenic surroundings',
    'Warm hospitality from local hosts',
    'Regional meals and local experiences',
    'Village trails and nearby viewpoints',
    'Comfortable for couples, families, and friends',
  ]
  const primaryButtonText = popupData.primaryButtonText || 'Explore Homestays'
  const primaryButtonLink = popupData.primaryButtonLink || '/#homestays'
  const secondaryButtonText = popupData.secondaryButtonText || 'Maybe later'
  const logo = popupData.logo || '/favicon.png'
  const isPopupVisible = popupData.visible !== false

  useEffect(() => {
    if (pathname !== '/' || dismissed || !isPopupVisible) return undefined
    const timer = window.setTimeout(() => setVisible(true), 2000)
    return () => window.clearTimeout(timer)
  }, [pathname, dismissed, isPopupVisible])

  useEffect(() => {
    if (pathname !== '/' || dismissed) return undefined
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setDismissed(true)
      }
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [pathname, dismissed])

  const dismiss = () => {
    setDismissed(true)
  }

  const handlePrimaryClick = (event) => {
    dismiss()
    const hashIndex = primaryButtonLink.indexOf('#')
    if (hashIndex === -1) return
    const targetPath = primaryButtonLink.slice(0, hashIndex) || '/'
    if (targetPath !== pathname) return
    event.preventDefault()
    const id = decodeURIComponent(primaryButtonLink.slice(hashIndex + 1))
    const el = document.getElementById(id)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  if (dismissed || pathname !== '/' || !visible || !isPopupVisible) return null

  return (
    <div className="welcome-overlay" onClick={(event) => {
      if (event.target === event.currentTarget) {
        event.stopPropagation()
        dismiss()
      }
    }}>
      <section className="welcome-dialog" role="dialog" aria-modal="true" aria-labelledby="welcome-title" aria-describedby="welcome-description">
        <div className="welcome-art">
          <button className="welcome-close" type="button" aria-label="Close welcome message" onClick={dismiss}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
          <img className="welcome-logo" src={logo} alt="Samthar Hillstay" />
        </div>
        <div className="welcome-content">
          <p className="welcome-kicker">{kicker}</p>
          <h2 id="welcome-title">{title}</h2>
          <p className="welcome-tagline">{tagline}</p>
          <p className="welcome-description" id="welcome-description">
            {description}
          </p>
          <ul className="welcome-highlights">
            {highlights.map((highlight) => <li key={highlight}><span aria-hidden="true">✓</span>{highlight}</li>)}
          </ul>
          <div className="welcome-actions">
            <Link className="welcome-primary" to={primaryButtonLink} onClick={handlePrimaryClick}>{primaryButtonText}</Link>
            <button className="welcome-later" type="button" onClick={dismiss}>{secondaryButtonText}</button>
          </div>
        </div>
      </section>
    </div>
  )
}
