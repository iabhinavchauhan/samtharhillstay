import { FaFacebookF, FaInstagram } from 'react-icons/fa'

export default function SocialLinks({ facebookUrl, instagramUrl, className = '', showLabels = false, boxed = false }) {
  const useIconBoxes = showLabels || boxed

  return (
    <div className={`${showLabels ? 'flex flex-col gap-3' : 'flex items-center gap-3'} ${className}`}>
      <a
        href={facebookUrl}
        target="_blank"
        rel="noreferrer"
        aria-label="Visit Samthar Hillstay on Facebook"
        className={showLabels
          ? 'footer-link flex items-center gap-3'
          : boxed
            ? 'inline-flex shrink-0 items-center justify-center transition hover:scale-105'
            : 'inline-flex h-8 w-8 shrink-0 items-center justify-center text-[#caa34b] transition hover:scale-110 hover:text-white'}
      >
        <span className={useIconBoxes
          ? 'grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[.07] text-[#D8B85E]'
          : 'inline-flex'}>
          <FaFacebookF className={useIconBoxes ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
        </span>
        {showLabels && <span>Facebook</span>}
      </a>
      <a
        href={instagramUrl}
        target="_blank"
        rel="noreferrer"
        aria-label="Visit Samthar Hillstay on Instagram"
        className={showLabels
          ? 'footer-link flex items-center gap-3'
          : boxed
            ? 'inline-flex shrink-0 items-center justify-center transition hover:scale-105'
            : 'inline-flex h-8 w-8 shrink-0 items-center justify-center text-[#caa34b] transition hover:scale-110 hover:text-white'}
      >
        <span className={useIconBoxes
          ? 'grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[.07] text-[#D8B85E]'
          : 'inline-flex'}>
          <FaInstagram className={useIconBoxes ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
        </span>
        {showLabels && <span>Instagram</span>}
      </a>
    </div>
  )
}
