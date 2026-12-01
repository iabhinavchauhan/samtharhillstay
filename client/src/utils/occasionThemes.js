export const occasionThemes = [
  { value: 'default', label: 'Default (current look)' },
  { value: 'christmas', label: 'Christmas - December' },
  { value: 'january', label: 'Kite & Flag - January' },
  { value: 'valentine', label: "Valentine's - February" },
]

export function occasionThemeClass(theme) {
  const supportedTheme = occasionThemes.some((item) => item.value === theme) ? theme : 'default'
  return supportedTheme === 'default' ? '' : `occasion-theme--${supportedTheme}`
}

export function siteOccasionClass(theme) {
  const supportedTheme = occasionThemes.some((item) => item.value === theme) ? theme : 'default'
  return supportedTheme === 'default' ? '' : `site-occasion--${supportedTheme}`
}
