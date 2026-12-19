/** Third-party content shipped with the app and its exports. */
export const ICON_CREDIT = {
  what: 'Icons',
  by: 'Lorc, Delapouite and other contributors at game-icons.net',
  url: 'https://game-icons.net/',
  license: 'CC BY 3.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
}

const FONTS = ['Cinzel', 'Cormorant Garamond', 'IM Fell English']

export function CreditsList() {
  return (
    <ul className="credits">
      <li>
        {ICON_CREDIT.what} by {ICON_CREDIT.by} (<a href={ICON_CREDIT.url}>{ICON_CREDIT.url}</a>), licensed under{' '}
        <a href={ICON_CREDIT.licenseUrl}>{ICON_CREDIT.license}</a>. Icons placed in emblems may be scaled, rotated and recolored.
      </li>
      <li>
        Fonts {FONTS.join(', ')}: SIL Open Font License 1.1 (<a href="https://openfontlicense.org/">openfontlicense.org</a>).
      </li>
    </ul>
  )
}

export function Credits() {
  return (
    <main className="home">
      <p>
        <a href="#/" className="quiet">
          ← All projects
        </a>
      </p>
      <h1 className="page-title">Credits</h1>
      <CreditsList />
    </main>
  )
}
